from datetime import timedelta
from uuid import uuid4

from django.contrib.auth import get_user_model
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from core.models import ActiveCatalog, GroupTreatment, MediaMessage, MediaReaction, Membership, StepVersion, StudyGroup
from core.tests import catalog


class MediaInteractionTests(TestCase):
    def setUp(self):
        users = get_user_model()
        self.leader = users.objects.create_user(username='leader')
        self.member = users.objects.create_user(username='member')
        self.outsider = users.objects.create_user(username='outsider')
        self.group = StudyGroup.objects.create(name='Example', language='en')
        Membership.objects.create(group=self.group, user=self.leader, leader=True)
        self.member_period = Membership.objects.create(group=self.group, user=self.member)
        self.id1, self.id2 = str(uuid4()), str(uuid4())
        self.document = catalog()
        self.document['steps'][0]['references'] = [{
            'kind': 'primary',
            'display': {language: {'text': 'Matthew 1:1', 'fallback': False} for language in ('en', 'nl')},
        }]
        self.document['steps'][0]['media'] = [
            {'id': self.id1, 'title': 'First', 'type': 'song', 'language': 'en', 'url': 'https://example.org/1'},
            {'id': self.id2, 'title': 'Second', 'type': 'song', 'language': 'nl', 'url': 'https://example.org/2'},
        ]
        self.catalog = ActiveCatalog.objects.create(pk=1, revision='first', document=self.document)
        self.treatment = self.make_treatment()
        self.client = APIClient()
        self.client.force_authenticate(self.member)

    def make_treatment(self, content=None):
        version = StepVersion.objects.create(
            step_id=1, catalog_revision='first', content=content or self.document['steps'][0],
        )
        return GroupTreatment.objects.create(group=self.group, version=version)

    def path(self, treatment=None):
        return f'/api/v1/groups/{self.group.id}/treatments/{(treatment or self.treatment).id}/'

    def test_progress_is_private_per_treatment_and_bulk_updates_validate_all_keys(self):
        path = self.path() + 'progress/'
        response = self.client.get(path)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response['Cache-Control'], 'private, no-store')
        self.assertEqual(response.data['completed'], [])
        self.assertEqual(response.data['media'], [{'index': 0, 'id': self.id1}, {'index': 1, 'id': self.id2}])
        response = self.client.put(path, {'keys': ['bible', self.id1, self.id2], 'completed': True}, format='json')
        self.assertEqual(set(response.data['completed']), {'bible', self.id1, self.id2})
        self.assertEqual(self.client.put(path, {'keys': [self.id1, str(uuid4())], 'completed': False},
                                         format='json').status_code, 400)
        self.assertIn(self.id1, self.client.get(path).data['completed'])
        self.assertEqual(self.client.get(self.path(self.make_treatment()) + 'progress/').data['completed'], [])
        self.client.force_authenticate(self.leader)
        self.assertEqual(self.client.get(path).data['completed'], [])
        self.client.force_authenticate(self.outsider)
        self.assertEqual(self.client.get(path).status_code, 403)

    def test_progress_statuses_allow_switching_and_bulk_reset(self):
        path = self.path() + 'progress/'
        response = self.client.put(path, {'keys': [self.id1, self.id2], 'status': 'skipped'}, format='json')
        self.assertEqual(response.data['statuses'], {self.id1: 'skipped', self.id2: 'skipped'})
        response = self.client.put(path, {'keys': [self.id1], 'status': 'viewed'}, format='json')
        self.assertEqual(response.data['statuses'], {self.id1: 'viewed', self.id2: 'skipped'})
        response = self.client.put(path, {'keys': [self.id1, self.id2], 'status': 'pending'}, format='json')
        self.assertEqual(response.data['completed'], [])
        self.assertEqual(self.client.put(path, {'keys': [self.id1], 'status': 'unknown'}, format='json').status_code, 400)
        self.assertEqual(self.client.put(path, {'keys': [self.id1], 'status': 'viewed', 'completed': True},
                                         format='json').status_code, 400)

    def test_only_author_can_edit_media_and_group_questions(self):
        for suffix in ('media/0/discussion/', 'questions/'):
            path = self.path() + suffix
            created = self.client.post(path, {'kind': 'question', 'text': 'Original?'}, format='json')
            message = created.data['messages'][0]
            self.assertTrue(message['own'])
            self.client.force_authenticate(self.leader)
            self.assertEqual(self.client.patch(path, {'id': message['id'], 'text': 'Not mine'}, format='json').status_code, 404)
            self.client.force_authenticate(self.member)
            self.assertEqual(self.client.patch(path, {'id': message['id'], 'text': 'Edited?'}, format='json').data['messages'][0]['text'],
                             'Edited?')
            self.assertEqual(self.client.patch(path, {'id': message['id'], 'text': ' '}, format='json').status_code, 400)
        self.assertEqual(self.client.get(self.path() + 'media/0/discussion/').data['messages'][0]['text'], 'Edited?')
        self.assertEqual(self.client.get(self.path() + 'questions/').data['messages'][0]['text'], 'Edited?')
        self.client.force_authenticate(self.outsider)
        self.assertEqual(self.client.get(self.path() + 'questions/').status_code, 403)
        self.member_period.ended_at = timezone.now()
        self.member_period.save(update_fields=['ended_at'])
        self.client.force_authenticate(self.member)
        self.assertEqual(self.client.patch(self.path() + 'questions/', {'id': message['id'], 'text': 'Late'},
                                           format='json').status_code, 403)

    def test_unread_counts_are_private_and_follow_membership_visibility(self):
        path = self.path() + 'media/0/discussion/'
        self.client.force_authenticate(self.leader)
        before = self.client.post(path, {'kind': 'comment', 'text': 'Hidden'}, format='json').data['messages'][0]['id']
        MediaMessage.objects.filter(pk=before).update(created_at=self.member_period.started_at - timedelta(seconds=1))
        question = self.client.post(path, {'kind': 'question', 'text': 'Question'}, format='json').data['messages'][-1]['id']
        comment = self.client.post(path, {'kind': 'comment', 'text': 'Comment'}, format='json').data['messages'][-1]['id']
        self.client.post(path, {'kind': 'reaction', 'emoji': '🎉'}, format='json')
        self.client.force_authenticate(self.member)
        progress = self.client.get(self.path() + 'progress/').data
        self.assertEqual(progress['summaries'][self.id1], {'reactions': {'🎉': 1}, 'own_reaction': '', 'unread': 2})
        read = self.path() + 'media/0/read/'
        self.assertEqual(self.client.post(read, {'ids': [before]}, format='json').status_code, 403)
        self.assertEqual(self.client.post(read, {'ids': [question]}, format='json').data['unread'], 1)
        self.assertEqual(self.client.post(read, {'ids': [question]}, format='json').data['unread'], 1)
        self.assertEqual(self.client.post(read, {'ids': [comment]}, format='json').data['unread'], 0)
        self.client.force_authenticate(self.leader)
        self.assertEqual(self.client.get(self.path() + 'progress/').data['summaries'][self.id1]['unread'], 0)

    def test_edit_history_does_not_reveal_changes_during_membership_absence(self):
        path = self.path() + 'media/0/discussion/'
        self.client.force_authenticate(self.leader)
        message_id = self.client.post(path, {'kind': 'comment', 'text': 'Original'}, format='json').data['messages'][0]['id']
        self.client.patch(path, {'id': message_id, 'text': 'Visible edit'}, format='json')
        self.member_period.ended_at = timezone.now()
        self.member_period.save(update_fields=['ended_at'])
        self.client.patch(path, {'id': message_id, 'text': 'During absence'}, format='json')
        self.client.force_authenticate(self.member)
        self.assertEqual(self.client.get(path).data['messages'][0]['text'], 'Visible edit')
        Membership.objects.create(group=self.group, user=self.member)
        self.assertEqual(self.client.get(path).data['messages'][0]['text'], 'Visible edit')
        self.client.force_authenticate(self.leader)
        self.client.patch(path, {'id': message_id, 'text': 'After rejoining'}, format='json')
        self.client.force_authenticate(self.member)
        self.assertEqual(self.client.get(path).data['messages'][0]['text'], 'After rejoining')

    def test_discussion_repeats_safely_and_respects_membership_periods(self):
        path = self.path() + 'media/0/discussion/'
        self.client.force_authenticate(self.leader)
        first = self.client.post(path, {'kind': 'question', 'text': 'Before joining'}, format='json')
        first_id = first.data['messages'][0]['id']
        earlier = self.member_period.started_at - timedelta(seconds=2)
        MediaMessage.objects.filter(pk=first_id).update(created_at=earlier)
        self.client.post(path, {'kind': 'reaction', 'emoji': '👍'}, format='json')
        MediaReaction.objects.filter(user=self.leader).update(created_at=earlier)
        self.client.force_authenticate(self.member)
        self.assertEqual(self.client.get(path).data['messages'], [])
        self.assertEqual(self.client.get(path).data['reactions'], [])
        self.assertEqual(self.client.post(path, {'kind': 'comment', 'text': 'No access', 'reply_to': first_id},
                                          format='json').status_code, 404)
        response = self.client.post(path, {'kind': 'comment', 'text': 'Visible'}, format='json')
        visible_id = response.data['messages'][0]['id']
        self.client.post(path, {'kind': 'reaction', 'emoji': '👍'}, format='json')
        self.client.force_authenticate(self.leader)
        self.client.post(path, {'kind': 'reaction', 'emoji': '❤️'}, format='json')
        self.client.force_authenticate(self.member)
        repeated_path = self.path(self.make_treatment()) + 'media/0/discussion/'
        self.assertEqual(self.client.get(repeated_path).data['messages'][0]['id'], visible_id)
        self.assertEqual(self.client.get(repeated_path).data['own_reaction'], '👍')
        self.member_period.ended_at = timezone.now()
        self.member_period.save(update_fields=['ended_at'])
        self.assertEqual(self.client.post(path, {'kind': 'comment', 'text': 'Denied'}, format='json').status_code, 403)
        self.client.force_authenticate(self.leader)
        self.client.post(path, {'kind': 'comment', 'text': 'During absence'}, format='json')
        self.client.post(path, {'kind': 'reaction', 'emoji': '🙏'}, format='json')
        Membership.objects.create(group=self.group, user=self.member)
        self.client.force_authenticate(self.member)
        self.assertEqual([item['text'] for item in self.client.get(path).data['messages']], ['Visible'])
        self.assertEqual({item['emoji'] for item in self.client.get(path).data['reactions']}, {'❤️', '👍'})
        self.client.force_authenticate(self.outsider)
        self.assertEqual(self.client.get(path).status_code, 403)

    def test_legacy_matching_is_unique_and_remains_stable_after_catalog_change(self):
        old = dict(self.document['steps'][0])
        old['media'] = [{key: value for key, value in item.items() if key != 'id'} for item in old['media']]
        treatment = self.make_treatment(old)
        path = self.path(treatment) + 'progress/'
        self.assertEqual(self.client.get(path).data['media'][0]['id'], self.id1)
        self.document['steps'][0]['media'][0]['id'] = str(uuid4())
        self.catalog.document = self.document
        self.catalog.save(update_fields=['document'])
        self.assertEqual(self.client.get(path).data['media'][0]['id'], self.id1)
        ambiguous = dict(old)
        ambiguous['media'] = [old['media'][0], old['media'][0]]
        response = self.client.get(self.path(self.make_treatment(ambiguous)) + 'progress/')
        self.assertEqual([item['id'] for item in response.data['media']], [None, None])

    def test_account_deletion_removes_authored_contributions(self):
        path = self.path() + 'media/0/discussion/'
        self.client.post(path, {'kind': 'comment', 'text': 'A message'}, format='json')
        self.client.post(path, {'kind': 'reaction', 'emoji': '🙏'}, format='json')
        self.member.delete()
        self.client.force_authenticate(self.leader)
        self.assertEqual(self.client.get(path).data, {'messages': [], 'reactions': [], 'own_reaction': ''})

    def test_expanded_emoji_can_be_saved_changed_and_removed(self):
        path = self.path() + 'media/0/discussion/'
        response = self.client.post(path, {'kind': 'reaction', 'emoji': '🎉'}, format='json')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['own_reaction'], '🎉')
        self.assertEqual(self.client.post(path, {'kind': 'reaction', 'emoji': 'not-an-emoji'}, format='json').status_code, 400)
        self.assertEqual(self.client.post(path, {'kind': 'reaction', 'emoji': '🕊️'}, format='json').data['own_reaction'], '🕊️')
        self.assertEqual(self.client.post(path, {'kind': 'reaction', 'emoji': ''}, format='json').data['reactions'], [])

    def test_former_member_archive_excludes_later_treatments_and_is_read_only(self):
        discussion = self.path() + 'media/0/discussion/'
        self.client.post(discussion, {'kind': 'comment', 'text': 'Visible'}, format='json')
        before = self.make_treatment()
        GroupTreatment.objects.filter(pk=before.pk).update(
            selected_at=self.member_period.started_at - timedelta(days=2),
            completed_at=self.member_period.started_at - timedelta(days=1),
        )
        self.client.post(self.path(before) + 'media/0/discussion/',
                         {'kind': 'comment', 'text': 'On an earlier treatment'}, format='json')
        self.member_period.ended_at = timezone.now()
        self.member_period.save(update_fields=['ended_at'])
        after = self.make_treatment()
        self.client.force_authenticate(self.outsider)
        self.assertEqual(self.client.get(f'/api/v1/groups/archive/{self.group.id}/treatments/').status_code, 403)
        self.client.force_authenticate(self.member)
        response = self.client.get('/api/v1/groups/archive/')
        self.assertEqual(response.data, [{'id': self.group.id, 'name': self.group.name}])
        self.assertEqual(response['Cache-Control'], 'private, no-store')
        response = self.client.get(f'/api/v1/groups/archive/{self.group.id}/treatments/')
        self.assertEqual([item['id'] for item in response.data], [self.treatment.id, before.id])
        self.assertIsNone(response.data[0]['completed_at'])
        self.assertEqual(self.client.get(self.path(before) + 'progress/').status_code, 200)
        self.assertEqual(self.client.get(self.path(after) + 'progress/').status_code, 403)
        self.assertFalse(self.client.get(self.path() + 'progress/').data['can_write'])
        self.assertEqual(self.client.get(discussion).data['messages'][0]['text'], 'Visible')
        self.assertIn('On an earlier treatment', [
            item['text'] for item in self.client.get(self.path(before) + 'media/0/discussion/').data['messages']
        ])
        self.assertEqual(self.client.post(discussion, {'kind': 'reaction', 'emoji': '👍'}, format='json').status_code, 403)
        Membership.objects.create(group=self.group, user=self.member)
        self.assertEqual(self.client.get('/api/v1/groups/archive/').data, [])
        self.assertEqual(self.client.get(f'/api/v1/groups/archive/{self.group.id}/treatments/').status_code, 403)
