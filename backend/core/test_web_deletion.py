import uuid

from django.contrib.auth import get_user_model
from django.test import Client, TestCase

from core import models
from core.privacy_actions import account_identity
from core.tests import initialize_test_privacy


class WebDeletionTests(TestCase):
    def setUp(self):
        initialize_test_privacy(self)
        self.user = get_user_model().objects.create_user(
            username='fictional-web-deletion', email='fictional@example.invalid',
            password='Fictional-test-password-781!',
        )
        models.AccountEmail.objects.create(user=self.user, normalized_email=self.user.email)
        self.path = '/account/delete/?language=nl'
        self.credentials = {'email': self.user.email, 'password': 'Fictional-test-password-781!'}
        self.payload = {
            **self.credentials, 'stage': 'erase', 'mode': 'wipe', 'confirmed': True,
            'account_id': str(account_identity(self.user).storage_id),
        }

    def test_localized_preview_requires_credentials_and_does_not_store_password(self):
        response = self.client.get(self.path)
        self.assertContains(response, 'Mijn account verwijderen')
        self.assertContains(self.client.get('/account/delete/?language=en'), 'Delete my account')
        self.assertEqual(response['Cache-Control'], 'private, no-store')
        self.assertEqual(response['Referrer-Policy'], 'no-referrer')
        self.assertIn("frame-ancestors 'none'", response['Content-Security-Policy'])
        self.assertEqual(self.client.post(self.path, {**self.credentials, 'password': 'incorrect'}).status_code, 400)
        group = models.StudyGroup.objects.create(name='Fictional last-led group', language='en')
        models.Membership.objects.create(group=group, user=self.user, leader=True)
        preview = self.client.post(self.path, {**self.credentials, 'stage': 'preview'})
        self.assertContains(preview, group.name)
        self.assertContains(preview, str(account_identity(self.user).storage_id))
        self.assertNotContains(preview, self.credentials['password'])
        self.assertNotIn('sessionid', self.client.cookies)
        self.user.refresh_from_db()
        self.assertTrue(self.user.is_active)

    def test_confirmation_identity_and_csrf_are_required(self):
        csrf = Client(enforce_csrf_checks=True)
        csrf.get(self.path)
        self.assertEqual(csrf.post(self.path, self.payload).status_code, 403)
        csrf_payload = {**self.payload, 'csrfmiddlewaretoken': csrf.cookies['csrftoken'].value}
        self.assertEqual(csrf.post(self.path, csrf_payload, HTTP_ORIGIN='null').status_code, 403)
        for changes in ({'confirmed': False}, {'password': 'incorrect'}, {'account_id': str(uuid.uuid4())}):
            self.assertEqual(self.client.post(self.path, {**self.payload, **changes}).status_code, 400)
        self.user.refresh_from_db()
        self.assertTrue(self.user.is_active)
        preview = csrf.post(self.path, {
            **self.credentials, 'stage': 'preview', 'csrfmiddlewaretoken': csrf.cookies['csrftoken'].value,
        }, HTTP_ORIGIN='http://testserver')
        self.assertContains(preview, 'Voer je wachtwoord opnieuw in')
        response = csrf.post(self.path, csrf_payload, HTTP_ORIGIN='http://testserver')
        self.assertContains(response, 'Je appaccount is verwijderd.')
        self.user.refresh_from_db()
        self.assertFalse(self.user.is_active)

    def test_last_leader_and_website_cleanup_remain_explicit(self):
        group = models.StudyGroup.objects.create(name='Fictional last-led group', language='en')
        models.Membership.objects.create(group=group, user=self.user, leader=True)
        models.QuestionSubmission.objects.create(
            user=self.user, step_id=1, text='Fictional question', language='en', submitter_name='Fictional person',
        )
        self.assertEqual(self.client.post(self.path, self.payload).status_code, 409)
        response = self.client.post(self.path, {**self.payload, 'close_last_groups': True})
        self.assertEqual(response.status_code, 202)
        self.assertContains(response, 'Je appaccount is verwijderd.', status_code=202)
        self.assertEqual(models.WebsiteErasureJob.objects.filter(completed_at__isnull=True).count(), 1)
        group.refresh_from_db()
        self.assertIsNotNone(group.closed_at)
