import base64

from django.contrib.auth import get_user_model
from django.db import transaction
from django.db.models import Count, Exists, F, Min, OuterRef, Q, Subquery
from django.db.models.functions import Coalesce
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied
from core.terms import AcceptedTerms
from rest_framework.response import Response
from rest_framework.views import APIView

from core.conversations import (
    ConversationMessageSerializer, MessageEditSerializer, MessageIdSerializer,
    MessageReactionSerializer, MessageSearchSerializer, ReadMessagesSerializer,
)
from core.media_interactions import no_store
from core.images import forward_image
from core.privacy import blocked_accounts, private_writes_allowed
from core.models import (
    AccountEmail, AccountPrivacy, Membership, PrivateConversation, PrivateMessage,
    PrivateMessageEdit, PrivateMessageImage, PrivateMessageRead, PrivateMessageReaction, StudyGroup,
)


def conversations_for(user):
    return PrivateConversation.objects.filter(Q(participant_a=user) | Q(participant_b=user))


def unread_messages(conversations, user):
    return PrivateMessage.objects.filter(
        conversation__in=conversations, deleted_at__isnull=True, user__is_active=True,
    ).exclude(user=user).exclude(user__in=blocked_accounts(user)).annotate(
        has_read=Exists(PrivateMessageRead.objects.filter(message_id=OuterRef('pk'), user=user)),
    ).filter(has_read=False)


def conversation_data(conversation, user, unread=None):
    other = conversation.participant_b if conversation.participant_a_id == user.pk else conversation.participant_a
    return {
        'id': conversation.pk, 'other': {'id': other.pk, 'name': other.first_name},
        'unread': unread['count'] if unread else 0,
        'first_unread': unread['first'] if unread else None,
    }


class PrivateConversationCreateSerializer(serializers.Serializer):
    user_id = serializers.IntegerField(min_value=1, max_value=9223372036854775807, required=False)
    email = serializers.EmailField(max_length=254, required=False)

    def validate(self, attrs):
        if ('user_id' in attrs) == ('email' in attrs):
            raise serializers.ValidationError('Specify exactly one recipient.')
        return attrs


class PrivateRecipientsView(APIView):
    permission_classes = [AcceptedTerms]

    @transaction.atomic
    def get(self, request, group_id):
        get_object_or_404(StudyGroup.objects.select_for_update(), pk=group_id)
        if not Membership.objects.filter(group_id=group_id, user=request.user, ended_at__isnull=True).exists():
            raise PermissionDenied('Active group membership is required.')
        members = Membership.objects.filter(
            group_id=group_id, ended_at__isnull=True, user__is_active=True,
        ).exclude(user=request.user).exclude(user__in=blocked_accounts(request.user)).select_related('user').order_by('user__first_name', 'user_id')
        return no_store(Response([
            {'id': item.user_id, 'name': item.user.first_name} for item in members
        ]))


class PrivateConversationListView(APIView):
    permission_classes = [AcceptedTerms]

    def get(self, request):
        conversations = list(conversations_for(request.user).select_related('participant_a', 'participant_b').order_by('id'))
        unread = {
            entry['conversation_id']: entry
            for entry in unread_messages(conversations, request.user).values('conversation_id').annotate(
                count=Count('id'), first=Min('id'),
            )
        }
        return no_store(Response([
            conversation_data(item, request.user, unread.get(item.pk)) for item in conversations
        ]))

    @transaction.atomic
    def post(self, request):
        serializer = PrivateConversationCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        if 'email' in data:
            recipient_id = AccountEmail.objects.filter(
                normalized_email=data['email'].casefold(), user__is_active=True,
            ).values_list('user_id', flat=True).first()
        else:
            recipient_id = data['user_id']
        if not recipient_id or recipient_id == request.user.pk:
            return no_store(Response({'detail': 'Recipient is unavailable.'}, status=404))
        ids = sorted((request.user.pk, recipient_id))
        locked = list(get_user_model().objects.select_for_update().filter(pk__in=ids, is_active=True).order_by('pk'))
        if len(locked) != 2:
            return no_store(Response({'detail': 'Recipient is unavailable.'}, status=404))
        if not private_writes_allowed(request.user, recipient_id):
            return no_store(Response({'detail': 'Recipient is unavailable.'}, status=404))
        existing = PrivateConversation.objects.filter(participant_a_id=ids[0], participant_b_id=ids[1]).first()
        if existing is None:
            my_groups = list(Membership.objects.filter(
                user=request.user, ended_at__isnull=True,
            ).values_list('group_id', flat=True))
            list(StudyGroup.objects.filter(pk__in=my_groups).order_by('pk').select_for_update())
            active_pairs = set(Membership.objects.select_for_update().filter(
                user_id__in=ids, ended_at__isnull=True, group_id__in=my_groups,
            ).values_list('group_id', 'user_id'))
            shared = any((group_id, request.user.pk) in active_pairs and (group_id, recipient_id) in active_pairs
                         for group_id in my_groups)
            allowed = 'email' in data and AccountPrivacy.objects.filter(
                user_id=recipient_id, allow_private_from_non_group=True,
            ).exists()
            if not shared and not allowed:
                return no_store(Response({'detail': 'Recipient is unavailable.'}, status=404))
            existing = PrivateConversation.objects.create(participant_a_id=ids[0], participant_b_id=ids[1])
        existing = PrivateConversation.objects.select_related('participant_a', 'participant_b').get(pk=existing.pk)
        unread = unread_messages([existing], request.user).aggregate(count=Count('id'), first=Min('id'))
        return no_store(Response(conversation_data(existing, request.user, unread), status=200))


class PrivateMessagesView(APIView):
    permission_classes = [AcceptedTerms]

    def get_context(self, request, conversation_id):
        conversation = get_object_or_404(conversations_for(request.user).select_for_update(), pk=conversation_id)
        other_id = conversation.participant_b_id if conversation.participant_a_id == request.user.pk else conversation.participant_a_id
        return conversation, other_id

    @transaction.atomic
    def get(self, request, conversation_id):
        if 'q' in request.query_params:
            return no_store(Response({'detail': 'Use the search endpoint.'}, status=400))
        return self.message_page(request, conversation_id, request.query_params)

    def message_page(self, request, conversation_id, params):
        conversation, other_id = self.get_context(request, conversation_id)
        before, after = params.get('before'), params.get('after')
        if before is not None and after is not None:
            return no_store(Response({'detail': 'Use either before or after, not both.'}, status=400))
        cursor = before if before is not None else after
        if cursor is not None and (
            not cursor.isascii() or not cursor.isdigit() or len(cursor) > 19 or
            not (0 if after is not None else 1) <= int(cursor) <= 9223372036854775807
        ):
            return no_store(Response({'detail': 'Invalid message cursor.'}, status=400))
        latest_edit = PrivateMessageEdit.objects.filter(message_id=OuterRef('pk')).order_by(
            '-created_at', '-id',
        ).values('text')[:1]
        visible = PrivateMessage.objects.filter(conversation=conversation, deleted_at__isnull=True).annotate(
            visible_text=Coalesce(Subquery(latest_edit), F('text')),
            has_read=Exists(PrivateMessageRead.objects.filter(message_id=OuterRef('pk'), user=request.user)),
            peer_read=Exists(PrivateMessageRead.objects.filter(message_id=OuterRef('pk'), user_id=other_id)),
            has_image=Exists(PrivateMessageImage.objects.filter(message_id=OuterRef('pk'))),
        )
        reply_source = visible
        query = params.get('q')
        if query is not None:
            query = query.strip()
            if not query or len(query) > 200:
                return no_store(Response({'detail': 'Search must contain 1 to 200 characters.'}, status=400))
            visible = visible.filter(visible_text__icontains=query)
        if before is not None:
            visible = visible.filter(pk__lt=int(before))
        if after is not None:
            visible = visible.filter(pk__gt=int(after))
        messages = list(visible.select_related('user').order_by('id' if after is not None else '-id')[:51])
        more = len(messages) > 50
        messages = messages[:50]
        if after is None:
            messages.reverse()
        ids = [message.pk for message in messages]
        reactions = {}
        reactors = {}
        own_reactions = {}
        for reaction in PrivateMessageReaction.objects.filter(message_id__in=ids).select_related('user'):
            counts = reactions.setdefault(reaction.message_id, {})
            counts[reaction.emoji] = counts.get(reaction.emoji, 0) + 1
            reactors.setdefault(reaction.message_id, []).append({
                'user_id': reaction.user_id, 'emoji': reaction.emoji, 'name': reaction.user.first_name,
            })
            if reaction.user_id == request.user.pk:
                own_reactions[reaction.message_id] = reaction.emoji
        reply_ids = [message.reply_to_id for message in messages if message.reply_to_id]
        visible_replies = {item.pk: item for item in reply_source.filter(pk__in=reply_ids).select_related('user')}
        previews = {pk: {
            'id': pk, 'user_id': parent.user_id, 'name': parent.user.first_name,
            'text': parent.visible_text[:600], 'has_image': parent.has_image,
        } for pk, parent in visible_replies.items()}
        response = {
            'messages': [
                {'id': item.pk, 'user_id': item.user_id, 'name': item.user.first_name,
                 'own': item.user_id == request.user.pk, 'text': item.visible_text,
                 'reply_to': item.reply_to_id if item.reply_to_id in visible_replies else None,
                 'reply': previews.get(item.reply_to_id),
                 'reactions': reactions.get(item.pk, {}), 'reactors': reactors.get(item.pk, []),
                 'own_reaction': own_reactions.get(item.pk, ''),
                 'read': item.user_id == request.user.pk or item.has_read,
                 'peer_read': item.peer_read if item.user_id == request.user.pk else False,
                 'created_at': item.created_at, 'has_image': item.has_image}
                for item in messages
            ],
            'more': more, 'can_write': private_writes_allowed(request.user, other_id),
        }
        if query is not None:
            response['search'] = query
        return no_store(Response(response))

    @transaction.atomic
    def post(self, request, conversation_id):
        conversation, other_id = self.get_context(request, conversation_id)
        if not private_writes_allowed(request.user, other_id):
            raise PermissionDenied('Private contact is unavailable.')
        serializer = ConversationMessageSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        reply_to = serializer.validated_data.get('reply_to')
        if reply_to is not None:
            get_object_or_404(PrivateMessage, pk=reply_to, conversation=conversation, deleted_at__isnull=True)
        message = PrivateMessage.objects.create(
            conversation=conversation, user=request.user, text=serializer.validated_data['text'], reply_to_id=reply_to,
        )
        if 'image' in serializer.validated_data:
            PrivateMessageImage.objects.create(message=message, data=serializer.validated_data['image'])
        return no_store(Response({'id': message.pk}, status=201))

    @transaction.atomic
    def put(self, request, conversation_id):
        conversation, other_id = self.get_context(request, conversation_id)
        if not private_writes_allowed(request.user, other_id):
            raise PermissionDenied('Private contact is unavailable.')
        serializer = MessageReactionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        message = get_object_or_404(PrivateMessage, pk=serializer.validated_data['id'], conversation=conversation, deleted_at__isnull=True)
        emoji = serializer.validated_data['emoji']
        if emoji:
            PrivateMessageReaction.objects.update_or_create(message=message, user=request.user, defaults={'emoji': emoji})
        else:
            PrivateMessageReaction.objects.filter(message=message, user=request.user).delete()
        return no_store(Response(status=204))

    @transaction.atomic
    def patch(self, request, conversation_id):
        conversation, other_id = self.get_context(request, conversation_id)
        if not private_writes_allowed(request.user, other_id):
            raise PermissionDenied('Private contact is unavailable.')
        serializer = MessageEditSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        message = get_object_or_404(PrivateMessage, pk=serializer.validated_data['id'], conversation=conversation,
                                    user=request.user, deleted_at__isnull=True)
        PrivateMessageEdit.objects.create(message=message, text=serializer.validated_data['text'])
        return no_store(Response(status=204))

    @transaction.atomic
    def delete(self, request, conversation_id):
        conversation, _ = self.get_context(request, conversation_id)
        serializer = MessageIdSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        message = get_object_or_404(PrivateMessage, pk=serializer.validated_data['id'], conversation=conversation,
                                    user=request.user, deleted_at__isnull=True)
        message.deleted_at = timezone.now()
        message.save(update_fields=['deleted_at'])
        return no_store(Response(status=204))


class PrivateMessageImageView(PrivateMessagesView):
    http_method_names = ['get', 'options']

    @transaction.atomic
    def get(self, request, conversation_id, message_id):
        conversation, _ = self.get_context(request, conversation_id)
        message = get_object_or_404(
            PrivateMessage, pk=message_id, conversation=conversation, deleted_at__isnull=True,
        )
        image = get_object_or_404(PrivateMessageImage, message=message)
        data = forward_image(image.data) if request.query_params.get('forward') == '1' else image.data
        return no_store(Response({'image': base64.b64encode(data).decode('ascii')}))


class PrivateSearchView(PrivateMessagesView):
    http_method_names = ['post', 'options']

    @transaction.atomic
    def post(self, request, conversation_id):
        serializer = MessageSearchSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        return self.message_page(request, conversation_id, {
            key: str(value) for key, value in serializer.validated_data.items()
        })


class PrivateReadView(PrivateMessagesView):
    http_method_names = ['post', 'options']

    @transaction.atomic
    def post(self, request, conversation_id):
        conversation, _ = self.get_context(request, conversation_id)
        serializer = ReadMessagesSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        ids = set(serializer.validated_data['ids'])
        visible = set(PrivateMessage.objects.filter(
            conversation=conversation, deleted_at__isnull=True, pk__in=ids,
        ).values_list('id', flat=True))
        if ids != visible:
            raise PermissionDenied('Some messages are not visible.')
        existing = set(PrivateMessageRead.objects.filter(
            user=request.user, message_id__in=ids,
        ).values_list('message_id', flat=True))
        PrivateMessageRead.objects.bulk_create([
            PrivateMessageRead(user=request.user, message_id=message_id) for message_id in ids - existing
        ])
        unread = unread_messages([conversation], request.user).aggregate(count=Count('id'), first=Min('id'))
        return no_store(Response({'unread': unread['count'], 'first_unread': unread['first']}))
