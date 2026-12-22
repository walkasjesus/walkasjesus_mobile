from contextlib import contextmanager
import logging

from django.contrib.auth import get_user_model
from django.db import transaction
from django.db.models import Q
from django.shortcuts import get_object_or_404
from rest_framework import serializers
from rest_framework.exceptions import APIException, PermissionDenied
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from core import models
from core.groups import active_membership
from core.media_interactions import no_store
from core.privacy_actions import account_identity, privacy_event
from core.privacy_journal import PrivacyJournal, PrivacyJournalError


logger = logging.getLogger(__name__)


class PrivacyUnavailable(APIException):
    status_code = 503
    default_detail = 'The privacy operation cannot be recorded safely. Ask the app administrator to check recovery storage.'
    default_code = 'privacy_storage_unavailable'


@contextmanager
def privacy_transaction():
    try:
        with PrivacyJournal() as journal:
            with transaction.atomic():
                journal.apply_pending()
                yield journal
    except PrivacyJournalError as error:
        logger.error('Privacy operation unavailable: recovery storage could not be verified.')
        raise PrivacyUnavailable() from error


def last_led_groups(user, *, lock=False):
    ids = models.Membership.objects.filter(user=user, leader=True, ended_at__isnull=True).values('group_id')
    groups = models.StudyGroup.objects.filter(pk__in=ids).order_by('pk')
    if lock:
        groups = groups.select_for_update()
    groups = list(groups)
    other_leaders = set(models.Membership.objects.filter(
        group__in=groups, leader=True, ended_at__isnull=True,
    ).exclude(user=user).values_list('group_id', flat=True))
    return [group for group in groups if group.pk not in other_leaders]


class AccountErasureSerializer(serializers.Serializer):
    password = serializers.CharField(max_length=1024, trim_whitespace=False, write_only=True)
    mode = serializers.ChoiceField(choices=('wipe', 'retain'))
    confirmed = serializers.BooleanField()
    close_last_groups = serializers.BooleanField(default=False)

    def validate_confirmed(self, value):
        if not value:
            raise serializers.ValidationError('Explicit confirmation is required.')
        return value


class AccountErasureView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        return no_store(Response({
            'last_led_groups': [{'id': group.pk, 'name': group.name} for group in last_led_groups(request.user)],
            'website_submissions': models.QuestionSubmission.objects.filter(user=request.user).count(),
            'published_content_requires_separate_review': True,
        }))

    def post(self, request):
        return perform_account_erasure(request.user, request.data)


def perform_account_erasure(actor, values):
    serializer = AccountErasureSerializer(data=values)
    serializer.is_valid(raise_exception=True)
    data = serializer.validated_data
    with privacy_transaction() as journal:
        user = get_object_or_404(get_user_model().objects.select_for_update(), pk=actor.pk, is_active=True)
        if not user.check_password(data['password']):
            return no_store(Response({'detail': 'The current password is incorrect.'}, status=400))
        groups = last_led_groups(user, lock=True)
        if groups and not data['close_last_groups']:
            return no_store(Response({
                'detail': 'Appoint another leader or explicitly confirm closing your last-led groups.',
                'last_led_groups': [{'id': group.pk, 'name': group.name} for group in groups],
            }, status=409))
        submissions = list(models.QuestionSubmission.objects.filter(user=user).values_list('submission_id', flat=True))
        journal.append(privacy_event(
            'account', account_id=str(account_identity(user).storage_id), mode=data['mode'],
            close_groups=[str(group.storage_id) for group in groups],
            submissions=[str(value) for value in submissions],
        ))
        journal.apply_pending()
        pending = models.WebsiteErasureJob.objects.filter(
            submission_id__in=submissions, completed_at__isnull=True,
        ).count()
    return no_store(Response({'deleted': True, 'pending_website_erasures': pending}, status=202 if pending else 200))


class GroupClosureView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, group_id):
        if request.data.get('confirmed') is not True:
            return no_store(Response({'detail': 'Explicit confirmation is required.'}, status=400))
        with privacy_transaction() as journal:
            group = get_object_or_404(models.StudyGroup.objects.select_for_update(), pk=group_id)
            active_membership(group, request.user, leader=True)
            journal.append(privacy_event(
                'group', group_id=str(group.storage_id), actor=str(account_identity(request.user).storage_id),
            ))
            journal.apply_pending()
        return no_store(Response(status=204))


def blocked_accounts(user):
    return get_user_model().objects.filter(
        Q(blocked_accounts__blocked=user) | Q(blocked_by_accounts__blocker=user),
    ).values('pk')


def private_writes_allowed(user, other_id):
    return (
        get_user_model().objects.filter(pk__in=(user.pk, other_id), is_active=True).count() == 2 and
        not models.UserBlock.objects.filter(
            Q(blocker=user, blocked_id=other_id) | Q(blocker_id=other_id, blocked=user),
        ).exists()
    )


class AccountBlockSerializer(serializers.Serializer):
    user_id = serializers.IntegerField(min_value=1, max_value=9223372036854775807)


class AccountBlockView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        blocks = models.UserBlock.objects.filter(blocker=request.user).order_by('-id')
        target = request.query_params.get('user_id')
        if target is not None:
            blocks = blocks.filter(blocked_id=serializers.IntegerField(
                min_value=1, max_value=9223372036854775807,
            ).run_validation(target))
        before = request.query_params.get('before')
        if before is not None:
            blocks = blocks.filter(pk__lt=serializers.IntegerField(
                min_value=1, max_value=9223372036854775807,
            ).run_validation(before))
        page = list(blocks[:101])
        return no_store(Response({
            'blocks': [{'id': item.pk, 'user_id': item.blocked_id, 'created_at': item.created_at} for item in page[:100]],
            'next_before': page[99].pk if len(page) > 100 else None,
        }))

    def post(self, request):
        serializer = AccountBlockSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        target = serializer.validated_data['user_id']
        if target == request.user.pk:
            return no_store(Response({'detail': 'You cannot block yourself.'}, status=400))
        with privacy_transaction() as journal:
            get_object_or_404(get_user_model().objects.select_for_update(), pk=request.user.pk, is_active=True)
            user = get_object_or_404(get_user_model(), pk=target, is_active=True)
            if not models.UserBlock.objects.filter(blocker=request.user, blocked=user).exists():
                journal.append(privacy_event(
                    'block', account_id=str(account_identity(request.user).storage_id),
                    other_id=str(account_identity(user).storage_id), blocked=True,
                ))
                journal.apply_pending()
        return no_store(Response({'user_id': target}))

    def delete(self, request, user_id):
        with privacy_transaction() as journal:
            get_object_or_404(get_user_model().objects.select_for_update(), pk=request.user.pk, is_active=True)
            block = models.UserBlock.objects.filter(blocker=request.user, blocked_id=user_id).select_related('blocked').first()
            if block is not None:
                journal.append(privacy_event(
                    'block', account_id=str(account_identity(request.user).storage_id),
                    other_id=str(account_identity(block.blocked).storage_id), blocked=False,
                ))
                journal.apply_pending()
        return no_store(Response(status=204))


class PrivacyJobAdministrationView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        if not get_user_model().objects.filter(pk=request.user.pk, is_active=True, is_superuser=True).exists():
            raise PermissionDenied('Only the app administrator can manage privacy jobs.')
        jobs = models.WebsiteErasureJob.objects.filter(completed_at__isnull=True).order_by('id')
        return no_store(Response({
            'pending': jobs.count(),
            'jobs': [{'id': item.pk, 'attempts': item.attempts, 'error': item.last_error} for item in jobs[:100]],
        }))

    def post(self, request):
        from core.privacy_jobs import process_website_erasure

        if not get_user_model().objects.filter(pk=request.user.pk, is_active=True, is_superuser=True).exists():
            raise PermissionDenied('Only the app administrator can manage privacy jobs.')
        job_id = serializers.IntegerField(min_value=1, max_value=9223372036854775807).run_validation(request.data.get('id'))
        job = get_object_or_404(models.WebsiteErasureJob, pk=job_id)
        done = process_website_erasure(job)
        return no_store(Response({'id': job.pk, 'completed': done}, status=200 if done else 503))
