from collections import Counter

from django.db import transaction
from django.db.models import Count, Q
from django.http import Http404
from django.shortcuts import get_object_or_404
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from core.models import (
    ActiveCatalog, GroupTreatment, MediaMessage, MediaMessageEdit, MediaMessageRead, MediaReaction, Membership,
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
    periods = list(Membership.objects.filter(group=group, user=request.user).order_by('started_at', 'id'))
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
        interval = Q(created_at__gte=period.started_at)
        if period.ended_at is not None:
            interval &= Q(created_at__lt=period.ended_at)
        visibility |= interval
    return visibility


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


def progress_state(treatment, user, active, periods):
    identities = media_identities(treatment)
    allowed = {item['id'] for item in identities if item['id']}
    if treatment.version.content['references']:
        allowed.add('bible')
    statuses = dict(TreatmentProgress.objects.filter(
        treatment=treatment, user=user, key__in=allowed,
    ).order_by('key').values_list('key', 'status'))
    ids = [item['id'] for item in identities if item['id']]
    summaries = {identity: {'reactions': {}, 'own_reaction': '', 'unread': 0} for identity in ids}
    filters = {'group_id': treatment.group_id, 'step_id': treatment.version.step_id, 'media_id__in': ids}
    seen = set()
    for reaction in MediaReaction.objects.filter(visible_periods(periods), **filters).order_by('-id'):
        identity = str(reaction.media_id)
        key = (identity, reaction.user_id)
        if key in seen:
            continue
        seen.add(key)
        if reaction.emoji:
            counts = summaries[identity]['reactions']
            counts[reaction.emoji] = counts.get(reaction.emoji, 0) + 1
        if reaction.user_id == user.id:
            summaries[identity]['own_reaction'] = reaction.emoji
    unread = MediaMessage.objects.filter(visible_periods(periods), **filters).exclude(user=user).exclude(
        pk__in=MediaMessageRead.objects.filter(user=user).values('message_id'),
    ).values('media_id').annotate(total=Count('id'))
    for item in unread:
        summaries[str(item['media_id'])]['unread'] = item['total']
    return {'media': identities, 'completed': list(statuses), 'statuses': statuses,
            'summaries': summaries, 'can_write': active}


class ProgressSerializer(serializers.Serializer):
    keys = serializers.ListField(child=serializers.CharField(max_length=42), allow_empty=False, max_length=500)
    completed = serializers.BooleanField(required=False)
    status = serializers.ChoiceField(choices=('viewed', 'skipped', 'pending'), required=False)

    def validate(self, attrs):
        if ('completed' in attrs) == ('status' in attrs):
            raise serializers.ValidationError('Provide exactly one progress status.')
        return attrs


class TreatmentProgressView(APIView):
    permission_classes = [IsAuthenticated]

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
    kind = serializers.ChoiceField(choices=('comment', 'question', 'reaction'))
    text = serializers.CharField(required=False, max_length=5000, trim_whitespace=True)
    emoji = serializers.ChoiceField(choices=('', *EMOJI), required=False, allow_blank=True)
    reply_to = serializers.IntegerField(min_value=1, required=False, allow_null=True)

    def validate(self, attrs):
        if attrs['kind'] == 'reaction':
            if 'emoji' not in attrs or 'text' in attrs or 'reply_to' in attrs:
                raise serializers.ValidationError('A reaction requires only an emoji.')
        elif not attrs.get('text') or 'emoji' in attrs:
            raise serializers.ValidationError('A comment or question requires text.')
        return attrs


def discussion_state(group, treatment, media_id, periods, user):
    filters = {'group': group, 'step_id': treatment.version.step_id, 'media_id': media_id}
    visibility = visible_periods(periods)
    messages = list(MediaMessage.objects.filter(visibility, **filters).order_by('created_at', 'id'))
    visible_ids = {message.id for message in messages}
    edits = {}
    for edit in MediaMessageEdit.objects.filter(visibility, message_id__in=visible_ids).order_by('created_at', 'id'):
        edits[edit.message_id] = edit.text
    reactions = {}
    for reaction in MediaReaction.objects.filter(visibility, **filters).order_by('created_at', 'id'):
        reactions[reaction.user_id] = reaction.emoji
    return {
        'messages': [
            {'id': message.id, 'user_id': message.user_id, 'own': message.user_id == user.id,
             'kind': message.kind, 'text': edits.get(message.id, message.text),
             'reply_to': message.reply_to_id if message.reply_to_id in visible_ids else None,
             'created_at': message.created_at}
            for message in messages
        ],
        'reactions': [{'user_id': user_id, 'emoji': emoji} for user_id, emoji in reactions.items() if emoji],
        'own_reaction': reactions.get(user.id, ''),
    }


class MediaDiscussionView(APIView):
    permission_classes = [IsAuthenticated]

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
        return no_store(Response(discussion_state(group, treatment, media_id, periods, request.user)))

    @transaction.atomic
    def post(self, request, group_id, treatment_id, index=None):
        group, treatment, periods, _, media_id = self.get_context(request, group_id, treatment_id, index, write=True)
        serializer = DiscussionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        if index is None and (data['kind'] == 'reaction' or (data['kind'] == 'comment' and not data.get('reply_to'))):
            return no_store(Response({'detail': 'Only questions and replies are supported.'}, status=400))
        base = {'group': group, 'step_id': treatment.version.step_id, 'media_id': media_id, 'user': request.user}
        if data['kind'] == 'reaction':
            MediaReaction.objects.create(**base, emoji=data['emoji'])
        else:
            reply_to = None
            if data.get('reply_to') is not None:
                reply_to = get_object_or_404(
                    MediaMessage.objects.filter(visible_periods(periods)),
                    group=group, step_id=treatment.version.step_id, media_id=media_id, pk=data['reply_to'],
                )
            MediaMessage.objects.create(**base, kind=data['kind'], text=data['text'], reply_to=reply_to)
        return no_store(Response(discussion_state(group, treatment, media_id, periods, request.user)))

    @transaction.atomic
    def patch(self, request, group_id, treatment_id, index=None):
        group, treatment, periods, _, media_id = self.get_context(request, group_id, treatment_id, index, write=True)
        serializer = EditMessageSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        message = get_object_or_404(
            MediaMessage.objects.filter(visible_periods(periods)), group=group, step_id=treatment.version.step_id,
            media_id=media_id, pk=serializer.validated_data['id'], user=request.user,
        )
        MediaMessageEdit.objects.create(message=message, text=serializer.validated_data['text'])
        return no_store(Response(discussion_state(group, treatment, media_id, periods, request.user)))


class EditMessageSerializer(serializers.Serializer):
    id = serializers.IntegerField(min_value=1)
    text = serializers.CharField(max_length=5000, trim_whitespace=True)


class MediaReadView(MediaDiscussionView):
    @transaction.atomic
    def post(self, request, group_id, treatment_id, index):
        group, treatment, periods, _, media_id = self.get_context(request, group_id, treatment_id, index)
        serializer = ReadMessagesSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        ids = set(serializer.validated_data['ids'])
        visible = set(MediaMessage.objects.filter(
            visible_periods(periods), group=group, step_id=treatment.version.step_id, media_id=media_id, id__in=ids,
        ).values_list('id', flat=True))
        if ids != visible:
            raise PermissionDenied('Some messages are not visible.')
        already_read = set(MediaMessageRead.objects.filter(user=request.user, message_id__in=ids).values_list('message_id', flat=True))
        MediaMessageRead.objects.bulk_create([
            MediaMessageRead(user=request.user, message_id=message_id) for message_id in ids - already_read
        ])
        unread = MediaMessage.objects.filter(
            visible_periods(periods), group=group, step_id=treatment.version.step_id, media_id=media_id,
        ).exclude(user=request.user).exclude(
            pk__in=MediaMessageRead.objects.filter(user=request.user).values('message_id'),
        ).count()
        return no_store(Response({'unread': unread}))


class ReadMessagesSerializer(serializers.Serializer):
    ids = serializers.ListField(child=serializers.IntegerField(min_value=1), allow_empty=True, max_length=5000)
