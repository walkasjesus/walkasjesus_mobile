from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from unittest import skipUnless

from django.contrib.auth import get_user_model
from django.db import close_old_connections, connection
from django.test import TestCase, TransactionTestCase
from django.utils import timezone
from rest_framework.test import APIClient

from core.calendar import attention_poll_count
from core.models import ActiveCatalog, CalendarEntry, CalendarNotice, GroupStepNotice, GroupStepProposal, Membership, StudyGroup
from core.tests import accept_terms, catalog


def event_payload(**overrides):
    return {
        'title': 'Example meeting', 'location': 'Example room', 'timezone': 'Europe/Amsterdam',
        'step_id': 3, 'kind': 'event', 'starts_at': '2027-01-15 19:30', 'ends_at': '2027-01-15 21:00',
        **overrides,
    }


def poll_payload():
    data = event_payload(kind='poll')
    del data['starts_at'], data['ends_at']
    data['options'] = [
        {'starts_at': '2027-01-15 19:30', 'ends_at': '2027-01-15 21:00'},
        {'starts_at': '2027-01-16 19:30', 'ends_at': '2027-01-16 21:00'},
    ]
    return data


class CalendarTests(TestCase):
    def setUp(self):
        users = get_user_model()
        self.leader = users.objects.create_user(username='calendar-leader', first_name='Example Leader')
        self.member = users.objects.create_user(username='calendar-member', first_name='Example Member')
        self.outsider = users.objects.create_user(username='calendar-outsider')
        accept_terms(self.leader, self.member, self.outsider)
        self.group = StudyGroup.objects.create(name='Example group', language='en')
        Membership.objects.create(group=self.group, user=self.leader, leader=True)
        self.membership = Membership.objects.create(group=self.group, user=self.member)
        ActiveCatalog.objects.create(pk=1, revision='test', document=catalog())
        self.client = APIClient()
        self.client.force_authenticate(self.member)
        self.base = f'/api/v1/groups/{self.group.id}/calendar/'

    def create(self, payload=None):
        response = self.client.post(self.base, payload or event_payload(), format='json')
        self.assertEqual(response.status_code, 201, response.data)
        return response.json()

    def test_member_creates_event_with_zoned_time_and_step_snapshot(self):
        entry = self.create()
        self.assertEqual(entry['starts_at'], '2027-01-15T18:30:00Z')
        self.assertEqual(entry['step']['nl'], {'title': 'Stap 3', 'url': 'https://example.org/nl/3'})
        ActiveCatalog.objects.all().delete()
        response = self.client.get('/api/v1/calendar/')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response['Cache-Control'], 'private, no-store')
        self.assertEqual(response.json()['entries'][0]['step'], entry['step'])
        edited = self.client.put(self.base + f'{entry["id"]}/', event_payload(title='Changed title'), format='json')
        self.assertEqual(edited.status_code, 200)
        self.assertEqual(edited.json()['step'], entry['step'])

    def test_access_denied_for_anonymous_outsider_and_former_member(self):
        entry = self.create(poll_payload())
        url = self.base + f'{entry["id"]}/'
        for user in (None, self.outsider, self.member):
            if user == self.member:
                self.membership.ended_at = timezone.now()
                self.membership.save()
            self.client.force_authenticate(user)
            self.assertIn(self.client.post(self.base, event_payload(), format='json').status_code, (401, 403, 404))
            for suffix, data in (
                ('', {'action': 'confirm', 'option_id': entry['options'][0]['id']}),
                ('', {'action': 'read', 'through': 999}),
                ('answer/', {'answer': 'yes', 'option_id': entry['options'][0]['id']}),
            ):
                self.assertIn(self.client.post(url + suffix, data, format='json').status_code, (401, 403, 404))
            self.assertIn(self.client.put(url, event_payload(), format='json').status_code, (401, 403, 404))
            response = self.client.get('/api/v1/calendar/')
            if user is None:
                self.assertIn(response.status_code, (401, 403))
            else:
                self.assertEqual(response.json(), {'entries': [], 'unread': 0, 'poll_attention': 0})

    def test_dst_gaps_automatic_ambiguity_and_explicit_offsets(self):
        for start, end in (
            ('2027-03-28 02:30', '2027-03-28 04:00'),
            ('not a date', '2027-01-15 21:00'),
            ('2027-01-15 22:00', '2027-01-15 21:00'),
        ):
            response = self.client.post(self.base, event_payload(starts_at=start, ends_at=end), format='json')
            self.assertEqual(response.status_code, 400, response.data)
        entry = self.create(event_payload(starts_at='2027-10-31T02:30+02:00', ends_at='2027-10-31T03:30+01:00'))
        self.assertEqual(entry['starts_at'], '2027-10-31T00:30:00Z')
        self.assertEqual(entry['ends_at'], '2027-10-31T02:30:00Z')
        self.assertEqual(CalendarEntry.objects.count(), 1)
        automatic = self.create(event_payload(starts_at='2027-10-31 02:30', ends_at='2027-10-31 03:30'))
        self.assertEqual(automatic['starts_at'], '2027-10-31T00:30:00Z')

    def test_invalid_zone_step_and_poll_options_are_rejected(self):
        for payload in (
            event_payload(timezone='Not/AZone'), event_payload(step_id=78), event_payload(step_id=0),
            {**poll_payload(), 'options': []},
            {**poll_payload(), 'options': [poll_payload()['options'][0]] * 2},
            {**poll_payload(), 'starts_at': '2027-01-01 12:00'},
        ):
            self.assertEqual(self.client.post(self.base, payload, format='json').status_code, 400)
        ActiveCatalog.objects.all().delete()
        self.assertEqual(self.client.post(self.base, event_payload(), format='json').status_code, 400)
        self.assertEqual(CalendarEntry.objects.count(), 0)

    def test_optional_step_and_proposal_are_independent_of_calendar_edits(self):
        entry = self.create()
        self.assertTrue(GroupStepProposal.objects.filter(group=self.group, user=self.member, step_id=3).exists())
        self.assertEqual(GroupStepNotice.objects.filter(kind='proposed', recipient=self.leader).count(), 1)
        url = self.base + f'{entry["id"]}/'
        self.client.put(url, event_payload(title='Changed title'), format='json')
        self.assertEqual(GroupStepNotice.objects.filter(kind='proposed').count(), 1)
        self.client.put(url, event_payload(step_id=4), format='json')
        self.assertTrue(GroupStepProposal.objects.filter(step_id=4, user=self.member).exists())
        ActiveCatalog.objects.all().delete()
        no_step = self.create(event_payload(step_id=None))
        self.assertIsNone(no_step['step_id'])
        self.assertEqual(no_step['step'], {})
        removed = self.client.put(url, event_payload(step_id=None), format='json')
        self.assertEqual(removed.status_code, 200)
        self.assertIsNone(removed.json()['step_id'])
        self.assertEqual(GroupStepProposal.objects.count(), 2)

    def test_series_preserves_local_weekday_and_time_and_retries_once(self):
        payload = event_payload(
            starts_at='2027-03-17 19:30', ends_at='2027-03-17 21:30',
            recurrence={'count': 10, 'interval_weeks': 2}, request_key='example-series-1',
        )
        response = self.client.post(self.base, payload, format='json')
        self.assertEqual(response.status_code, 201, response.data)
        ids = response.json()['created_ids']
        self.assertEqual(len(ids), 10)
        entries = list(CalendarEntry.objects.order_by('series_index'))
        self.assertEqual(entries[0].starts_at.isoformat(), '2027-03-17T18:30:00+00:00')
        self.assertEqual(entries[1].starts_at.isoformat(), '2027-03-31T17:30:00+00:00')
        self.assertEqual(GroupStepProposal.objects.count(), 1)
        self.assertEqual(CalendarNotice.objects.count(), 10)
        retry = self.client.post(self.base, payload, format='json')
        self.assertEqual(retry.status_code, 200)
        self.assertEqual(retry.json()['created_ids'], ids)
        self.assertEqual(CalendarEntry.objects.count(), 10)
        self.assertEqual(CalendarNotice.objects.count(), 10)
        changed = self.client.post(self.base, {**payload, 'title': 'Different'}, format='json')
        self.assertEqual(changed.status_code, 409)

    def test_recurring_single_option_polls_are_individually_confirmed(self):
        payload = poll_payload()
        payload.update(options=payload['options'][:1], recurrence={'count': 3, 'interval_weeks': 3}, request_key='example-polls')
        response = self.client.post(self.base, payload, format='json')
        self.assertEqual(response.status_code, 201, response.data)
        ids = response.json()['created_ids']
        first = CalendarEntry.objects.get(pk=ids[0])
        confirm = self.client.post(self.base + f'{first.id}/',
            {'action': 'confirm', 'option_id': first.options.get().id}, format='json')
        self.assertEqual(confirm.status_code, 200)
        self.assertEqual(CalendarEntry.objects.filter(kind='event').count(), 1)
        self.assertEqual(CalendarEntry.objects.filter(kind='poll').count(), 2)
        self.client.post(self.base + f'{ids[1]}/', {'action': 'cancel'}, format='json')
        self.assertFalse(CalendarEntry.objects.get(pk=ids[2]).cancelled)

    def test_invalid_series_is_atomic_and_requires_retry_key(self):
        for extra in (
            {'recurrence': {'count': 53, 'interval_weeks': 1}, 'request_key': 'too-many'},
            {'recurrence': {'count': 2, 'interval_weeks': 0}, 'request_key': 'invalid-interval'},
            {'recurrence': {'count': 2, 'interval_weeks': 1}},
            {'recurrence': {'count': 2, 'interval_weeks': 1}, 'request_key': 'dst-gap',
             'starts_at': '2027-03-21 02:30', 'ends_at': '2027-03-21 04:00'},
            {'recurrence': {'count': 2, 'interval_weeks': 52}, 'request_key': 'date-overflow',
             'starts_at': '9999-12-24 19:30', 'ends_at': '9999-12-24 21:30'},
        ):
            response = self.client.post(self.base, event_payload(**extra), format='json')
            self.assertEqual(response.status_code, 400, response.data)
        payload = poll_payload()
        payload.update(
            options=[
                {'starts_at': '2027-10-31T02:30+02:00', 'ends_at': '2027-10-31T03:30+01:00'},
                {'starts_at': '2027-10-31T02:30+01:00', 'ends_at': '2027-10-31T03:30+01:00'},
            ],
            recurrence={'count': 2, 'interval_weeks': 1}, request_key='overlapping-options',
        )
        self.assertEqual(self.client.post(self.base, payload, format='json').status_code, 400)
        self.assertEqual(CalendarEntry.objects.count(), 0)
        self.assertEqual(CalendarNotice.objects.count(), 0)
        self.assertEqual(GroupStepProposal.objects.count(), 0)

    def test_votes_are_personal_replaceable_and_cannot_cross_polls(self):
        first = self.create(poll_payload())
        second = self.create(poll_payload())
        url = self.base + f'{first["id"]}/answer/'
        for answer in ('yes', 'maybe'):
            response = self.client.post(url, {'answer': answer, 'option_id': first['options'][0]['id']}, format='json')
            self.assertEqual(response.status_code, 200)
        votes = response.json()['options'][0]['votes']
        self.assertEqual(votes, [{'user_id': self.member.id, 'name': 'Example Member', 'answer': 'maybe'}])
        self.assertEqual(self.client.post(url, {'answer': 'yes', 'option_id': second['options'][0]['id']}, format='json').status_code, 404)
        self.assertEqual(self.client.post(url, {'answer': 'yes'}, format='json').status_code, 404)
        self.membership.ended_at = timezone.now()
        self.membership.save()
        self.client.force_authenticate(self.leader)
        self.assertEqual(self.client.get('/api/v1/calendar/').json()['entries'][0]['options'][0]['votes'], [])

    def test_poll_overview_includes_only_active_members_and_current_viewer(self):
        entry = self.create(poll_payload())
        self.assertEqual(entry['viewer_id'], self.member.pk)
        self.assertEqual({member['id'] for member in entry['members']}, {self.member.pk, self.leader.pk})
        self.membership.ended_at = timezone.now()
        self.membership.save()
        self.client.force_authenticate(self.leader)
        visible = self.client.get('/api/v1/calendar/').json()['entries'][0]
        self.assertEqual(visible['viewer_id'], self.leader.pk)
        self.assertEqual(visible['members'], [{'id': self.leader.pk, 'name': self.leader.first_name}])

    def test_vote_comments_are_personal_visible_only_to_current_members_and_preserved_when_voting(self):
        entry = self.create(poll_payload())
        url = self.base + f'{entry["id"]}/answer/'
        option = entry['options'][0]['id']
        self.assertEqual(self.client.post(url, {'option_id': option, 'answer': 'yes', 'comment': 'Fictional comment'}, format='json').status_code, 200)
        self.assertEqual(self.client.post(url, {'option_id': option, 'answer': 'no'}, format='json').status_code, 200)
        self.client.force_authenticate(self.leader)
        vote = self.client.get('/api/v1/calendar/').json()['entries'][0]['options'][0]['votes'][0]
        self.assertEqual((vote['answer'], vote['comment']), ('no', 'Fictional comment'))
        self.client.force_authenticate(self.outsider)
        self.assertEqual(self.client.get('/api/v1/calendar/').json()['entries'], [])
        self.assertIn(self.client.post(url, {'option_id': option, 'answer': 'yes', 'comment': 'Not allowed'}, format='json').status_code, (403, 404))
        self.client.force_authenticate(self.member)
        self.assertEqual(self.client.post(url, {'option_id': option, 'answer': 'yes', 'comment': 'x' * 251}, format='json').status_code, 400)
        batch = [{'option_id': item['id'], 'answer': 'maybe'} for item in entry['options']]
        self.assertEqual(self.client.post(url, {'answers': batch}, format='json').status_code, 200)
        self.assertEqual(self.client.get('/api/v1/calendar/').json()['entries'][0]['options'][0]['votes'][0]['comment'], 'Fictional comment')
        self.assertEqual(self.client.post(url, {'option_id': option, 'answer': 'no', 'comment': ''}, format='json').status_code, 200)
        self.assertNotIn('comment', self.client.get('/api/v1/calendar/').json()['entries'][0]['options'][0]['votes'][0])
        self.client.post(url, {'option_id': option, 'answer': 'no', 'comment': 'Hidden after leaving'}, format='json')
        self.membership.ended_at = timezone.now()
        self.membership.save()
        self.assertEqual(self.client.get('/api/v1/calendar/').json()['entries'], [])
        self.assertIn(self.client.post(url, {'option_id': option, 'answer': 'yes'}, format='json').status_code, (403, 404))
        self.client.force_authenticate(self.leader)
        self.assertEqual(self.client.get('/api/v1/calendar/').json()['entries'][0]['options'][0]['votes'], [])

    def test_poll_attention_differs_for_members_and_leaders_and_respects_preferences(self):
        entry = self.create(poll_payload())
        url = self.base + f'{entry["id"]}/answer/'
        with self.assertNumQueries(1):
            self.assertEqual(attention_poll_count(self.member), 1)
        self.assertEqual(self.client.get('/api/v1/calendar/?summary=1').json()['poll_attention'], 1)
        for option in entry['options']:
            self.client.post(url, {'option_id': option['id'], 'answer': 'yes'}, format='json')
        self.assertEqual(self.client.get('/api/v1/calendar/?summary=1').json()['poll_attention'], 0)
        self.client.force_authenticate(self.leader)
        self.assertEqual(self.client.get('/api/v1/calendar/?summary=1').json()['poll_attention'], 1)
        self.client.patch('/api/v1/accounts/notification-preferences/', {'calendar': False}, format='json')
        self.assertEqual(self.client.get('/api/v1/calendar/').json()['poll_attention'], 0)
        self.client.patch('/api/v1/accounts/notification-preferences/', {'calendar': True}, format='json')
        self.client.post(self.base + f'{entry["id"]}/', {'action': 'confirm', 'option_id': entry['options'][0]['id']}, format='json')
        self.assertEqual(self.client.get('/api/v1/calendar/?summary=1').json()['poll_attention'], 0)
        cancelled = self.create(poll_payload())
        self.client.post(self.base + f'{cancelled["id"]}/', {'action': 'cancel'}, format='json')
        self.assertEqual(self.client.get('/api/v1/calendar/?summary=1').json()['poll_attention'], 0)

    def test_all_poll_answers_save_together_and_invalid_batches_change_nothing(self):
        first = self.create(poll_payload())
        second = self.create(poll_payload())
        url = self.base + f'{first["id"]}/answer/'
        answers = [
            {'option_id': first['options'][0]['id'], 'answer': 'yes'},
            {'option_id': first['options'][1]['id'], 'answer': 'no'},
        ]
        response = self.client.post(url, {'answers': answers}, format='json')
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual([option['votes'][0]['answer'] for option in response.json()['options']], ['yes', 'no'])
        for invalid in (
            answers[:1], [answers[0], answers[0]],
            [answers[0], {'option_id': second['options'][1]['id'], 'answer': 'maybe'}],
            [answers[0], {**answers[1], 'answer': 'invalid'}],
        ):
            self.assertEqual(self.client.post(url, {'answers': invalid}, format='json').status_code, 400)
            current = self.client.get('/api/v1/calendar/').json()['entries'][0]
            self.assertEqual([option['votes'][0]['answer'] for option in current['options']], ['yes', 'no'])
        self.client.force_authenticate(self.leader)
        response = self.client.post(url, {'answers': [{**answer, 'answer': 'maybe'} for answer in answers]}, format='json')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.json()['options'][0]['votes']), 2)
        self.client.post(self.base + f'{first["id"]}/', {'action': 'confirm', 'option_id': answers[0]['option_id']}, format='json')
        self.assertEqual(self.client.post(url, {'answers': answers}, format='json').status_code, 400)

    def test_confirm_retries_return_one_event_and_other_option_conflicts(self):
        entry = self.create(poll_payload())
        url = self.base + f'{entry["id"]}/'
        # A different ordinary member, not only the creator or a leader, may confirm.
        extra = get_user_model().objects.create_user(username='calendar-extra')
        accept_terms(extra)
        Membership.objects.create(group=self.group, user=extra)
        self.client.force_authenticate(extra)
        body = {'action': 'confirm', 'option_id': entry['options'][0]['id']}
        first = self.client.post(url, body, format='json')
        second = self.client.post(url, body, format='json')
        self.assertEqual((first.status_code, second.status_code), (200, 200))
        self.assertEqual(first.json(), second.json())
        self.assertEqual(first.json()['kind'], 'event')
        self.assertEqual(first.json()['attendance'], [])
        self.assertEqual(CalendarEntry.objects.filter(kind='event').count(), 1)
        self.assertEqual(self.client.post(url, {**body, 'option_id': entry['options'][1]['id']}, format='json').status_code, 409)
        self.assertEqual(self.client.post(url + 'answer/', {'answer': 'yes', 'option_id': entry['options'][0]['id']}, format='json').status_code, 400)

    def test_attendance_edit_and_cancellation_by_non_creator(self):
        self.client.force_authenticate(self.leader)
        entry = self.create()
        url = self.base + f'{entry["id"]}/'
        self.client.force_authenticate(self.member)
        self.assertEqual(self.client.post(url + 'answer/', {'answer': 'yes'}, format='json').status_code, 200)
        response = self.client.put(url, event_payload(title='New title'), format='json')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.json()['attendance']), 1)
        response = self.client.put(url, event_payload(starts_at='2027-01-15 20:00'), format='json')
        self.assertEqual(response.json()['attendance'], [])
        self.assertEqual(self.client.post(url, {'action': 'cancel'}, format='json').status_code, 200)
        self.assertEqual(self.client.post(url + 'answer/', {'answer': 'no'}, format='json').status_code, 400)
        self.assertEqual(self.client.put(url, event_payload(), format='json').status_code, 400)

    def test_answer_marks_only_the_respondents_visible_notifications_read(self):
        entry = self.create(poll_payload())
        self.client.force_authenticate(self.leader)
        option = entry['options'][0]['id']
        other = CalendarNotice.objects.create(entry_id=entry['id'], recipient=self.member)
        url = self.base + f'{entry["id"]}/answer/'
        for answer in ('yes', 'maybe', 'no'):
            seen = CalendarNotice.objects.create(entry_id=entry['id'], recipient=self.leader)
            later = CalendarNotice.objects.create(entry_id=entry['id'], recipient=self.leader)
            result = self.client.post(url, {'answer': answer, 'option_id': option, 'through': seen.pk}, format='json')
            self.assertEqual(result.status_code, 200)
            self.assertEqual(result.data['unread'], 1)
            self.assertEqual(result.data['through'], later.pk)
            result = self.client.post(url, {'answer': answer, 'option_id': option, 'through': later.pk}, format='json')
            self.assertEqual(result.data['unread'], 0)
        other.refresh_from_db()
        self.assertIsNone(other.read_at)
        pending = CalendarNotice.objects.create(entry_id=entry['id'], recipient=self.leader)
        self.assertEqual(self.client.post(url, {'answer': 'yes', 'option_id': 999999, 'through': pending.pk}, format='json').status_code, 404)
        pending.refresh_from_db()
        self.assertIsNone(pending.read_at)

    def test_notice_preference_watermark_and_membership_are_enforced(self):
        entry = self.create()
        self.assertEqual(self.client.get('/api/v1/calendar/').json()['unread'], 0)
        self.client.force_authenticate(self.leader)
        initial = self.client.get('/api/v1/calendar/').json()
        self.assertEqual(initial['unread'], 1)
        self.assertEqual(self.client.get('/api/v1/calendar/?summary=1').json(), {'unread': 1, 'poll_attention': 0})
        watermark = initial['entries'][0]['through']
        self.client.force_authenticate(self.member)
        self.client.put(self.base + f'{entry["id"]}/', event_payload(title='Updated'), format='json')
        self.client.force_authenticate(self.leader)
        self.client.post(self.base + f'{entry["id"]}/', {'action': 'read', 'through': watermark}, format='json')
        self.assertEqual(self.client.get('/api/v1/calendar/').json()['unread'], 1)
        response = self.client.patch('/api/v1/accounts/notification-preferences/', {'calendar': False}, format='json')
        self.assertEqual(response.status_code, 200)
        self.assertFalse(response.json()['calendar'])
        self.assertEqual(self.client.get('/api/v1/calendar/').json()['unread'], 0)
        self.assertEqual(self.client.get('/api/v1/calendar/?summary=1').json(), {'unread': 0, 'poll_attention': 0})
        self.assertTrue(CalendarNotice.objects.filter(recipient=self.leader, read_at__isnull=True).exists())
        Membership.objects.filter(user=self.leader).update(ended_at=timezone.now())
        self.assertEqual(self.client.get('/api/v1/calendar/').json(), {'entries': [], 'unread': 0, 'poll_attention': 0})


@skipUnless(connection.vendor == 'mysql', 'Requires MariaDB/MySQL row locking.')
class CalendarConcurrencyTests(TransactionTestCase):
    def test_concurrent_confirmation_cannot_create_two_events(self):
        user = get_user_model().objects.create_user(username='calendar-concurrent')
        accept_terms(user)
        group = StudyGroup.objects.create(name='Example', language='en')
        Membership.objects.create(group=group, user=user)
        ActiveCatalog.objects.create(pk=1, revision='test', document=catalog())
        client = APIClient()
        client.force_authenticate(user)
        base = f'/api/v1/groups/{group.id}/calendar/'
        entry = client.post(base, poll_payload(), format='json').json()
        barrier = Barrier(2)

        def confirm(option):
            close_old_connections()
            try:
                client = APIClient()
                client.force_authenticate(get_user_model().objects.get(pk=user.pk))
                barrier.wait(timeout=10)
                return client.post(base + f'{entry["id"]}/', {'action': 'confirm', 'option_id': option['id']}, format='json').status_code
            finally:
                close_old_connections()

        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(confirm, entry['options']))
        self.assertEqual(sorted(results), [200, 409])
        self.assertEqual(CalendarEntry.objects.count(), 1)
        self.assertEqual(CalendarEntry.objects.filter(kind='event').count(), 1)
