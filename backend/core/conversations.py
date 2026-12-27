import base64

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

from core.media_interactions import EMOJI, no_store, visible_messages, visible_periods
from core.images import MAX_IMAGE_BASE64_LENGTH, forward_image
from core.history import membership_periods
from core.group_step_media import GroupMediaImageSerializer
from core.models import ConversationMessage, ConversationMessageEdit, ConversationMessageImage, ConversationMessageRead, ConversationReaction, GroupConversation, GroupConversationImage, GroupConversationVersion, GroupTreatment, Membership, StudyGroup


def group_context(request, group_id, *, write=False, leader=False):
    group = get_object_or_404(StudyGroup.objects.select_for_update(), pk=group_id)
    periods = membership_periods(group.pk, request.user)
    active = next((period for period in periods if period.ended_at is None), None)
    if not periods or (write and active is None):
        raise PermissionDenied('Group membership is required.')
    if leader and (active is None or not active.leader):
        raise PermissionDenied('A group leader is required.')
    return group, periods, active is not None


def accessible_conversations(group, periods, active):
    conversations = GroupConversation.objects.filter(group=group)
    if active:
        return conversations.annotate(visible_name=F('name'), visible_icon=F('icon'))
    before_departure = Q(pk__in=[])
    for period in periods:
        before_departure |= Q(created_at__lt=period.ended_at)
    ended = max(period.ended_at for period in periods if period.ended_at is not None)
    versions = GroupConversationVersion.objects.filter(
        conversation_id=OuterRef('pk'), effective_at__lt=ended,
    ).order_by('-effective_at', '-id')
    return conversations.filter(before_departure).annotate(
        visible_name=Coalesce(Subquery(versions.values('name')[:1]), F('name')),
        visible_icon=Coalesce(Subquery(versions.values('icon')[:1]), F('icon')),
    )


def conversation_data(conversation, unread=None):
    return {'id': conversation.pk, 'step_id': conversation.step_id, 'name': getattr(conversation, 'visible_name', conversation.name),
            'icon': getattr(conversation, 'visible_icon', conversation.icon),
            'is_pinned': conversation.is_pinned,
            'image_updated_at': getattr(conversation, 'image_updated_at', None),
            'unread': unread['count'] if unread else 0, 'first_unread': unread['first'] if unread else None}


class ConversationCreateSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=100, trim_whitespace=True)
    icon = serializers.ChoiceField(choices=('chat', 'prayer', 'book', 'heart', 'people'), default='chat')


class ConversationUpdateSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=100, trim_whitespace=True, required=False)
    icon = serializers.ChoiceField(choices=('chat', 'prayer', 'book', 'heart', 'people'), required=False)
    is_pinned = serializers.BooleanField(required=False)

    def validate(self, attrs):
        if not attrs or set(self.initial_data) - {'name', 'icon', 'is_pinned'}:
            raise serializers.ValidationError('Provide a supported channel update.')
        return attrs


class ConversationMessageSerializer(serializers.Serializer):
    text = serializers.CharField(max_length=5000, trim_whitespace=True, allow_blank=True)
    reply_to = serializers.IntegerField(min_value=1, max_value=9223372036854775807, required=False, allow_null=True)
    image = serializers.CharField(max_length=MAX_IMAGE_BASE64_LENGTH, trim_whitespace=False, required=False)
    rights_confirmed = serializers.BooleanField(required=False)

    def validate(self, attrs):
        if 'image' in attrs:
            image = GroupMediaImageSerializer(data={
                'image': attrs['image'], 'rights_confirmed': attrs.get('rights_confirmed', False),
            })
            image.is_valid(raise_exception=True)
            attrs['image'] = image.validated_data['image']
        elif 'rights_confirmed' in attrs:
            raise serializers.ValidationError('Image rights confirmation requires an image.')
        if not attrs['text'] and 'image' not in attrs:
            raise serializers.ValidationError('A message or image is required.')
        return attrs


class MessageEditSerializer(serializers.Serializer):
    id = serializers.IntegerField(min_value=1, max_value=9223372036854775807)
    text = serializers.CharField(max_length=5000, trim_whitespace=True)


class MessageIdSerializer(serializers.Serializer):
    id = serializers.IntegerField(min_value=1, max_value=9223372036854775807)


class MessageReactionSerializer(MessageIdSerializer):
    emoji = serializers.ChoiceField(choices=('', *EMOJI), allow_blank=True)


class ReadMessagesSerializer(serializers.Serializer):
    ids = serializers.ListField(child=serializers.IntegerField(min_value=1), allow_empty=True, max_length=500)


def unread_messages(conversations, periods, user):
    return ConversationMessage.objects.filter(
        visible_messages(periods), conversation__in=conversations,
    ).exclude(user=user).annotate(
        has_read=Exists(ConversationMessageRead.objects.filter(message_id=OuterRef('pk'), user=user)),
    ).filter(has_read=False)


class MessageSearchSerializer(serializers.Serializer):
    q = serializers.CharField(max_length=200, trim_whitespace=True)
    before = serializers.IntegerField(min_value=1, max_value=9223372036854775807, required=False)
    after = serializers.IntegerField(min_value=0, max_value=9223372036854775807, required=False)

    def validate(self, attrs):
        if 'before' in attrs and 'after' in attrs:
            raise serializers.ValidationError('Use either before or after, not both.')
        return attrs


class GroupConversationListView(APIView):
    permission_classes = [AcceptedTerms]

    @transaction.atomic
    def get(self, request, group_id):
        group, periods, active = group_context(request, group_id)
        conversations = list(accessible_conversations(group, periods, active).annotate(
            image_updated_at=Subquery(GroupConversationImage.objects.filter(
                visible_periods(periods), conversation_id=OuterRef('pk'),
            ).values('created_at')[:1]),
        ).order_by(*(['-is_pinned', 'id'] if active else ['id'])))
        unread = {
            entry['conversation_id']: entry
            for entry in unread_messages(conversations, periods, request.user).values('conversation_id').annotate(
                count=Count('id'), first=Min('id'),
            )
        }
        return no_store(Response({'conversations': [
            {**conversation_data(item, unread.get(item.pk)), 'is_pinned': item.is_pinned if active else False}
            for item in conversations
        ], 'can_write': active, 'channel_management': True}))

    @transaction.atomic
    def post(self, request, group_id):
        group, _, _ = group_context(request, group_id, write=True, leader=True)
        serializer = ConversationCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        name = serializer.validated_data['name']
        if GroupConversation.objects.filter(group=group, step_id__isnull=True, name__iexact=name).exists():
            return no_store(Response({'detail': 'A channel with this name already exists.'}, status=400))
        conversation = GroupConversation.objects.create(group=group, name=name, icon=serializer.validated_data['icon'])
        return no_store(Response(conversation_data(conversation), status=201))


class GroupConversationUpdateView(APIView):
    permission_classes = [AcceptedTerms]

    @transaction.atomic
    def patch(self, request, group_id, conversation_id):
        group, _, _ = group_context(request, group_id, write=True, leader=True)
        conversation = get_object_or_404(GroupConversation.objects.select_for_update(), group=group, pk=conversation_id)
        serializer = ConversationUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        if conversation.step_id is not None and ('name' in data or 'icon' in data):
            raise serializers.ValidationError('Step conversation names and icons cannot be changed.')
        if 'name' in data and GroupConversation.objects.filter(
            group=group, step_id__isnull=True, name__iexact=data['name'],
        ).exclude(pk=conversation.pk).exists():
            return no_store(Response({'detail': 'A channel with this name already exists.'}, status=400))
        name, icon = data.get('name', conversation.name), data.get('icon', conversation.icon)
        if (name, icon) != (conversation.name, conversation.icon):
            if not conversation.versions.exists():
                conversation.versions.create(name=conversation.name, icon=conversation.icon, effective_at=conversation.created_at)
            conversation.versions.create(name=name, icon=icon, effective_at=timezone.now())
            conversation.name, conversation.icon = name, icon
        if 'is_pinned' in data:
            conversation.is_pinned = data['is_pinned']
        conversation.save(update_fields=['name', 'icon', 'is_pinned'])
        return no_store(Response(conversation_data(conversation)))


class StepConversationView(APIView):
    permission_classes = [AcceptedTerms]

    @transaction.atomic
    def post(self, request, group_id, step_id):
        group, periods, _ = group_context(request, group_id, write=True)
        if not GroupTreatment.objects.filter(group=group, version__step_id=step_id).exists():
            return no_store(Response({'detail': 'This step has not been selected for the group.'}, status=404))
        conversation, created = GroupConversation.objects.get_or_create(group=group, step_id=step_id)
        unread = unread_messages([conversation], periods, request.user).aggregate(count=Count('id'), first=Min('id'))
        return no_store(Response(conversation_data(conversation, unread), status=201 if created else 200))


class ConversationMessagesView(APIView):
    permission_classes = [AcceptedTerms]

    def get_context(self, request, group_id, conversation_id, *, write=False):
        group, periods, active = group_context(request, group_id, write=write)
        conversation = get_object_or_404(accessible_conversations(group, periods, active), pk=conversation_id)
        return conversation, periods, active

    @transaction.atomic
    def get(self, request, group_id, conversation_id):
        if 'q' in request.query_params:
            return no_store(Response({'detail': 'Use the search endpoint.'}, status=400))
        return self.message_page(request, group_id, conversation_id, request.query_params)

    def message_page(self, request, group_id, conversation_id, params):
        conversation, periods, active = self.get_context(request, group_id, conversation_id)
        before = params.get('before')
        after = params.get('after')
        if before is not None and after is not None:
            return no_store(Response({'detail': 'Use either before or after, not both.'}, status=400))
        cursor = before if before is not None else after
        if cursor is not None and (
            not cursor.isascii() or not cursor.isdigit() or len(cursor) > 19 or
            not (0 if after is not None else 1) <= int(cursor) <= 9223372036854775807
        ):
            return no_store(Response({'detail': 'Invalid message cursor.'}, status=400))
        visible = ConversationMessage.objects.filter(visible_messages(periods), conversation=conversation)
        query = params.get('q')
        if query is not None:
            query = query.strip()
            if not query or len(query) > 200:
                return no_store(Response({'detail': 'Search must contain 1 to 200 characters.'}, status=400))
            latest_edit = ConversationMessageEdit.objects.filter(
                visible_periods(periods), message_id=OuterRef('pk'),
            ).order_by('-created_at', '-id').values('text')[:1]
            visible = visible.annotate(
                visible_text=Coalesce(Subquery(latest_edit), F('text')),
            ).filter(visible_text__icontains=query)
        if before is not None:
            visible = visible.filter(pk__lt=int(before))
        if after is not None:
            visible = visible.filter(pk__gt=int(after))
        order = 'id' if after is not None else '-id'
        messages = list(visible.select_related('user').annotate(
            has_read=Exists(ConversationMessageRead.objects.filter(message_id=OuterRef('pk'), user=request.user)),
            has_image=Exists(ConversationMessageImage.objects.filter(message_id=OuterRef('pk'))),
        ).order_by(order)[:51])
        more = len(messages) > 50
        messages = messages[:50]
        if after is None:
            messages.reverse()
        ids = [message.pk for message in messages]
        reply_ids = [message.reply_to_id for message in messages if message.reply_to_id]
        visible_replies = {message.pk: message for message in ConversationMessage.objects.filter(
            visible_messages(periods), conversation=conversation, pk__in=reply_ids,
        ).select_related('user').annotate(
            has_image=Exists(ConversationMessageImage.objects.filter(message_id=OuterRef('pk'))),
        )}
        edits = {}
        for edit in ConversationMessageEdit.objects.filter(
            visible_periods(periods), message_id__in=[*ids, *visible_replies],
        ).order_by('created_at', 'id'):
            edits[edit.message_id] = edit.text
        reactions = {}
        for reaction in ConversationReaction.objects.filter(
            visible_periods(periods), message_id__in=ids,
        ).select_related('user').order_by('created_at', 'id'):
            reactions[(reaction.message_id, reaction.user_id)] = reaction
        summaries = {message_id: {} for message_id in ids}
        reactors = {message_id: [] for message_id in ids}
        active_members = set(Membership.objects.filter(
            group=conversation.group, ended_at__isnull=True,
        ).values_list('user_id', flat=True)) if active else set()
        for (message_id, user_id), reaction in reactions.items():
            if reaction.emoji:
                counts = summaries[message_id]
                counts[reaction.emoji] = counts.get(reaction.emoji, 0) + 1
                reactors[message_id].append({'user_id': user_id, 'emoji': reaction.emoji,
                    'name': reaction.user.first_name if user_id in active_members else None})
        previews = {pk: {
            'id': pk, 'user_id': parent.user_id,
            'name': parent.user.first_name if parent.user_id in active_members else '',
            'text': edits.get(pk, parent.text)[:600], 'has_image': parent.has_image,
        } for pk, parent in visible_replies.items()}
        response = {
            'messages': [
                {'id': message.pk, 'user_id': message.user_id,
                 'name': message.user.first_name if message.user_id in active_members else '',
                 'own': message.user_id == request.user.pk, 'text': edits.get(message.pk, message.text),
                 'reply_to': message.reply_to_id if message.reply_to_id in visible_replies else None,
                 'reply': previews.get(message.reply_to_id),
                 'reactions': summaries[message.pk], 'reactors': reactors[message.pk],
                 'own_reaction': reactions[(message.pk, request.user.pk)].emoji if (message.pk, request.user.pk) in reactions else '',
                 'read': message.user_id == request.user.pk or message.has_read, 'created_at': message.created_at,
                 'has_image': message.has_image}
                for message in messages
            ],
            'more': more, 'can_write': active,
        }
        if query is not None:
            response['search'] = query
        return no_store(Response(response))

    @transaction.atomic
    def post(self, request, group_id, conversation_id):
        conversation, periods, _ = self.get_context(request, group_id, conversation_id, write=True)
        serializer = ConversationMessageSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        reply_to = serializer.validated_data.get('reply_to')
        if reply_to is not None:
            get_object_or_404(ConversationMessage.objects.filter(
                visible_messages(periods), conversation=conversation,
            ), pk=reply_to)
        message = ConversationMessage.objects.create(
            conversation=conversation, user=request.user, text=serializer.validated_data['text'], reply_to_id=reply_to,
        )
        if 'image' in serializer.validated_data:
            ConversationMessageImage.objects.create(message=message, data=serializer.validated_data['image'])
        return no_store(Response({'id': message.pk}, status=201))

    @transaction.atomic
    def put(self, request, group_id, conversation_id):
        conversation, periods, _ = self.get_context(request, group_id, conversation_id, write=True)
        serializer = MessageReactionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        message = get_object_or_404(ConversationMessage.objects.filter(
            visible_messages(periods), conversation=conversation,
        ), pk=serializer.validated_data['id'])
        ConversationReaction.objects.create(message=message, user=request.user, emoji=serializer.validated_data['emoji'])
        return no_store(Response(status=204))

    @transaction.atomic
    def patch(self, request, group_id, conversation_id):
        conversation, periods, _ = self.get_context(request, group_id, conversation_id, write=True)
        serializer = MessageEditSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        message = get_object_or_404(ConversationMessage.objects.filter(
            visible_messages(periods), conversation=conversation, user=request.user,
        ), pk=serializer.validated_data['id'])
        ConversationMessageEdit.objects.create(message=message, text=serializer.validated_data['text'])
        return no_store(Response(status=204))

    @transaction.atomic
    def delete(self, request, group_id, conversation_id):
        conversation, periods, _ = self.get_context(request, group_id, conversation_id, write=True)
        serializer = MessageIdSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        message = get_object_or_404(ConversationMessage.objects.filter(
            visible_messages(periods), conversation=conversation, user=request.user,
        ), pk=serializer.validated_data['id'])
        message.deleted_at = timezone.now()
        message.save(update_fields=['deleted_at'])
        return no_store(Response(status=204))


class ConversationSearchView(ConversationMessagesView):
    http_method_names = ['post', 'options']

    @transaction.atomic
    def post(self, request, group_id, conversation_id):
        serializer = MessageSearchSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        params = {
            key: str(value) for key, value in serializer.validated_data.items()
        }
        return self.message_page(request, group_id, conversation_id, params)


class ConversationMessageImageView(ConversationMessagesView):
    http_method_names = ['get', 'options']

    @transaction.atomic
    def get(self, request, group_id, conversation_id, message_id):
        conversation, periods, _ = self.get_context(request, group_id, conversation_id)
        message = get_object_or_404(
            ConversationMessage.objects.filter(visible_messages(periods), conversation=conversation), pk=message_id,
        )
        image = get_object_or_404(ConversationMessageImage, message=message)
        data = forward_image(image.data) if request.query_params.get('forward') == '1' else image.data
        return no_store(Response({'image': base64.b64encode(data).decode('ascii')}))


class ConversationReadView(ConversationMessagesView):
    http_method_names = ['post', 'options']

    @transaction.atomic
    def post(self, request, group_id, conversation_id):
        conversation, periods, _ = self.get_context(request, group_id, conversation_id)
        serializer = ReadMessagesSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        ids = set(serializer.validated_data['ids'])
        visible = set(ConversationMessage.objects.filter(
            visible_messages(periods), conversation=conversation, id__in=ids,
        ).values_list('id', flat=True))
        if ids != visible:
            raise PermissionDenied('Some messages are not visible.')
        existing = set(ConversationMessageRead.objects.filter(
            user=request.user, message_id__in=ids,
        ).values_list('message_id', flat=True))
        ConversationMessageRead.objects.bulk_create([
            ConversationMessageRead(user=request.user, message_id=message_id) for message_id in ids - existing
        ])
        unread = unread_messages([conversation], periods, request.user).aggregate(count=Count('id'), first=Min('id'))
        return no_store(Response({'unread': unread['count'], 'first_unread': unread['first']}))


class ConversationImageView(APIView):
    permission_classes = [AcceptedTerms]

    def get_context(self, request, group_id, conversation_id, *, write=False):
        group, periods, active = group_context(request, group_id, write=write, leader=write)
        conversation = get_object_or_404(
            accessible_conversations(group, periods, active), pk=conversation_id, step_id__isnull=True,
        )
        return conversation, periods

    @transaction.atomic
    def get(self, request, group_id, conversation_id):
        conversation, periods = self.get_context(request, group_id, conversation_id)
        image = get_object_or_404(GroupConversationImage.objects.filter(visible_periods(periods)), conversation=conversation)
        return no_store(Response({'image': base64.b64encode(image.data).decode('ascii')}))

    @transaction.atomic
    def put(self, request, group_id, conversation_id):
        conversation, _ = self.get_context(request, group_id, conversation_id, write=True)
        serializer = GroupMediaImageSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        GroupConversationImage.objects.update_or_create(conversation=conversation, defaults={
            'user': request.user, 'data': serializer.validated_data['image'], 'created_at': timezone.now(),
        })
        return no_store(Response(status=204))

    @transaction.atomic
    def delete(self, request, group_id, conversation_id):
        conversation, periods = self.get_context(request, group_id, conversation_id, write=True)
        get_object_or_404(GroupConversationImage.objects.filter(visible_periods(periods)), conversation=conversation).delete()
        return no_store(Response(status=204))
