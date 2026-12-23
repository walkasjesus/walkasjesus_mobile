import uuid

from django.contrib.auth import get_user_model
from django.db.models import Q
from django.utils import timezone
from django.utils.dateparse import parse_datetime
from rest_framework.authtoken.models import Token

from core import models
from core.privacy_journal import PrivacyJournalError
from core.sync import bump_generation


CONTENT_MODELS = {
    'channel': models.ConversationMessage, 'private': models.PrivateMessage,
    'media': models.MediaMessage, 'group_media': models.GroupStepMedia,
}


def account_identity(user):
    return models.AccountLifecycle.objects.get_or_create(user=user)[0]


def privacy_event(kind, **values):
    return {'kind': kind, 'at': timezone.now().isoformat(), **values}


def redact_reports(reports):
    reports.update(
        text='', image=None, explanation='', reason='erased', reporter=None, author=None,
        status='removed', resolved_at=timezone.now(), resolved_by=None,
    )


def erase_messages(messages, kind):
    redact_reports(models.ContentReport.objects.filter(
        source_kind=kind, source_id__in=messages.values('storage_id'),
    ))
    messages.delete()


def erase_content(kind, storage_id):
    model = CONTENT_MODELS[kind]
    redact_reports(models.ContentReport.objects.filter(source_kind=kind, source_id=storage_id))
    item = model.objects.filter(storage_id=storage_id).first()
    if item is None:
        return
    if kind == 'group_media':
        from core.group_step_media import group_media_identity

        identity = group_media_identity(item)
        erase_messages(models.MediaMessage.objects.filter(
            group_id=item.group_id, step_id=item.step_id, group_media=True, media_id=identity,
        ), 'media')
        models.MediaReaction.objects.filter(
            group_id=item.group_id, step_id=item.step_id, group_media=True, media_id=identity,
        ).delete()
        models.TreatmentProgress.objects.filter(
            treatment__group_id=item.group_id, treatment__version__step_id=item.step_id, key=f'group:{item.pk}',
        ).delete()
    item.delete()


def close_group(group, at):
    if group.closed_at is not None:
        at = min(at, group.closed_at)
    group.closed_at = at
    group.discoverable = False
    group.open_for_members = False
    group.save(update_fields=['closed_at', 'discoverable', 'open_for_members'])
    models.Membership.objects.filter(group=group).filter(
        Q(ended_at__isnull=True) | Q(ended_at__gt=at),
    ).update(ended_at=at)
    models.Invitation.objects.filter(group=group, revoked_at__isnull=True).update(revoked_at=at)
    models.JoinRequest.objects.filter(group=group, resolved_at__isnull=True).update(resolved_at=at, approved=False)
    models.GroupNavigation.objects.filter(last_group=group).update(last_group=None)


def erase_account(identity, mode, at, close_groups, submissions):
    user = identity.user
    for submission_id in submissions:
        models.WebsiteErasureJob.objects.get_or_create(submission_id=submission_id)
    for group in models.StudyGroup.objects.filter(storage_id__in=close_groups).order_by('pk').select_for_update():
        close_group(group, at)
    if mode == 'wipe':
        for storage_id in list(models.GroupStepMedia.objects.filter(user=user).values_list('storage_id', flat=True)):
            erase_content('group_media', storage_id)
        for kind in ('channel', 'private', 'media'):
            erase_messages(CONTENT_MODELS[kind].objects.filter(user=user), kind)
        for name in ('ConversationReaction', 'PrivateMessageReaction', 'MediaMessageReaction', 'MediaReaction'):
            getattr(models, name).objects.filter(user=user).delete()
    redact_reports(models.ContentReport.objects.filter(Q(reporter=user) | Q(author=user)))
    models.ContentReport.objects.filter(resolved_by=user).update(resolved_by=None)
    models.CalendarEntry.objects.filter(creator=user).update(creator=None)
    models.GroupStepNotice.objects.filter(actor=user).update(actor=None)
    models.GroupMediaSubmission.objects.filter(submitted_by=user).delete()
    for name in (
        'PersonalPreparation', 'TreatmentProgress', 'AccountEmail', 'AccountContact', 'AccountAppearance',
        'AccountPrivacy', 'AccountMediaPreferences', 'NotificationPreferences', 'TermsAcceptance', 'GroupNavigation', 'JoinRequest',
        'QuestionSubmission', 'CalendarVote', 'CalendarAttendance', 'ConversationMessageRead',
        'PrivateMessageRead', 'MediaMessageRead', 'GroupStepProposal',
    ):
        getattr(models, name).objects.filter(user=user).delete()
    models.CalendarNotice.objects.filter(recipient=user).delete()
    models.GroupStepNotice.objects.filter(recipient=user).delete()
    models.GroupWelcome.objects.filter(membership__user=user).delete()
    models.UserBlock.objects.filter(Q(blocker=user) | Q(blocked=user)).delete()
    models.Membership.objects.filter(user=user).filter(
        Q(ended_at__isnull=True) | Q(ended_at__gt=at),
    ).update(ended_at=at)
    models.HistoryGrant.objects.filter(user=user, revoked_at__isnull=True).update(revoked_at=at, revoked_by=None)
    Token.objects.filter(user=user).delete()
    get_user_model().objects.filter(pk=user.pk).update(
        username=f'erased-{identity.storage_id}', email='', first_name='', last_name='',
        password='!', is_active=False, is_staff=False, is_superuser=False, last_login=None,
    )
    user.groups.clear()
    user.user_permissions.clear()
    identity.erased_at = identity.erased_at or at
    identity.erasure_mode = 'wipe' if mode == 'wipe' or identity.erasure_mode == 'wipe' else 'retain'
    identity.save(update_fields=['erased_at', 'erasure_mode'])
    bump_generation()


def apply_event(event):
    try:
        kind = event['kind']
        at = parse_datetime(event['at'])
        if at is None or timezone.is_naive(at):
            raise ValueError('An aware event timestamp is required.')
        if kind == 'content':
            if event['source_kind'] not in CONTENT_MODELS:
                raise ValueError('Unknown content kind.')
            erase_content(event['source_kind'], uuid.UUID(event['source_id']))
        elif kind == 'account':
            if event['mode'] not in ('wipe', 'retain'):
                raise ValueError('Unknown account erasure mode.')
            submissions = [uuid.UUID(value) for value in event['submissions']]
            for submission_id in submissions:
                models.WebsiteErasureJob.objects.get_or_create(submission_id=submission_id)
            identity = models.AccountLifecycle.objects.select_related('user').filter(
                storage_id=uuid.UUID(event['account_id']),
            ).first()
            if identity is not None:
                erase_account(identity, event['mode'], at, [uuid.UUID(value) for value in event['close_groups']], submissions)
        elif kind == 'group':
            group = models.StudyGroup.objects.filter(storage_id=uuid.UUID(event['group_id'])).first()
            if group is not None:
                close_group(group, at)
        elif kind == 'history_revoke':
            actor_id = models.AccountLifecycle.objects.filter(
                storage_id=uuid.UUID(event['actor']),
            ).values_list('user_id', flat=True).first()
            models.HistoryGrant.objects.filter(
                group__storage_id=uuid.UUID(event['group_id']), user__lifecycle__storage_id=uuid.UUID(event['account_id']),
                started_at=event['started_at'], ended_at=event['ended_at'], revoked_at__isnull=True,
            ).update(revoked_at=at, revoked_by_id=actor_id)
            bump_generation()
        elif kind == 'block':
            if not isinstance(event['blocked'], bool):
                raise ValueError('A boolean block state is required.')
            identities = {
                str(item.storage_id): item for item in models.AccountLifecycle.objects.filter(
                    storage_id__in=(uuid.UUID(event['account_id']), uuid.UUID(event['other_id'])),
                )
            }
            blocker, blocked = identities.get(event['account_id']), identities.get(event['other_id'])
            if blocker is not None and blocked is not None and blocker.erased_at is None and blocked.erased_at is None:
                if event['blocked']:
                    models.UserBlock.objects.get_or_create(blocker_id=blocker.user_id, blocked_id=blocked.user_id)
                else:
                    models.UserBlock.objects.filter(blocker_id=blocker.user_id, blocked_id=blocked.user_id).delete()
        elif kind == 'membership_end':
            models.Membership.objects.filter(
                group__storage_id=uuid.UUID(event['group_id']), user__lifecycle__storage_id=uuid.UUID(event['account_id']),
                started_at__lte=at,
            ).filter(Q(ended_at__isnull=True) | Q(ended_at__gt=at)).update(ended_at=at)
            bump_generation()
        else:
            raise ValueError('Unknown recovery event.')
    except (KeyError, TypeError, ValueError) as error:
        raise PrivacyJournalError('Invalid recovery event; no restore is permitted.') from error
