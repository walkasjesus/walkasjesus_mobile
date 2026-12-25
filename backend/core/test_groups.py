import io
import json
from datetime import timedelta
from unittest.mock import patch
from urllib.error import URLError

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from core.models import AccountContact, ActiveCatalog, GroupStepProposal, Membership, PersonalPreparation, PlaceSearchGate, StudyGroup
from core.tests import accept_terms, catalog, initialize_test_privacy


class GroupWorkflowTests(TestCase):
    def setUp(self):
        initialize_test_privacy(self)
        user_model = get_user_model()
        self.leader = user_model.objects.create_user(username='leader', email='leader@example.com')
        self.member = user_model.objects.create_user(username='member', email='member@example.com')
        self.outsider = user_model.objects.create_user(username='outsider', email='outsider@example.com')
        accept_terms(self.leader, self.member, self.outsider)
        self.client = APIClient()
        self.client.force_authenticate(self.leader)
        response = self.client.post('/api/v1/groups/', {
            'name': 'Example', 'language': 'nl', 'discoverable': True, 'open_for_members': True,
        }, format='json')
        self.assertEqual(response.status_code, 201)
        self.group_id = response.data['id']
        self.base = f'/api/v1/groups/{self.group_id}/'

    def join(self):
        self.client.force_authenticate(self.member)
        response = self.client.post(self.base + 'requests/', format='json')
        self.assertEqual(response.status_code, 201)
        self.assertEqual(self.client.get(self.base).status_code, 404)
        self.client.force_authenticate(self.leader)
        response = self.client.post(
            self.base + f'requests/{response.data["id"]}/', {'approved': True}, format='json',
        )
        self.assertEqual(response.status_code, 204)

    def test_application_requires_approval_and_private_data_is_protected(self):
        self.join()
        self.client.force_authenticate(self.member)
        self.assertEqual(self.client.get(self.base).status_code, 200)
        self.assertEqual(self.client.get(self.base + 'requests/').status_code, 403)
        self.client.force_authenticate(self.outsider)
        self.assertEqual(self.client.get(self.base).status_code, 404)
        self.assertEqual(self.client.get(self.base + 'treatments/').status_code, 404)

    def test_contact_details_are_visible_only_to_current_group_members(self):
        self.join()
        AccountContact.objects.create(user=self.leader, phone='+31 6 12345678')
        self.leader.first_name = 'Example Leader'
        self.leader.save(update_fields=['first_name'])
        self.client.force_authenticate(self.member)
        response = self.client.get(self.base)
        leader = next(item for item in response.data['members'] if item['id'] == self.leader.pk)
        self.assertEqual(leader['name'], 'Example Leader')
        self.assertEqual(leader['email'], self.leader.email)
        self.assertEqual(leader['phone'], '+31 6 12345678')
        self.assertEqual(response['Cache-Control'], 'private, no-store')
        self.client.delete(self.base + f'members/{self.member.pk}/')
        self.assertEqual(self.client.get(self.base).status_code, 404)
        self.client.force_authenticate(self.outsider)
        self.assertEqual(self.client.get(self.base).status_code, 404)

    def test_pending_applications_are_personal_and_update_after_resolution(self):
        self.client.force_authenticate(self.member)
        application = self.client.post(self.base + 'requests/', format='json').data
        response = self.client.get('/api/v1/groups/')
        self.assertEqual(response.data['requested_group_ids'], [self.group_id])
        self.assertEqual(response['Cache-Control'], 'private, no-store')
        self.client.force_authenticate(self.outsider)
        self.assertEqual(self.client.get('/api/v1/groups/').data['requested_group_ids'], [])
        self.client.force_authenticate(self.leader)
        self.client.post(self.base + f'requests/{application["id"]}/', {'approved': False}, format='json')
        self.client.force_authenticate(self.member)
        self.assertEqual(self.client.get('/api/v1/groups/').data['requested_group_ids'], [])
        self.assertEqual(self.client.get('/api/v1/groups/navigation/').data['welcomes'], [])

    def test_welcome_is_private_persistent_and_only_first_group_is_opened(self):
        self.join()
        self.client.force_authenticate(self.member)
        navigation = self.client.get('/api/v1/groups/navigation/').data
        self.assertEqual(navigation['last_group_id'], self.group_id)
        welcome = navigation['welcomes'][0]
        self.assertTrue(welcome['first_group'])
        self.assertEqual(welcome['group']['name'], 'Example')
        self.assertEqual(self.client.get('/api/v1/groups/navigation/').data['welcomes'], [welcome])
        url = f'/api/v1/groups/welcomes/{welcome["id"]}/read/'
        self.client.force_authenticate(self.outsider)
        self.assertEqual(self.client.post(url).status_code, 404)
        self.client.force_authenticate(self.member)
        self.assertEqual(self.client.post(url).status_code, 204)
        self.assertEqual(self.client.post(url).status_code, 204)
        self.assertEqual(self.client.get('/api/v1/groups/navigation/').data['welcomes'], [])

        self.client.force_authenticate(self.leader)
        second = self.client.post('/api/v1/groups/', {
            'name': 'Second', 'language': 'en', 'discoverable': True,
        }, format='json').data['id']
        self.client.force_authenticate(self.member)
        request = self.client.post(f'/api/v1/groups/{second}/requests/', format='json').data
        self.client.force_authenticate(self.leader)
        self.client.post(f'/api/v1/groups/{second}/requests/{request["id"]}/', {'approved': True}, format='json')
        self.client.force_authenticate(self.member)
        navigation = self.client.get('/api/v1/groups/navigation/').data
        self.assertEqual(navigation['last_group_id'], self.group_id)
        self.assertFalse(navigation['welcomes'][0]['first_group'])
        self.assertEqual(navigation['welcomes'][0]['group']['id'], second)
        self.client.delete(f'/api/v1/groups/{second}/members/{self.member.pk}/')
        self.assertEqual(self.client.get('/api/v1/groups/navigation/').data['welcomes'], [])

    def test_active_invitation_counts_are_visible_only_to_current_leaders(self):
        invitation = self.client.post(self.base + 'invitations/').data
        self.assertEqual(self.client.get('/api/v1/groups/navigation/').data['invitation_groups'],
                         [{'id': self.group_id, 'count': 1}])
        self.client.force_authenticate(self.outsider)
        self.assertEqual(self.client.get('/api/v1/groups/navigation/').data['invitation_groups'], [])
        self.client.force_authenticate(self.leader)
        self.client.delete(self.base + f'invitations/{invitation["id"]}/')
        self.assertEqual(self.client.get('/api/v1/groups/navigation/').data['invitation_groups'], [])

    def test_step_proposals_are_grouped_private_and_withdrawable_by_their_owner(self):
        self.join()
        ActiveCatalog.objects.create(pk=1, revision='first', document=catalog())
        self.leader.first_name = 'Leader'
        self.leader.save(update_fields=['first_name'])
        self.member.first_name = 'Member'
        self.member.save(update_fields=['first_name'])
        url = self.base + 'step-proposals/'
        response = self.client.post(url, {'step_id': 1}, format='json')
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data, {'created': True})
        self.client.force_authenticate(self.member)
        self.assertEqual(self.client.post(url, {'step_id': 1}, format='json').status_code, 201)
        response = self.client.post(url, {'step_id': 1}, format='json')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data, {'created': False})
        self.assertEqual(self.client.post(url, {'step_id': 78}, format='json').status_code, 400)
        response = self.client.get(url)
        self.assertEqual(response['Cache-Control'], 'private, no-store')
        self.assertEqual(response.data, [{
            'step_id': 1, 'mine': True,
            'proposers': [{'id': self.leader.pk, 'name': 'Leader'}, {'id': self.member.pk, 'name': 'Member'}],
        }])
        self.assertEqual(self.client.delete(url, {'step_id': 1}, format='json').status_code, 204)
        self.assertEqual(self.client.get(url).data, [{
            'step_id': 1, 'mine': False, 'proposers': [{'id': self.leader.pk, 'name': 'Leader'}],
        }])
        self.assertEqual(self.client.delete(url, {'step_id': 1}, format='json').status_code, 404)
        self.client.force_authenticate(self.outsider)
        for response in (self.client.get(url), self.client.post(url, {'step_id': 2}, format='json'),
                         self.client.delete(url, {'step_id': 1}, format='json'),
                         self.client.post(url + 'select/', {'step_ids': [1]}, format='json')):
            self.assertEqual(response.status_code, 404)
        self.client.force_authenticate(self.member)
        self.client.delete(self.base + f'members/{self.member.pk}/')
        self.assertEqual(self.client.get(url).status_code, 404)
        self.assertEqual(self.client.post(url + 'select/', {'step_ids': [1]}, format='json').status_code, 404)

    def test_member_selects_several_proposed_steps_atomically_and_preserves_others(self):
        self.join()
        active = ActiveCatalog.objects.create(pk=1, revision='first', document=catalog())
        url = self.base + 'step-proposals/'
        self.client.force_authenticate(self.member)
        for step_id in (1, 2, 3):
            self.assertEqual(self.client.post(url, {'step_id': step_id}, format='json').status_code, 201)
        self.client.force_authenticate(self.leader)
        self.client.post(url, {'step_id': 1}, format='json')
        self.assertEqual(self.client.post(url + 'select/', {'step_ids': [1, 1]}, format='json').status_code, 400)
        self.assertEqual(self.client.post(url + 'select/', {'step_ids': [1, 4]}, format='json').status_code, 409)
        self.assertEqual(self.client.get(self.base + 'treatments/').data, [])
        self.client.force_authenticate(self.member)
        response = self.client.post(url + 'select/', {'step_ids': [1, 2]}, format='json')
        self.assertEqual(response.status_code, 201)
        self.assertEqual([item['step_id'] for item in response.data], [1, 2])
        self.assertTrue(all(item['completed_at'] is None and item['catalog_revision'] == active.revision for item in response.data))
        self.assertEqual(list(GroupStepProposal.objects.values_list('step_id', flat=True)), [3])
        self.assertEqual(self.client.post(url + 'select/', {'step_ids': [1, 2]}, format='json').status_code, 409)
        self.assertEqual(len(self.client.get(self.base + 'treatments/').data), 2)
        self.client.force_authenticate(self.leader)
        self.assertEqual(self.client.post(self.base + 'treatments/', {'step_id': 3}, format='json').status_code, 201)
        self.assertFalse(GroupStepProposal.objects.exists())

    def test_step_notifications_are_personal_snapshot_bounded_and_membership_scoped(self):
        self.join()
        ActiveCatalog.objects.create(pk=1, revision='first', document=catalog())
        url = '/api/v1/groups/step-notifications/'
        treatment = self.client.post(self.base + 'treatments/', {'step_id': 1}, format='json').data
        self.assertEqual(self.client.get(url).data['groups'], [])
        self.client.force_authenticate(self.member)
        first = self.client.get(url)
        self.assertEqual(first['Cache-Control'], 'private, no-store')
        group = first.data['groups'][0]
        self.assertEqual((group['id'], group['unread'], group['steps']), (self.group_id, 1, [{'id': 1, 'unread': 1}]))
        self.client.force_authenticate(self.leader)
        self.client.post(self.base + f'treatments/{treatment["id"]}/complete/')
        self.client.post(self.base + f'treatments/{treatment["id"]}/complete/')
        self.client.force_authenticate(self.member)
        self.assertEqual(self.client.get(url).data['groups'][0]['unread'], 2)
        self.assertEqual(self.client.post(url, {'group_id': self.group_id, 'through': group['through'], 'step_id': 1}, format='json').status_code, 204)
        self.assertEqual(self.client.get(url).data['groups'][0]['unread'], 1)
        self.client.post(self.base + 'step-proposals/', {'step_id': 2}, format='json')
        self.client.post(self.base + 'step-proposals/', {'step_id': 2}, format='json')
        self.client.force_authenticate(self.leader)
        proposal = self.client.get(url).data['groups'][0]
        self.assertEqual(proposal['steps'], [{'id': 2, 'unread': 1}])
        self.client.post(self.base + 'step-proposals/select/', {'step_ids': [2]}, format='json')
        self.client.force_authenticate(self.member)
        notices = self.client.get(url).data['groups'][0]
        self.assertEqual(notices['steps'], [{'id': 1, 'unread': 1}, {'id': 2, 'unread': 1}])
        self.assertEqual(self.client.post(url, {'group_id': self.group_id, 'through': notices['through']}, format='json').status_code, 204)
        self.assertEqual(self.client.get(url).data['groups'], [])
        self.client.delete(self.base + f'members/{self.member.pk}/')
        self.client.force_authenticate(self.leader)
        self.client.post(self.base + 'treatments/', {'step_id': 3}, format='json')
        self.client.force_authenticate(self.member)
        self.assertEqual(self.client.get(url).data['groups'], [])
        self.assertEqual(self.client.post(url, {'group_id': self.group_id, 'through': notices['through']}, format='json').status_code, 404)
        Membership.objects.create(group_id=self.group_id, user=self.member)
        self.assertEqual(self.client.get(url).data['groups'], [])
        self.client.force_authenticate(self.outsider)
        self.assertEqual(self.client.get(url).data['groups'], [])

    def test_public_discovery_never_exposes_hidden_groups_or_members(self):
        self.client.post('/api/v1/groups/', {
            'name': 'Hidden', 'language': 'en', 'discoverable': False,
        }, format='json')
        self.client.force_authenticate(user=None)
        response = self.client.get('/api/v1/groups/')
        self.assertEqual(response.status_code, 200)
        self.assertEqual([group['id'] for group in response.data['discoverable']], [self.group_id])
        self.assertEqual(response.data['mine'], [])
        self.assertNotIn('members', response.data['discoverable'][0])
        self.assertNotIn('email', response.data['discoverable'][0])
        self.assertIn(self.client.get(self.base).status_code, (401, 403))
        self.assertIn(self.client.post('/api/v1/groups/', {}, format='json').status_code, (401, 403))
        self.assertIn(self.client.post(self.base + 'requests/', {}, format='json').status_code, (401, 403))

    def test_group_navigation_is_per_user_and_counts_only_active_led_groups(self):
        self.client.force_authenticate(self.member)
        request = self.client.post(self.base + 'requests/', format='json')
        self.assertEqual(request.status_code, 201)
        self.assertEqual(self.client.get('/api/v1/groups/navigation/').data,
                         {'last_group_id': None, 'pending_count': 0, 'pending_groups': [], 'invitation_groups': [], 'welcomes': []})
        self.assertEqual(self.client.put('/api/v1/groups/navigation/', {'group_id': self.group_id},
                                         format='json').status_code, 404)
        self.client.force_authenticate(self.leader)
        response = self.client.get('/api/v1/groups/navigation/')
        self.assertEqual(response.data, {
            'last_group_id': None, 'pending_count': 1,
            'pending_groups': [{'id': self.group_id, 'name': 'Example', 'count': 1}],
            'invitation_groups': [], 'welcomes': [],
        })
        self.assertEqual(response['Cache-Control'], 'private, no-store')
        self.assertEqual(self.client.put('/api/v1/groups/navigation/', {'group_id': True},
                                         format='json').status_code, 400)
        self.assertEqual(self.client.put('/api/v1/groups/navigation/', {'group_id': self.group_id},
                                         format='json').status_code, 204)
        self.assertEqual(self.client.get('/api/v1/groups/navigation/').data['last_group_id'], self.group_id)
        self.client.post(self.base + f'requests/{request.data["id"]}/', {'approved': True}, format='json')
        self.assertEqual(self.client.get('/api/v1/groups/navigation/').data['pending_count'], 0)
        self.client.force_authenticate(self.member)
        self.assertEqual(self.client.put('/api/v1/groups/navigation/', {'group_id': self.group_id},
                                         format='json').status_code, 204)
        self.assertEqual(self.client.delete(self.base + f'members/{self.member.pk}/').status_code, 204)
        self.assertEqual(self.client.get('/api/v1/groups/navigation/').data,
                         {'last_group_id': None, 'pending_count': 0, 'pending_groups': [], 'invitation_groups': [], 'welcomes': []})
        self.client.force_authenticate(user=None)
        self.assertIn(self.client.get('/api/v1/groups/navigation/').status_code, (401, 403))

    def test_leader_notification_counts_each_group_without_other_groups(self):
        second = self.client.post('/api/v1/groups/', {
            'name': 'Second', 'language': 'en', 'discoverable': True,
        }, format='json').data['id']
        self.client.force_authenticate(self.outsider)
        third = self.client.post('/api/v1/groups/', {
            'name': 'Other', 'language': 'en', 'discoverable': True,
        }, format='json').data['id']
        self.client.force_authenticate(self.member)
        for group_id in (self.group_id, second, third):
            self.assertEqual(self.client.post(f'/api/v1/groups/{group_id}/requests/', format='json').status_code, 201)
        self.client.force_authenticate(self.leader)
        data = self.client.get('/api/v1/groups/navigation/').data
        self.assertEqual(data['pending_count'], 2)
        self.assertEqual({group['id'] for group in data['pending_groups']}, {self.group_id, second})
        self.client.force_authenticate(self.outsider)
        self.assertEqual(self.client.get('/api/v1/groups/navigation/').data['pending_count'], 1)

    def test_step_status_uses_only_last_active_group_and_prioritizes_active_repeats(self):
        url = '/api/v1/groups/step-status/'
        self.assertEqual(self.client.get(url).data, {'group': None, 'steps': []})
        ActiveCatalog.objects.create(pk=1, revision='first', document=catalog())
        first = self.client.post(self.base + 'treatments/', {'step_id': 1}, format='json').data
        self.client.post(self.base + f'treatments/{first["id"]}/complete/', format='json')
        self.client.post(self.base + 'treatments/', {'step_id': 2}, format='json')
        self.client.post(self.base + 'treatments/', {'step_id': 2}, format='json')
        second = self.client.post('/api/v1/groups/', {'name': 'Second', 'language': 'en'}, format='json').data['id']
        self.client.post(f'/api/v1/groups/{second}/treatments/', {'step_id': 3}, format='json')
        self.client.put('/api/v1/groups/navigation/', {'group_id': self.group_id}, format='json')
        with self.assertNumQueries(4):
            response = self.client.get(url)
        self.assertEqual(response.data, {
            'group': {'id': self.group_id, 'name': 'Example'},
            'steps': [{'id': 1, 'status': 'completed'}, {'id': 2, 'status': 'active'}],
        })
        self.assertEqual(response['Cache-Control'], 'private, no-store')
        self.client.post(self.base + 'treatments/', {'step_id': 1}, format='json')
        self.assertEqual(self.client.get(url).data['steps'][0]['status'], 'active')
        self.client.put('/api/v1/groups/navigation/', {'group_id': second}, format='json')
        self.assertEqual(self.client.get(url).data['steps'], [{'id': 3, 'status': 'active'}])
        self.client.force_authenticate(self.member)
        self.assertEqual(self.client.get(url).data, {'group': None, 'steps': []})
        self.client.force_authenticate(self.leader)
        Membership.objects.filter(group_id=second, user=self.leader).update(ended_at=timezone.now())
        self.assertEqual(self.client.get(url).data, {'group': None, 'steps': []})
        self.client.force_authenticate(user=None)
        self.assertIn(self.client.get(url).status_code, (401, 403))

    def test_last_leader_and_membership_periods(self):
        self.join()
        self.client.force_authenticate(self.member)
        self.assertEqual(self.client.delete(self.base + f'members/{self.member.pk}/').status_code, 204)
        self.client.force_authenticate(self.leader)
        self.join()
        self.assertEqual(Membership.objects.filter(group_id=self.group_id, user=self.member).count(), 2)
        url = self.base + f'members/{self.leader.pk}/'
        self.assertEqual(self.client.delete(url).status_code, 400)
        self.assertEqual(self.client.patch(url, {'leader': False}, format='json').status_code, 400)
        self.assertEqual(self.client.patch(
            self.base + f'members/{self.member.pk}/', {'leader': True}, format='json',
        ).status_code, 204)
        self.assertEqual(self.client.delete(url).status_code, 204)
        self.assertEqual(self.client.get(self.base).status_code, 404)

    def test_step_snapshots_multiple_active_and_completion(self):
        self.join()
        document = catalog()
        document['steps'][0]['references'].append({
            'kind': 'primary',
            'display': {language: {'text': 'Matthew 1:1', 'fallback': False} for language in ('en', 'nl')},
            'passages': {edition: 'Original passage'
                         for edition in ('openvertaling', 'openvertaling-parafrase', 'statenvertaling', 'asv')},
        })
        active = ActiveCatalog.objects.create(pk=1, revision='first', document=document)
        first = self.client.post(self.base + 'treatments/', {'step_id': 1}, format='json')
        self.assertEqual(first.status_code, 201)
        second = self.client.post(self.base + 'treatments/', {'step_id': 2}, format='json')
        self.assertEqual(second.status_code, 201)
        document['steps'][0]['translations']['en']['title'] = 'Changed'
        document['steps'][0]['references'][0]['passages']['asv'] = 'Changed passage'
        active.document = document
        active.revision = 'second'
        active.save()
        repeated = self.client.post(self.base + 'treatments/', {'step_id': 1}, format='json')
        self.assertEqual(repeated.status_code, 201)
        self.client.force_authenticate(self.member)
        self.assertEqual(self.client.post(
            self.base + f'treatments/{first.data["id"]}/complete/', format='json',
        ).status_code, 403)
        treatments = self.client.get(self.base + 'treatments/').data
        filtered = self.client.get(self.base + 'treatments/?step_id=1')
        self.assertEqual([item['id'] for item in filtered.data], [first.data['id'], repeated.data['id']])
        self.assertEqual(filtered['Cache-Control'], 'private, no-store')
        self.assertEqual(self.client.get(self.base + 'treatments/?step_id=0').status_code, 400)
        self.assertEqual(self.client.get(self.base + 'treatments/?step_id=invalid').status_code, 400)
        self.assertEqual(treatments[0]['content']['translations']['en']['title'], 'Step 1')
        self.assertEqual(treatments[2]['content']['translations']['en']['title'], 'Changed')
        self.assertEqual(treatments[0]['content']['references'][0]['passages']['asv'], 'Original passage')
        self.assertEqual(treatments[2]['content']['references'][0]['passages']['asv'], 'Changed passage')
        self.client.force_authenticate(self.leader)
        completed = self.client.post(self.base + f'treatments/{first.data["id"]}/complete/', format='json')
        self.assertIsNotNone(completed.data['completed_at'])
        self.assertEqual(
            self.client.post(self.base + f'treatments/{first.data["id"]}/complete/', format='json').data['completed_at'],
            completed.data['completed_at'],
        )

    def test_hidden_and_closed_groups_are_not_discoverable_or_joinable(self):
        self.client.force_authenticate(self.leader)
        response = self.client.post('/api/v1/groups/', {
            'name': 'Hidden', 'language': 'en', 'discoverable': False, 'open_for_members': True,
        }, format='json')
        hidden_id = response.data['id']
        response = self.client.post('/api/v1/groups/', {
            'name': 'Closed', 'language': 'en', 'discoverable': True, 'open_for_members': False,
        }, format='json')
        closed_id = response.data['id']
        self.client.force_authenticate(self.outsider)
        self.assertNotIn(hidden_id, [group['id'] for group in self.client.get('/api/v1/groups/').data['discoverable']])
        self.assertEqual(self.client.post(f'/api/v1/groups/{hidden_id}/requests/', format='json').status_code, 404)
        self.assertEqual(self.client.post(f'/api/v1/groups/{closed_id}/requests/', format='json').status_code, 400)

    def test_invitation_for_hidden_group_requires_approval_and_can_be_revoked(self):
        self.client.patch(self.base, {'discoverable': False}, format='json')
        invitation = self.client.post(self.base + 'invitations/', format='json').data
        self.client.force_authenticate(self.member)
        response = self.client.post('/api/v1/invitations/redeem/', {'token': invitation['token']}, format='json')
        self.assertEqual(response.status_code, 201)
        self.assertEqual(self.client.get(self.base).status_code, 404)
        self.assertEqual(self.client.get(self.base + 'invitations/').status_code, 404)
        self.client.force_authenticate(self.leader)
        self.assertEqual(self.client.post(
            self.base + f'requests/{response.data["id"]}/', {'approved': True}, format='json',
        ).status_code, 204)
        self.assertEqual(self.client.delete(self.base + f'invitations/{invitation["id"]}/').status_code, 204)
        self.client.force_authenticate(self.outsider)
        self.assertEqual(self.client.post(
            '/api/v1/invitations/redeem/', {'token': invitation['token']}, format='json',
        ).status_code, 404)

    def test_closed_group_rejects_existing_invitation(self):
        invitation = self.client.post(self.base + 'invitations/', format='json').data
        self.client.patch(self.base, {'open_for_members': False}, format='json')
        self.client.force_authenticate(self.outsider)
        self.assertEqual(self.client.post(
            '/api/v1/invitations/redeem/', {'token': invitation['token']}, format='json',
        ).status_code, 400)

    def test_group_profile_and_structured_filters_respect_visibility(self):
        response = self.client.patch(self.base, {
            'description': 'In-depth', 'audience': 'Adults', 'participant_count': '7-10',
            'goal': 'Grow together', 'favorite_step': 2, 'meeting_frequency': 2,
            'meeting_day': 0, 'meeting_period': 'evening',
        }, format='json')
        self.assertEqual(response.status_code, 200)
        self.client.post('/api/v1/groups/', {
            'name': 'Hidden', 'language': 'en', 'discoverable': False, 'meeting_frequency': 2,
            'meeting_day': 0, 'meeting_period': 'evening',
        }, format='json')
        self.client.force_authenticate(self.outsider)
        response = self.client.get('/api/v1/groups/', {
            'meeting_frequency': 2, 'meeting_day': 0, 'meeting_period': 'evening',
        })
        self.assertEqual(response.status_code, 200)
        self.assertEqual([item['id'] for item in response.data['discoverable']], [self.group_id])
        group = response.data['discoverable'][0]
        self.assertEqual((group['audience'], group['participant_count'], group['goal'], group['favorite_step']),
                         ('Adults', '7-10', 'Grow together', 2))
        self.assertNotIn('email', str(group))
        self.assertEqual(self.client.get('/api/v1/groups/', {'meeting_day': 1}).data['discoverable'], [])
        self.assertEqual(self.client.get('/api/v1/groups/', {'meeting_day': 7}).status_code, 400)

    def test_discovery_filters_match_text_capacity_and_current_members_independently(self):
        self.join()
        Membership.objects.create(group_id=self.group_id, user=self.outsider, ended_at=timezone.now())
        self.client.patch(self.base, {'city': 'Example Town', 'audience': 'Young adults', 'max_participants': 12}, format='json')
        StudyGroup.objects.create(name='Unknown capacity', language='nl', city='Example Town', discoverable=True)
        StudyGroup.objects.create(name='Hidden', language='nl', city='Example Town', discoverable=False, max_participants=8)
        self.client.force_authenticate(None)
        matching = {'language': 'NL', 'city': 'town', 'audience': 'ADULT', 'max_participants': 12, 'max_members': 2}
        response = self.client.get('/api/v1/groups/', matching)
        self.assertEqual([item['id'] for item in response.data['discoverable']], [self.group_id])
        self.assertEqual(response.data['discoverable'][0]['active_member_count'], 2)
        self.assertEqual(self.client.get('/api/v1/groups/', {**matching, 'max_members': 1}).data['discoverable'], [])
        self.assertEqual(self.client.get('/api/v1/groups/', {**matching, 'max_participants': 11}).data['discoverable'], [])
        self.assertEqual(self.client.get('/api/v1/groups/', {'max_participants': 12}).data['discoverable'][0]['id'], self.group_id)
        for filters in ({'max_members': 0}, {'max_participants': 'bad'}, {'max_members': 1.5}):
            self.assertEqual(self.client.get('/api/v1/groups/', filters).status_code, 400)
        self.client.force_authenticate(self.leader)
        response = self.client.get('/api/v1/groups/', {'language': 'en'})
        self.assertEqual([item['id'] for item in response.data['mine']], [self.group_id])
        self.assertEqual(response.data['mine'][0]['active_member_count'], 2)

    def test_public_map_uses_discovery_filters_and_never_exposes_unlocated_or_hidden_groups(self):
        StudyGroup.objects.filter(pk=self.group_id).update(
            map_latitude=52.1, map_longitude=5.2, map_label='Example Town', max_participants=8,
        )
        StudyGroup.objects.create(name='SecretMarker', language='nl', map_latitude=52.1, map_longitude=5.2)
        StudyGroup.objects.create(name='Unlocated', language='nl', discoverable=True)
        response = self.client.get('/groups/map/', {'language': 'nl', 'max_members': 1, 'locale': 'nl'})
        self.assertEqual(response.status_code, 200)
        self.assertEqual([item['id'] for item in response.context['groups']], [self.group_id])
        self.assertNotContains(response, 'SecretMarker')
        self.assertNotContains(response, 'Unlocated')
        self.assertContains(response, 'OpenStreetMap contributors')
        self.assertEqual(response['Cache-Control'], 'private, no-store')
        self.assertNotIn('X-Frame-Options', response)
        self.assertIn('frame-ancestors', response['Content-Security-Policy'])
        self.assertEqual(self.client.get('/groups/map/', {'language': 'en'}).context['groups'], [])
        self.assertEqual(self.client.get('/groups/map/', {'max_members': -1}).status_code, 400)

    def test_meeting_options_and_legacy_free_text_are_preserved(self):
        self.assertEqual(self.client.patch(self.base, {'meeting_frequency': 2}, format='json').status_code, 400)
        self.assertEqual(self.client.patch(self.base, {
            'meeting_frequency': 2, 'meeting_day': 2, 'meeting_period': 'evening',
            'meeting_time': 'Other',
        }, format='json').status_code, 400)
        self.assertEqual(self.client.patch(self.base, {'favorite_step': 78}, format='json').status_code, 400)
        self.assertEqual(self.client.patch(self.base, {
            'meeting_frequency': 2, 'meeting_day': 2, 'meeting_period': 'evening',
        }, format='json').status_code, 200)
        result = self.client.patch(self.base, {'meeting_time': 'Every other Wednesday'}, format='json')
        self.assertEqual(result.status_code, 200)
        self.assertEqual(result.data['meeting_time'], 'Every other Wednesday')
        self.assertIsNone(result.data['meeting_frequency'])
        self.assertIsNone(result.data['meeting_day'])
        self.assertEqual(result.data['meeting_period'], '')

    def test_preparation_is_personal_and_former_members_are_read_only(self):
        self.join()
        ActiveCatalog.objects.create(pk=1, revision='first', document=catalog())
        treatment = self.client.post(self.base + 'treatments/', {'step_id': 1}, format='json').data
        url = self.base + f'treatments/{treatment["id"]}/preparation/'
        self.client.force_authenticate(self.member)
        response = self.client.put(url, {'notes': 'Private test note', 'prepared': True}, format='json')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response['Cache-Control'], 'private, no-store')
        self.assertEqual(self.client.get(url).data, {'notes': 'Private test note', 'prepared': True, 'notes_document': None})
        document = {'blocks': [{'heading': True, 'runs': [
            {'text': '<literal> private heading', 'bold': True, 'italic': True, 'underline': True},
        ]}]}
        response = self.client.put(url, {'notes': 'Ignored', 'prepared': True, 'notes_document': document}, format='json')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['notes_document'], document)
        self.assertEqual(response.data['notes'], '<literal> private heading')
        self.assertEqual(self.client.put(url, {'notes': '', 'prepared': True, 'notes_document': '<script>bad</script>'}, format='json').status_code, 400)
        self.assertEqual(self.client.get(url).data['notes_document'], document)
        self.assertEqual(self.client.put(url, {'notes': 'Plain again', 'prepared': True}, format='json').data['notes_document'], None)
        self.client.force_authenticate(self.leader)
        self.assertEqual(self.client.get(url).data, {'notes': '', 'prepared': False, 'notes_document': None})
        self.assertEqual(self.client.put(url, {'notes': 'Leader note', 'prepared': False}, format='json').status_code, 200)
        self.assertEqual(PersonalPreparation.objects.filter(treatment_id=treatment['id']).count(), 2)
        self.assertEqual(self.client.put(url, {'notes': 'Invalid', 'prepared': 'maybe'}, format='json').status_code, 400)
        self.client.force_authenticate(self.outsider)
        self.assertEqual(self.client.get(url).status_code, 404)
        self.assertEqual(self.client.put(url, {'notes': 'No access', 'prepared': True}, format='json').status_code, 404)
        self.client.force_authenticate(self.member)
        self.assertEqual(self.client.delete(self.base + f'members/{self.member.pk}/').status_code, 204)
        self.assertEqual(self.client.get(url).data['notes'], 'Plain again')
        self.assertEqual(self.client.put(url, {'notes': 'No access', 'prepared': True}, format='json').status_code, 404)


class GroupPlaceTests(TestCase):
    def setUp(self):
        initialize_test_privacy(self)
        cache.clear()
        self.user = get_user_model().objects.create_user(username='place-leader')
        accept_terms(self.user)
        self.client = APIClient()
        self.client.force_authenticate(self.user)
        self.query = {'city': 'Example Town', 'country': 'Example Country'}
        self.result = [{'lat': '52.123456', 'lon': '5.234567', 'display_name': 'Example Town, Example Country',
                        'addresstype': 'town'}]

    def mock_places(self, opener):
        opener.return_value.open.return_value.__enter__.return_value = io.BytesIO(json.dumps(self.result).encode())

    @patch('core.group_places.build_opener')
    def test_duplicate_city_labels_have_one_selectable_result_including_cached_results(self, opener):
        self.result.append({**self.result[0], 'lat': '52.124', 'lon': '5.236'})
        self.mock_places(opener)
        for _ in range(2):
            response = self.client.post('/api/v1/groups/places/', self.query, format='json')
            self.assertEqual(response.status_code, 200)
            self.assertEqual(len(response.data['places']), 1)
        self.assertEqual(opener.return_value.open.call_count, 1)

    @patch('core.group_places.build_opener')
    def test_explicit_city_search_is_cached_bounded_and_app_identified(self, opener):
        self.mock_places(opener)
        response = self.client.post('/api/v1/groups/places/', self.query, format='json')
        self.assertEqual(response.status_code, 200)
        place = response.data['places'][0]
        self.assertEqual(place['latitude'], 52.123)
        self.assertEqual(place['longitude'], 5.235)
        self.assertTrue(place['token'])
        sent = opener.return_value.open.call_args.args[0]
        self.assertIn('city=Example+Town', sent.full_url)
        self.assertIn('country=Example+Country', sent.full_url)
        self.assertNotIn('place-leader', sent.full_url)
        self.assertIn('WalkAsJesusDevelopment', sent.get_header('User-agent'))
        self.assertEqual(self.client.post('/api/v1/groups/places/', self.query, format='json').status_code, 200)
        self.assertEqual(opener.return_value.open.call_count, 1)
        other = self.client.post('/api/v1/groups/places/', {'city': 'Another town'}, format='json')
        self.assertEqual(other.status_code, 429)
        self.assertIn('Retry-After', other)
        self.assertEqual(opener.return_value.open.call_count, 1)
        self.client.force_authenticate(None)
        self.assertEqual(self.client.post('/api/v1/groups/places/', self.query, format='json').status_code, 401)

    @patch('core.group_places.build_opener')
    def test_only_confirmed_place_results_can_set_locations_and_city_changes_clear_them(self, opener):
        self.mock_places(opener)
        place = self.client.post('/api/v1/groups/places/', self.query, format='json').data['places'][0]
        response = self.client.post('/api/v1/groups/', {
            'name': 'Mapped group', 'city': self.query['city'], 'language': 'en', 'map_place': place['token'],
        }, format='json')
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data['map_label'], place['label'])
        self.assertNotIn('map_place', response.data)
        path = f'/api/v1/groups/{response.data["id"]}/'
        self.assertEqual(self.client.patch(path, {'map_place': 'forged'}, format='json').status_code, 400)
        self.assertEqual(self.client.patch(path, {'map_latitude': 1.234}, format='json').data['map_latitude'], 52.123)
        self.assertEqual(self.client.patch(path, {'city': 'Other', 'map_place': place['token']}, format='json').status_code, 400)
        self.assertIsNone(self.client.patch(path, {'city': 'Other'}, format='json').data['map_latitude'])
        self.assertEqual(self.client.patch(path, {'city': self.query['city'], 'map_place': place['token']}, format='json').status_code, 200)
        self.assertIsNone(self.client.patch(path, {'map_place': None}, format='json').data['map_latitude'])
        self.assertEqual(self.client.patch(path, {'max_participants': 0}, format='json').status_code, 400)

    @patch('core.group_places.build_opener')
    def test_invalid_or_unavailable_search_is_explicit_and_never_cached_as_success(self, opener):
        opener.return_value.open.side_effect = URLError('unavailable')
        with self.assertLogs('core.group_places', level='WARNING'):
            response = self.client.post('/api/v1/groups/places/', self.query, format='json')
        self.assertEqual(response.status_code, 503)
        PlaceSearchGate.objects.update(next_request_at=timezone.now() - timedelta(seconds=1))
        opener.return_value.open.side_effect = None
        self.result[0]['lat'] = 'nan'
        self.mock_places(opener)
        with self.assertLogs('core.group_places', level='WARNING'):
            self.assertEqual(self.client.post('/api/v1/groups/places/', self.query, format='json').status_code, 503)
        self.assertEqual(opener.return_value.open.call_count, 2)
