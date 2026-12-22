from django.contrib.auth import get_user_model
from django.db.models import F
from django.db.models.signals import post_delete, post_save
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from core import models
from core.media_interactions import no_store


def bump_generation(sender=None, **kwargs):
    if kwargs.get('raw'):
        return
    models.SyncState.objects.get_or_create(pk=1)
    models.SyncState.objects.filter(pk=1).update(revision=F('revision') + 1)


def account_changed(sender, instance, **kwargs):
    if kwargs.get('raw'):
        return
    models.AccountLifecycle.objects.get_or_create(user=instance)
    bump_generation()


def message_changed(sender, instance, created, **kwargs):
    if not created and instance.deleted_at is not None:
        bump_generation(**kwargs)


def install_signals():
    post_save.connect(account_changed, sender=get_user_model(), dispatch_uid='core.account_identity')
    permission_names = (
        'AccountContact', 'AccountAppearance', 'AccountLifecycle', 'AccountPrivacy',
        'Membership', 'HistoryGrant', 'StudyGroup', 'UserBlock',
    )
    content_names = (
        'PersonalPreparation', 'GroupStepMedia', 'GroupMediaImage', 'GroupConversationImage',
        'MediaMessage', 'MediaMessageEdit', 'MediaMessageImage', 'MediaMessageReaction', 'MediaReaction',
        'ConversationMessage', 'ConversationMessageEdit', 'ConversationMessageImage', 'ConversationReaction',
        'PrivateMessage', 'PrivateMessageEdit', 'PrivateMessageImage', 'PrivateMessageReaction',
    )
    for name in permission_names + content_names:
        model = getattr(models, name)
        post_delete.connect(bump_generation, sender=model, dispatch_uid=f'core.sync.delete.{name}')
        if name in permission_names:
            post_save.connect(bump_generation, sender=model, dispatch_uid=f'core.sync.save.{name}')
    for name in ('MediaMessage', 'ConversationMessage', 'PrivateMessage'):
        post_save.connect(message_changed, sender=getattr(models, name), dispatch_uid=f'core.sync.message.{name}')


class SyncStateView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        from core.terms import CURRENT_TERMS

        state, _ = models.SyncState.objects.get_or_create(pk=1)
        return no_store(Response({'generation': f'{state.instance}:{state.revision}:{CURRENT_TERMS}', 'app_admin': request.user.is_superuser}))
