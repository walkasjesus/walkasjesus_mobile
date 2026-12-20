from urllib.parse import parse_qs, urlsplit

from django.core import mail
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from core.models import ActiveCatalog
from core.tests import catalog


@override_settings(MAILERS={'default': {'BACKEND': 'django.core.mail.backends.locmem.EmailBackend'}})
class AccountWorkflowTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.email = 'person@example.com'
        self.password = 'Correct-horse-battery-41!'

    def register(self):
        return self.client.post('/api/v1/accounts/register/', {
            'email': self.email.upper(), 'password': self.password,
        }, format='json')

    def link_data(self):
        link = mail.outbox[-1].body.strip().splitlines()[-1]
        query = parse_qs(urlsplit(link).query)
        return {'uid': query['uid'][0], 'token': query['token'][0]}

    def confirm(self):
        return self.client.post('/api/v1/accounts/confirm/', self.link_data(), format='json')

    def login(self, password=None):
        return self.client.post('/api/v1/accounts/login/', {
            'email': self.email, 'password': password or self.password,
        }, format='json')

    def test_registration_confirmation_login_and_logout(self):
        self.assertEqual(self.register().status_code, 202)
        self.assertEqual(self.login().status_code, 400)
        link = self.link_data()
        self.assertEqual(self.confirm().status_code, 204)
        self.assertEqual(self.client.post('/api/v1/accounts/confirm/', link, format='json').status_code, 400)
        self.assertEqual(self.client.post('/api/v1/accounts/reset-password/', {
            **link, 'password': 'Another-correct-horse-42!',
        }, format='json').status_code, 400)
        login = self.login()
        self.assertEqual(login.status_code, 200)
        self.client.credentials(HTTP_AUTHORIZATION='Token ' + login.data['token'])
        self.assertEqual(self.client.get('/api/v1/groups/').status_code, 200)
        self.assertEqual(self.client.post('/api/v1/accounts/logout/').status_code, 204)
        self.assertEqual(self.client.get('/api/v1/groups/').status_code, 401)

    def test_reset_revokes_existing_sessions_and_link_cannot_be_reused(self):
        self.register()
        self.confirm()
        login = self.login()
        self.assertEqual(self.client.post('/api/v1/accounts/forgot-password/', {
            'email': self.email,
        }, format='json').status_code, 202)
        data = {**self.link_data(), 'password': 'Another-correct-horse-42!'}
        self.assertEqual(self.client.post('/api/v1/accounts/reset-password/', data, format='json').status_code, 204)
        self.assertEqual(self.client.post('/api/v1/accounts/reset-password/', data, format='json').status_code, 400)
        self.client.credentials(HTTP_AUTHORIZATION='Token ' + login.data['token'])
        self.assertEqual(self.client.get('/api/v1/groups/').status_code, 401)
        self.client.credentials()
        self.assertEqual(self.login().status_code, 400)
        self.assertEqual(self.login(data['password']).status_code, 200)

    def test_duplicate_email_and_invalid_reset_are_safe(self):
        self.register()
        self.assertEqual(self.register().status_code, 202)
        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(self.client.post('/api/v1/accounts/reset-password/', {
            'uid': 'bm90LWEtbnVtYmVy', 'token': 'bad', 'password': 'Another-correct-horse-42!',
        }, format='json').status_code, 400)

    def test_two_accounts_invitation_to_completed_step(self):
        ActiveCatalog.objects.create(pk=1, revision='test-1', document=catalog())
        self.register()
        self.assertEqual(self.confirm().status_code, 204)
        leader_token = self.login().data['token']
        self.email = 'member@example.com'
        self.register()
        self.assertEqual(self.confirm().status_code, 204)
        member_token = self.login().data['token']
        self.client.credentials(HTTP_AUTHORIZATION='Token ' + leader_token)
        group = self.client.post('/api/v1/groups/', {
            'name': 'Example', 'language': 'en', 'discoverable': False, 'open_for_members': True,
        }, format='json')
        self.assertEqual(group.status_code, 201)
        base = f'/api/v1/groups/{group.data["id"]}/'
        invitation = self.client.post(base + 'invitations/', format='json')
        self.assertEqual(invitation.status_code, 201)
        self.client.credentials(HTTP_AUTHORIZATION='Token ' + member_token)
        join_request = self.client.post(
            '/api/v1/invitations/redeem/', {'token': invitation.data['token']}, format='json',
        )
        self.assertEqual(join_request.status_code, 201)
        self.assertEqual(self.client.get(base).status_code, 404)
        self.client.credentials(HTTP_AUTHORIZATION='Token ' + leader_token)
        self.assertEqual(self.client.post(
            base + f'requests/{join_request.data["id"]}/', {'approved': True}, format='json',
        ).status_code, 204)
        treatment = self.client.post(base + 'treatments/', {'step_id': 1}, format='json')
        self.assertEqual(treatment.status_code, 201)
        completed = self.client.post(base + f'treatments/{treatment.data["id"]}/complete/', format='json')
        self.assertIsNotNone(completed.data['completed_at'])
        self.client.credentials(HTTP_AUTHORIZATION='Token ' + member_token)
        self.assertEqual(self.client.get(base + 'treatments/').data[0]['id'], treatment.data['id'])
