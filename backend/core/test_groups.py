from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.test import APIClient

from core.models import ActiveCatalog, Membership
from core.tests import catalog


class GroupWorkflowTests(TestCase):
    def setUp(self):
        user_model = get_user_model()
        self.leader = user_model.objects.create_user(username='leader', email='leader@example.com')
        self.member = user_model.objects.create_user(username='member', email='member@example.com')
        self.outsider = user_model.objects.create_user(username='outsider', email='outsider@example.com')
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
