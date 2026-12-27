from datetime import UTC, timedelta
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from django.db import transaction
from django.db.models import Exists, OuterRef, Prefetch, Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.dateparse import parse_datetime
from rest_framework import serializers
from core.terms import AcceptedTerms
from rest_framework.response import Response
from rest_framework.views import APIView

from core.groups import active_membership, propose_group_step
from core.media_interactions import no_store
from core.models import (
    ActiveCatalog, CalendarAttendance, CalendarEntry, CalendarNotice, CalendarOption,
    CalendarVote, Membership, NotificationPreferences, StudyGroup,
)


def zoned_datetime(value, zone):
    try:
        parsed = parse_datetime(value)
    except ValueError:
        parsed = None
    if parsed is None:
        raise serializers.ValidationError('Use YYYY-MM-DD HH:MM, optionally with a UTC offset.')
    if parsed.tzinfo is not None:
        return parsed
    candidates = set()
    for fold in (0, 1):
        candidate = parsed.replace(tzinfo=zone, fold=fold).astimezone(UTC)
        if candidate.astimezone(zone).replace(tzinfo=None) == parsed:
            candidates.add(candidate)
    if not candidates:
        raise serializers.ValidationError('This local time does not exist because the clock moves forward. Choose another time.')
    return min(candidates)


class SlotSerializer(serializers.Serializer):
    starts_at = serializers.CharField(max_length=40)
    ends_at = serializers.CharField(max_length=40)


class RecurrenceSerializer(serializers.Serializer):
    count = serializers.IntegerField(min_value=1, max_value=52)
    interval_weeks = serializers.IntegerField(min_value=1, max_value=52)


class EntrySerializer(serializers.Serializer):
    title = serializers.CharField(max_length=150)
    location = serializers.CharField(max_length=300)
    timezone = serializers.CharField(max_length=64)
    step_id = serializers.IntegerField(min_value=1, max_value=77, allow_null=True, required=False, default=None)
    kind = serializers.ChoiceField(choices=('event', 'poll'))
    starts_at = serializers.CharField(max_length=40, required=False)
    ends_at = serializers.CharField(max_length=40, required=False)
    options = SlotSerializer(many=True, min_length=1, max_length=20, required=False)
    recurrence = RecurrenceSerializer(required=False)
    request_key = serializers.CharField(max_length=80, required=False)

    def validate(self, attrs):
        try:
            zone = ZoneInfo(attrs['timezone'])
        except (ValueError, ZoneInfoNotFoundError):
            raise serializers.ValidationError({'timezone': 'Choose an IANA timezone, for example Europe/Amsterdam.'})
        if self.instance and ('recurrence' in attrs or 'request_key' in attrs):
            raise serializers.ValidationError('Edit each meeting separately.')
        if attrs.get('recurrence', {}).get('count', 1) > 1 and not attrs.get('request_key'):
            raise serializers.ValidationError('A planning request key is required for a series.')
        if attrs['kind'] == 'poll':
            if not attrs.get('options') or 'starts_at' in attrs or 'ends_at' in attrs:
                raise serializers.ValidationError('A poll needs one to twenty options and no fixed time.')
            slots = attrs['options']
        else:
            if 'starts_at' not in attrs or 'ends_at' not in attrs or 'options' in attrs:
                raise serializers.ValidationError('An event needs a start and end time and no poll options.')
            slots = [attrs]
        for slot in slots:
            for key in ('starts_at', 'ends_at'):
                slot[key] = zoned_datetime(slot[key], zone)
            if slot['ends_at'] <= slot['starts_at']:
                raise serializers.ValidationError('The end must be after the start.')
        if len({slot['starts_at'] for slot in slots}) != len(slots):
            raise serializers.ValidationError('Poll start times must be distinct.')
        if attrs['step_id'] is None:
            attrs['step'] = {}
            return attrs
        if self.instance and attrs['step_id'] == self.instance.step_id:
            attrs['step'] = self.instance.step
            return attrs
        catalog = ActiveCatalog.objects.filter(pk=1).first()
        step = next((step for step in catalog.document['steps'] if step['id'] == attrs['step_id']), None) if catalog else None
        if step is None:
            raise serializers.ValidationError({'step_id': 'This step is not available in the catalog.'})
        attrs['step'] = {
            language: {'title': value['title'], 'url': step['urls'][language]}
            for language, value in step['translations'].items()
        }
        return attrs


class AnswerSerializer(serializers.Serializer):
    answer = serializers.ChoiceField(choices=('yes', 'maybe', 'no'))
    option_id = serializers.IntegerField(min_value=1, required=False)
    through = serializers.IntegerField(min_value=1, required=False)
    comment = serializers.CharField(max_length=250, allow_blank=True, required=False, trim_whitespace=False)


class PollAnswerSerializer(serializers.Serializer):
    answers = AnswerSerializer(many=True, min_length=1, max_length=20)
    through = serializers.IntegerField(min_value=1, required=False)

    def validate_answers(self, values):
        ids = [value.get('option_id') for value in values]
        if None in ids or len(set(ids)) != len(ids):
            raise serializers.ValidationError('Answer each poll date exactly once.')
        return values


class ActionSerializer(serializers.Serializer):
    action = serializers.ChoiceField(choices=('confirm', 'cancel', 'read'))
    option_id = serializers.IntegerField(min_value=1, required=False)
    through = serializers.IntegerField(min_value=1, required=False)


def entries_for(user):
    active = Membership.objects.filter(user=user, ended_at__isnull=True).values('group_id')
    users = Membership.objects.filter(ended_at__isnull=True, user__is_active=True).select_related('user')
    return CalendarEntry.objects.filter(group_id__in=active).select_related('group').prefetch_related(
        'options',
        Prefetch('options__votes', queryset=CalendarVote.objects.select_related('user')),
        Prefetch('attendance', queryset=CalendarAttendance.objects.select_related('user')),
        Prefetch('notices', queryset=CalendarNotice.objects.filter(recipient=user, read_at__isnull=True)),
        Prefetch('group__memberships', queryset=users),
    ).order_by('starts_at', 'id')


def entry_data(entry, user):
    members = {member.user_id for member in entry.group.memberships.all()}

    def answers(items, *, comments=False):
        return [
            {'user_id': item.user_id, 'name': item.user.first_name or '—', 'answer': item.answer,
             **({'comment': item.comment} if comments and item.comment else {})}
            for item in items if item.user_id in members and item.user.is_active
        ]

    notices = list(entry.notices.all())
    return {
        'id': entry.id, 'group_id': entry.group_id, 'group_name': entry.group.name,
        'title': entry.title, 'location': entry.location, 'timezone': entry.timezone,
        'step_id': entry.step_id, 'step': entry.step, 'kind': entry.kind,
        'starts_at': entry.starts_at, 'ends_at': entry.ends_at,
        'cancelled': entry.cancelled, 'confirmed_option_id': entry.confirmed_option_id,
        'viewer_id': user.pk,
        'members': list({
            member.user_id: {'id': member.user_id, 'name': member.user.first_name}
            for member in entry.group.memberships.all()
        }.values()),
        'attendance': answers(entry.attendance.all()),
        'options': [
            {'id': option.id, 'starts_at': option.starts_at, 'ends_at': option.ends_at, 'votes': answers(option.votes.all(), comments=True)}
            for option in entry.options.all()
        ],
        'unread': len(notices), 'through': max((notice.id for notice in notices), default=None),
    }


def notify(entry, actor):
    recipients = Membership.objects.filter(group=entry.group, ended_at__isnull=True).exclude(user=actor).values_list('user_id', flat=True).distinct()
    CalendarNotice.objects.bulk_create([CalendarNotice(entry=entry, recipient_id=user_id) for user_id in recipients])


def attention_poll_count(user):
    active = Membership.objects.filter(user=user, ended_at__isnull=True)
    leaders = active.filter(group_id=OuterRef('group_id'), leader=True)
    votes = CalendarVote.objects.filter(option_id=OuterRef('pk'), user=user)
    missing = CalendarOption.objects.filter(entry_id=OuterRef('pk')).annotate(voted=Exists(votes)).filter(voted=False)
    return CalendarEntry.objects.filter(
        group_id__in=active.values('group_id'), kind='poll', cancelled=False,
    ).annotate(is_leader=Exists(leaders), has_missing=Exists(missing)).filter(
        Q(is_leader=True) | Q(has_missing=True),
    ).count()


def planned_occurrences(data, slots, count, interval):
    zone = ZoneInfo(data['timezone'])
    result = []
    for index in range(count):
        def shifted(value):
            if index == 0:
                return value
            try:
                local = value.astimezone(zone).replace(tzinfo=None) + timedelta(weeks=index * interval)
            except OverflowError:
                raise serializers.ValidationError('The planned dates are outside the supported calendar range.')
            return zoned_datetime(local.isoformat(), zone)

        occurrence = dict(data)
        options = [{key: shifted(value) for key, value in slot.items()} for slot in slots]
        if data['kind'] == 'event':
            occurrence.update(starts_at=shifted(data['starts_at']), ends_at=shifted(data['ends_at']))
            intervals = [occurrence]
        else:
            intervals = options
        if any(slot['ends_at'] <= slot['starts_at'] for slot in intervals):
            raise serializers.ValidationError('The end must be after the start for every meeting.')
        if len({slot['starts_at'] for slot in intervals}) != len(intervals):
            raise serializers.ValidationError('Poll start times must be distinct for every meeting.')
        result.append((occurrence, options))
    return result


class CalendarView(APIView):
    permission_classes = [AcceptedTerms]

    def get(self, request):
        enabled = not NotificationPreferences.objects.filter(user=request.user, calendar=False).exists()
        poll_attention = attention_poll_count(request.user) if enabled else 0
        if request.query_params.get('summary') == '1':
            active = Membership.objects.filter(user=request.user, ended_at__isnull=True).values('group_id')
            unread = CalendarNotice.objects.filter(
                recipient=request.user, read_at__isnull=True, entry__group_id__in=active,
            ).count() if enabled else 0
            return no_store(Response({'unread': unread, 'poll_attention': poll_attention}))
        entries = [entry_data(entry, request.user) for entry in entries_for(request.user)]
        return no_store(Response({'entries': entries, 'unread': sum(entry['unread'] for entry in entries) if enabled else 0,
                                  'poll_attention': poll_attention}))


class GroupCalendarView(APIView):
    permission_classes = [AcceptedTerms]

    @transaction.atomic
    def post(self, request, group_id):
        group = get_object_or_404(StudyGroup.objects.select_for_update(), pk=group_id)
        active_membership(group, request.user)
        serializer = EntrySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = dict(serializer.validated_data)
        slots = data.pop('options', [])
        recurrence = data.pop('recurrence', {'count': 1, 'interval_weeks': 1})
        request_key = data.pop('request_key', None)
        planned = planned_occurrences(data, slots, recurrence['count'], recurrence['interval_weeks'])
        existing = list(CalendarEntry.objects.filter(
            group=group, creator=request.user, request_key=request_key,
        ).prefetch_related('options').order_by('series_index')) if request_key else []
        if existing:
            same = len(existing) == len(planned) and all(
                all(getattr(entry, key) == value for key, value in occurrence.items()) and
                [{'starts_at': option.starts_at, 'ends_at': option.ends_at} for option in sorted(entry.options.all(), key=lambda option: option.id)] == options
                for entry, (occurrence, options) in zip(existing, planned)
            )
            if not same:
                return no_store(Response({'detail': 'This planning request was already saved with different details.'}, status=409))
            ids = [entry.pk for entry in existing]
        else:
            ids = []
            for index, (occurrence, options) in enumerate(planned):
                entry = CalendarEntry.objects.create(
                    group=group, creator=request.user, request_key=request_key, series_index=index, **occurrence,
                )
                CalendarOption.objects.bulk_create([CalendarOption(entry=entry, **slot) for slot in options])
                notify(entry, request.user)
                ids.append(entry.pk)
            if data['step_id'] is not None:
                propose_group_step(group, request.user, data['step_id'])
        response = entry_data(entries_for(request.user).get(pk=ids[0]), request.user)
        response['created_ids'] = ids
        return no_store(Response(response, status=200 if existing else 201))


class CalendarEntryView(APIView):
    permission_classes = [AcceptedTerms]

    def locked_entry(self, request, group_id, entry_id):
        group = get_object_or_404(StudyGroup.objects.select_for_update(), pk=group_id)
        active_membership(group, request.user)
        return get_object_or_404(CalendarEntry.objects.select_for_update(), group=group, pk=entry_id)

    @transaction.atomic
    def put(self, request, group_id, entry_id):
        entry = self.locked_entry(request, group_id, entry_id)
        if entry.cancelled or entry.kind == 'poll':
            raise serializers.ValidationError('Only an active event can be edited. Cancel a poll to replace it.')
        serializer = EntrySerializer(entry, data=request.data)
        serializer.is_valid(raise_exception=True)
        if serializer.validated_data['kind'] != 'event':
            raise serializers.ValidationError('An event cannot become a poll.')
        original_times = (entry.starts_at, entry.ends_at)
        original_step = entry.step_id
        for key, value in serializer.validated_data.items():
            setattr(entry, key, value)
        # A changed time requires participants to confirm their availability again.
        if original_times != (entry.starts_at, entry.ends_at):
            entry.attendance.all().delete()
        entry.save()
        if entry.step_id is not None and entry.step_id != original_step:
            propose_group_step(entry.group, request.user, entry.step_id)
        notify(entry, request.user)
        return no_store(Response(entry_data(entries_for(request.user).get(pk=entry.pk), request.user)))

    @transaction.atomic
    def post(self, request, group_id, entry_id):
        entry = self.locked_entry(request, group_id, entry_id)
        serializer = ActionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        if data['action'] == 'read':
            if 'through' not in data:
                raise serializers.ValidationError('A notification watermark is required.')
            entry.notices.filter(recipient=request.user, id__lte=data['through'], read_at__isnull=True).update(read_at=timezone.now())
        elif data['action'] == 'cancel':
            if not entry.cancelled:
                entry.cancelled = True
                entry.save()
                notify(entry, request.user)
        else:
            if entry.cancelled or 'option_id' not in data:
                raise serializers.ValidationError('Select an option from an active poll.')
            option = get_object_or_404(CalendarOption, entry=entry, pk=data['option_id'])
            if entry.kind == 'event':
                if entry.confirmed_option_id != option.pk:
                    return no_store(Response({'detail': 'This poll has already been confirmed with another option.'}, status=409))
            else:
                entry.kind = 'event'
                entry.starts_at, entry.ends_at = option.starts_at, option.ends_at
                entry.confirmed_option = option
                entry.save()
                notify(entry, request.user)
        return no_store(Response(entry_data(entries_for(request.user).get(pk=entry.pk), request.user)))


class CalendarAnswerView(CalendarEntryView):
    http_method_names = ['post', 'options']

    @transaction.atomic
    def post(self, request, group_id, entry_id):
        entry = self.locked_entry(request, group_id, entry_id)
        batch = 'answers' in request.data
        serializer = PollAnswerSerializer(data=request.data) if batch else AnswerSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        if entry.cancelled:
            raise serializers.ValidationError('This item has been cancelled.')
        if batch:
            if entry.kind != 'poll':
                raise serializers.ValidationError('This poll is already closed.')
            options = set(entry.options.values_list('id', flat=True))
            if {answer['option_id'] for answer in data['answers']} != options:
                raise serializers.ValidationError('Answer all dates from this poll.')
            for answer in data['answers']:
                CalendarVote.objects.update_or_create(
                    option_id=answer['option_id'], user=request.user,
                    defaults={'answer': answer['answer'], **({'comment': answer['comment']} if 'comment' in answer else {})},
                )
        elif entry.kind == 'poll':
            option = get_object_or_404(CalendarOption, entry=entry, pk=data.get('option_id'))
            CalendarVote.objects.update_or_create(option=option, user=request.user,
                defaults={'answer': data['answer'], **({'comment': data['comment']} if 'comment' in data else {})})
        else:
            if 'option_id' in data or 'comment' in data:
                raise serializers.ValidationError('This poll is already an event.')
            CalendarAttendance.objects.update_or_create(entry=entry, user=request.user, defaults={'answer': data['answer']})
        if 'through' in data:
            entry.notices.filter(recipient=request.user, id__lte=data['through'], read_at__isnull=True).update(read_at=timezone.now())
        return no_store(Response(entry_data(entries_for(request.user).get(pk=entry.pk), request.user)))
