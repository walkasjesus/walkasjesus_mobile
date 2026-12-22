import base64
from collections import Counter

from django.db import transaction
from django.db.models import Exists, OuterRef, Q
from django.http import Http404
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied
from core.terms import AcceptedTerms
from rest_framework.response import Response
from rest_framework.views import APIView

from core.images import GroupMediaImageSerializer, MAX_IMAGE_BASE64_LENGTH, forward_image
from core.history import membership_periods
from core.models import (
    ActiveCatalog, GroupTreatment, MediaMessage, MediaMessageEdit, MediaMessageImage, MediaMessageReaction, MediaMessageRead, MediaReaction, Membership,
    StepMediaLink, StepVersion, StudyGroup, TreatmentProgress,
)


EMOJI = (
    '👍', '❤️', '🙏', '😊', '🤔', '🎉', '😍', '😢', '😮', '👏', '💪', '✨',
    '🔥', '💡', '🥰', '😌', '🤗', '😄', '😇', '💯', '👎', '✅', '🕊️', '💖',
)
MEDIA_FIELDS = ('title', 'type', 'language', 'url')


def no_store(response):
    response['Cache-Control'] = 'private, no-store'
    return response


def context(request, group_id, treatment_id, *, write=False):
    group = get_object_or_404(StudyGroup.objects.select_for_update(), pk=group_id)
    periods = membership_periods(group.pk, request.user)
    if not periods:
        raise PermissionDenied('Group membership is required.')
    active = any(period.ended_at is None for period in periods)
    if write and not active:
        raise PermissionDenied('An active group membership is required.')
    treatment = get_object_or_404(GroupTreatment.objects.select_related('version'), pk=treatment_id, group=group)
    if not active and not GroupTreatment.objects.filter(
        treatment_visibility(periods), pk=treatment.pk,
    ).exists():
        raise PermissionDenied('This treatment is outside your membership periods.')
    return group, treatment, periods, active


def treatment_visibility(periods):
    visibility = Q(pk__in=[])
    for period in periods:
        if period.ended_at is None:
            return Q()
        visibility |= Q(selected_at__lt=period.ended_at)
    return visibility


def visible_periods(periods):
    visibility = Q(pk__in=[])
    for period in periods:
        interval = Q(created_at__gte=period.history_start or period.started_at)
        if period.ended_at is not None:
            interval &= Q(created_at__lt=period.ended_at)
        visibility |= interval
    return visibility


def visible_messages(periods):
    deleted = Q(pk__in=[])
    visible = Q(pk__in=[])
    for period in periods:
        messages = Q(created_at__gte=period.history_start or period.started_at)
        if period.ended_at is not None:
            messages &= Q(created_at__lt=period.ended_at)
        if period.history_start is not None:
            messages &= ~Q(created_at__lt=period.started_at, deleted_at__lt=period.started_at)
        visible |= messages
        interval = Q(deleted_at__gte=period.started_at)
        if period.ended_at is not None:
            interval &= Q(deleted_at__lt=period.ended_at)
        deleted |= interval
    return visible & ~deleted


def media_identities(treatment):
    media = treatment.version.content['media']
    StepVersion.objects.select_for_update().get(pk=treatment.version_id)
    existing = dict(treatment.version.media_links.values_list('index', 'media_id'))
    needs_matching = any(not item.get('id') and index not in existing for index, item in enumerate(media))
    catalog = ActiveCatalog.objects.filter(pk=1).first() if needs_matching else None
    current = next(
        (step['media'] for step in catalog.document['steps'] if step['id'] == treatment.version.step_id), []
    ) if catalog else []
    signatures = [tuple(item.get(field) for field in MEDIA_FIELDS) for item in media]
    current_signatures = [tuple(item.get(field) for field in MEDIA_FIELDS) for item in current]
    snapshot_counts = Counter(signatures)
    current_counts = Counter(current_signatures)
    current_by_signature = dict(zip(current_signatures, current))
    result = []
    links = []
    for index, item in enumerate(media):
        identity = existing.get(index) or item.get('id')
        signature = signatures[index]
        if not identity and snapshot_counts[signature] == 1 and current_counts[signature] == 1:
            identity = current_by_signature[signature].get('id')
            if identity:
                links.append(StepMediaLink(version=treatment.version, index=index, media_id=identity))
        result.append({'index': index, 'id': str(identity) if identity else None})
    StepMediaLink.objects.bulk_create(links)
    return result


def unread_by_section(group_id, step_id, media_ids, periods, user, *, group_media=False):
    counts = {str(media_id): {'question': 0, 'comment': 0} for media_id in media_ids}
    media_filter = Q(media_id__in=media_ids)
    if None in media_ids:
        media_filter |= Q(media_id__isnull=True)
    messages = list(MediaMessage.objects.filter(
        visible_messages(periods), media_filter, group_id=group_id, step_id=step_id, group_media=group_media,
    ).annotate(
        has_read=Exists(MediaMessageRead.objects.filter(user=user, message_id=OuterRef('pk'))),
    ).values('id', 'media_id', 'user_id', 'kind', 'reply_to_id', 'has_read'))
    by_id = {message['id']: message for message in messages}
    roots = {}
    for message in messages:
        chain = []
        seen = set()
        current = message
        while current['id'] not in roots:
            if current['id'] in seen:
                raise ValueError('Invalid media discussion reply cycle.')
            seen.add(current['id'])
            chain.append(current['id'])
            parent = by_id.get(current['reply_to_id'])
            if parent is None:
                roots[current['id']] = current['kind']
                break
            current = parent
        section = roots[current['id']]
        for message_id in chain:
            roots[message_id] = section
        if message['media_id'] is None and message['reply_to_id'] is not None:
            continue
        if message['user_id'] != user.id and not message['has_read']:
            counts[str(message['media_id'])][section] += 1
    return counts


def media_summaries(group_id, step_id, ids, periods, user, *, group_media=False):
    summaries = {identity: {'reactions': {}, 'reactors': [], 'own_reaction': '', 'unread': 0,
                            'unread_by_section': {'question': 0, 'comment': 0}} for identity in ids}
    if not summaries:
        return summaries
    filters = {'group_id': group_id, 'step_id': step_id, 'media_id__in': ids, 'group_media': group_media}
    active_members = set(Membership.objects.filter(group_id=group_id, ended_at__isnull=True).values_list('user_id', flat=True)) \
        if any(period.ended_at is None for period in periods) else set()
    seen = set()
    for reaction in MediaReaction.objects.filter(visible_periods(periods), **filters).select_related('user').order_by('-id'):
        identity = str(reaction.media_id)
        key = (identity, reaction.user_id)
        if key in seen:
            continue
        seen.add(key)
        if reaction.emoji:
            counts = summaries[identity]['reactions']
            counts[reaction.emoji] = counts.get(reaction.emoji, 0) + 1
            summaries[identity]['reactors'].append({
                'user_id': reaction.user_id, 'emoji': reaction.emoji,
                'name': reaction.user.first_name if reaction.user_id in active_members else None,
            })
        if reaction.user_id == user.id:
            summaries[identity]['own_reaction'] = reaction.emoji
    unread = unread_by_section(group_id, step_id, ids, periods, user, group_media=group_media)
    for identity, counts in unread.items():
        summaries[identity]['unread_by_section'] = counts
        summaries[identity]['unread'] = sum(counts.values())
    return summaries


def progress_state(treatment, user, active, periods):
    identities = media_identities(treatment)
    allowed = {item['id'] for item in identities if item['id']}
    if treatment.version.content['references']:
        allowed.add('bible')
    statuses = dict(TreatmentProgress.objects.filter(
        treatment=treatment, user=user, key__in=allowed,
    ).order_by('key').values_list('key', 'status'))
    ids = [item['id'] for item in identities if item['id']]
    summaries = media_summaries(treatment.group_id, treatment.version.step_id, ids, periods, user)
    questions = unread_by_section(treatment.group_id, treatment.version.step_id, [None], periods, user)['None']
    return {'media': identities, 'completed': list(statuses), 'statuses': statuses,
            'summaries': summaries, 'questions_unread': sum(questions.values()), 'can_write': active}


class ProgressSerializer(serializers.Serializer):
    keys = serializers.ListField(child=serializers.CharField(max_length=42), allow_empty=False, max_length=500)
    completed = serializers.BooleanField(required=False)
    status = serializers.ChoiceField(choices=('viewed', 'skipped', 'pending'), required=False)

    def validate(self, attrs):
        if ('completed' in attrs) == ('status' in attrs):
            raise serializers.ValidationError('Provide exactly one progress status.')
        return attrs


class TreatmentProgressView(APIView):
    permission_classes = [AcceptedTerms]

    @transaction.atomic
    def get(self, request, group_id, treatment_id):
        _, treatment, periods, active = context(request, group_id, treatment_id)
        return no_store(Response(progress_state(treatment, request.user, active, periods)))

    @transaction.atomic
    def put(self, request, group_id, treatment_id):
        _, treatment, periods, active = context(request, group_id, treatment_id, write=True)
        serializer = ProgressSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        state = progress_state(treatment, request.user, active, periods)
        allowed = {item['id'] for item in state['media'] if item['id']}
        if treatment.version.content['references']:
            allowed.add('bible')
        keys = set(serializer.validated_data['keys'])
        if not keys <= allowed:
            return no_store(Response({'detail': 'Unknown or unavailable media.'}, status=400))
        status = serializer.validated_data.get('status')
        if status is None:
            status = 'viewed' if serializer.validated_data['completed'] else 'pending'
        if status != 'pending':
            existing = set(TreatmentProgress.objects.filter(
                treatment=treatment, user=request.user, key__in=keys,
            ).values_list('key', flat=True))
            TreatmentProgress.objects.filter(treatment=treatment, user=request.user, key__in=keys).update(status=status)
            TreatmentProgress.objects.bulk_create([
                TreatmentProgress(treatment=treatment, user=request.user, key=key, status=status) for key in keys - existing
            ])
        else:
            TreatmentProgress.objects.filter(treatment=treatment, user=request.user, key__in=keys).delete()
        return no_store(Response(progress_state(treatment, request.user, active, periods)))


class DiscussionSerializer(serializers.Serializer):
    kind = serializers.ChoiceField(choices=('comment', 'question', 'reaction', 'message_reaction'))
    text = serializers.CharField(required=False, max_length=5000, trim_whitespace=True, allow_blank=True)
    emoji = serializers.ChoiceField(choices=('', *EMOJI), required=False, allow_blank=True)
    reply_to = serializers.IntegerField(min_value=1, required=False, allow_null=True)
    message_id = serializers.IntegerField(min_value=1, required=False)
    image = serializers.CharField(max_length=MAX_IMAGE_BASE64_LENGTH, trim_whitespace=False, required=False)
    rights_confirmed = serializers.BooleanField(required=False)

    def validate(self, attrs):
        if attrs['kind'] in ('reaction', 'message_reaction'):
            required = {'kind', 'emoji'} | ({'message_id'} if attrs['kind'] == 'message_reaction' else set())
            if set(attrs) != required:
                raise serializers.ValidationError('A reaction requires only an emoji.')
        else:
            if 'emoji' in attrs or 'message_id' in attrs:
                raise serializers.ValidationError('Invalid message fields.')
            if 'image' in attrs:
                image = GroupMediaImageSerializer(data={
                    'image': attrs['image'], 'rights_confirmed': attrs.get('rights_confirmed', False),
                })
                image.is_valid(raise_exception=True)
                attrs['image'] = image.validated_data['image']
            elif 'rights_confirmed' in attrs:
                raise serializers.ValidationError('Image rights confirmation requires an image.')
            if not attrs.get('text') and 'image' not in attrs:
                raise serializers.ValidationError('A comment, question or image is required.')
        return attrs


def discussion_state(group, treatment, media_id, periods, user, *, group_media=False):
    filters = {'group': group, 'step_id': treatment.version.step_id, 'media_id': media_id, 'group_media': group_media}
    visibility = visible_periods(periods)
    messages = list(MediaMessage.objects.filter(visible_messages(periods), **filters).select_related('user').order_by('created_at', 'id'))
    visible_ids = {message.id for message in messages}
    edits = {}
    for edit in MediaMessageEdit.objects.filter(visibility, message_id__in=visible_ids).order_by('created_at', 'id'):
        edits[edit.message_id] = edit.text
    active = any(period.ended_at is None for period in periods)
    leader = any(period.ended_at is None and period.leader for period in periods)
    active_members = set(Membership.objects.filter(
        group=group, ended_at__isnull=True,
    ).values_list('user_id', flat=True)) if active else set()
    reactions = {}
    for reaction in MediaReaction.objects.filter(visibility, **filters).select_related('user').order_by('created_at', 'id'):
        reactions[reaction.user_id] = {
            'user_id': reaction.user_id, 'emoji': reaction.emoji,
            'name': reaction.user.first_name if reaction.user_id in active_members else None,
        }
    message_reactions = {}
    for reaction in MediaMessageReaction.objects.filter(visibility, message_id__in=visible_ids).select_related('user').order_by('created_at', 'id'):
        message_reactions[(reaction.message_id, reaction.user_id)] = reaction
    by_message = {message_id: [] for message_id in visible_ids}
    for (message_id, user_id), reaction in message_reactions.items():
        if reaction.emoji:
            by_message[message_id].append({
                'user_id': user_id, 'emoji': reaction.emoji,
                'name': reaction.user.first_name if user_id in active_members else None,
            })
    image_ids = set(MediaMessageImage.objects.filter(message_id__in=visible_ids).values_list('message_id', flat=True))
    return {
        'messages': [
            {'id': message.id, 'user_id': message.user_id, 'own': message.user_id == user.id,
             'name': message.user.first_name if message.user_id in active_members else None,
             'kind': message.kind, 'text': edits.get(message.id, message.text),
             'has_image': message.id in image_ids, 'reactors': by_message[message.id],
             'own_reaction': message_reactions[(message.id, user.id)].emoji if (message.id, user.id) in message_reactions else '',
             'can_delete': active and (message.user_id == user.id or
                                       (leader and media_id is None and message.kind == 'question')),
             'reply_to': message.reply_to_id if message.reply_to_id in visible_ids else None,
             'created_at': message.created_at}
            for message in messages
        ],
        'reactions': [reaction for reaction in reactions.values() if reaction['emoji']],
        'own_reaction': reactions.get(user.id, {}).get('emoji', ''),
    }


class MediaDiscussionView(APIView):
    permission_classes = [AcceptedTerms]
    group_media = False

    def get_context(self, request, group_id, treatment_id, index, *, write=False):
        group, treatment, periods, active = context(request, group_id, treatment_id, write=write)
        if index is None:
            return group, treatment, periods, active, None
        identities = media_identities(treatment)
        if index < 0 or index >= len(identities) or identities[index]['id'] is None:
            raise Http404('Media identity is unavailable.')
        return group, treatment, periods, active, identities[index]['id']

    @transaction.atomic
    def get(self, request, group_id, treatment_id, index=None):
        group, treatment, periods, _, media_id = self.get_context(request, group_id, treatment_id, index)
        return no_store(Response(discussion_state(group, treatment, media_id, periods, request.user, group_media=self.group_media)))

    @transaction.atomic
    def post(self, request, group_id, treatment_id, index=None):
        group, treatment, periods, _, media_id = self.get_context(request, group_id, treatment_id, index, write=True)
        serializer = DiscussionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        if index is None and (data['kind'] == 'reaction' or (data['kind'] == 'comment' and not data.get('reply_to'))):
            return no_store(Response({'detail': 'Only questions and replies are supported.'}, status=400))
        base = {'group': group, 'step_id': treatment.version.step_id, 'media_id': media_id,
                'group_media': self.group_media, 'user': request.user}
        if data['kind'] == 'reaction':
            MediaReaction.objects.create(**base, emoji=data['emoji'])
        elif data['kind'] == 'message_reaction':
            message = get_object_or_404(
                MediaMessage.objects.filter(visible_messages(periods)), group=group, step_id=treatment.version.step_id,
                media_id=media_id, group_media=self.group_media, pk=data['message_id'], deleted_at__isnull=True,
            )
            MediaMessageReaction.objects.create(message=message, user=request.user, emoji=data['emoji'])
        else:
            reply_to = None
            if data.get('reply_to') is not None:
                reply_to = get_object_or_404(
                    MediaMessage.objects.filter(visible_messages(periods)),
                    group=group, step_id=treatment.version.step_id, media_id=media_id, group_media=self.group_media,
                    pk=data['reply_to'], deleted_at__isnull=True,
                )
            message = MediaMessage.objects.create(**base, kind=data['kind'], text=data.get('text', ''), reply_to=reply_to)
            if 'image' in data:
                MediaMessageImage.objects.create(message=message, data=data['image'])
        return no_store(Response(discussion_state(group, treatment, media_id, periods, request.user, group_media=self.group_media)))

    @transaction.atomic
    def patch(self, request, group_id, treatment_id, index=None):
        group, treatment, periods, _, media_id = self.get_context(request, group_id, treatment_id, index, write=True)
        serializer = EditMessageSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        message = get_object_or_404(
            MediaMessage.objects.filter(visible_messages(periods)), group=group, step_id=treatment.version.step_id,
            media_id=media_id, group_media=self.group_media, pk=serializer.validated_data['id'],
            user=request.user, deleted_at__isnull=True,
        )
        MediaMessageEdit.objects.create(message=message, text=serializer.validated_data['text'])
        return no_store(Response(discussion_state(group, treatment, media_id, periods, request.user, group_media=self.group_media)))

    @transaction.atomic
    def delete(self, request, group_id, treatment_id, index=None):
        group, treatment, periods, _, media_id = self.get_context(request, group_id, treatment_id, index, write=True)
        serializer = MessageIdSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        message = get_object_or_404(
            MediaMessage.objects.filter(visible_messages(periods)), group=group, step_id=treatment.version.step_id,
            media_id=media_id, group_media=self.group_media, pk=serializer.validated_data['id'],
        )
        leader = any(period.ended_at is None and period.leader for period in periods)
        if message.user_id != request.user.id and not (leader and index is None and message.kind == 'question'):
            raise PermissionDenied('Only the author or a group leader can delete this question.')
        if message.deleted_at is not None:
            raise PermissionDenied('This message is already deleted.')
        message.deleted_at = timezone.now()
        message.save(update_fields=['deleted_at'])
        return no_store(Response(discussion_state(group, treatment, media_id, periods, request.user, group_media=self.group_media)))


class MessageIdSerializer(serializers.Serializer):
    id = serializers.IntegerField(min_value=1)


class GroupQuestionShareView(MediaDiscussionView):
    @transaction.atomic
    def post(self, request, group_id, treatment_id):
        group, treatment, periods, _, _ = self.get_context(request, group_id, treatment_id, None, write=True)
        serializer = GroupQuestionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        existing = MediaMessage.objects.filter(visible_messages(periods)).filter(
            group=group, step_id=treatment.version.step_id, media_id=None, group_media=False,
            user=request.user, kind='question', text=serializer.validated_data['text'], reply_to=None, deleted_at=None,
        ).exists()
        if not existing:
            MediaMessage.objects.create(group=group, step_id=treatment.version.step_id, user=request.user,
                                        kind='question', text=serializer.validated_data['text'])
        return no_store(Response(discussion_state(group, treatment, None, periods, request.user)))


class GroupQuestionSerializer(serializers.Serializer):
    text = serializers.CharField(max_length=256)


class MediaMessageImageView(MediaDiscussionView):
    http_method_names = ['get', 'head', 'options']

    @transaction.atomic
    def get(self, request, group_id, treatment_id, message_id, index=None):
        group, treatment, periods, _, media_id = self.get_context(request, group_id, treatment_id, index)
        message = get_object_or_404(
            MediaMessage.objects.filter(visible_messages(periods)), group=group, step_id=treatment.version.step_id,
            media_id=media_id, group_media=self.group_media, pk=message_id,
        )
        image = get_object_or_404(MediaMessageImage, message=message)
        data = forward_image(image.data) if request.query_params.get('forward') == '1' else image.data
        return no_store(Response({'image': base64.b64encode(data).decode('ascii')}))


class EditMessageSerializer(MessageIdSerializer):
    text = serializers.CharField(max_length=5000, trim_whitespace=True)


class MediaReadView(MediaDiscussionView):
    @transaction.atomic
    def post(self, request, group_id, treatment_id, index=None):
        group, treatment, periods, _, media_id = self.get_context(request, group_id, treatment_id, index)
        serializer = ReadMessagesSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        ids = set(serializer.validated_data['ids'])
        visible = set(MediaMessage.objects.filter(
            visible_messages(periods), group=group, step_id=treatment.version.step_id, media_id=media_id,
            group_media=self.group_media, id__in=ids,
        ).values_list('id', flat=True))
        if ids != visible:
            raise PermissionDenied('Some messages are not visible.')
        already_read = set(MediaMessageRead.objects.filter(user=request.user, message_id__in=ids).values_list('message_id', flat=True))
        MediaMessageRead.objects.bulk_create([
            MediaMessageRead(user=request.user, message_id=message_id) for message_id in ids - already_read
        ])
        counts = unread_by_section(group.pk, treatment.version.step_id, [media_id], periods, request.user,
                                   group_media=self.group_media)[str(media_id)]
        return no_store(Response({'unread': sum(counts.values()), 'unread_by_section': counts}))


class ReadMessagesSerializer(serializers.Serializer):
    ids = serializers.ListField(child=serializers.IntegerField(min_value=1), allow_empty=True, max_length=5000)
