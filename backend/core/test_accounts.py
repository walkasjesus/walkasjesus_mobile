import base64
import io
from datetime import timedelta
from urllib.parse import parse_qs, urlsplit
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core import mail
from django.core.handlers.wsgi import get_script_name
from django.core.management import call_command
from django.test import TestCase, override_settings
from django.urls import get_script_prefix, set_script_prefix
from django.utils import timezone
from rest_framework.test import APIClient
from PIL import Image

from core.models import AccountEmail, ActiveCatalog, RegistrationChallenge
from core.tests import accept_terms, catalog
from core.terms import CURRENT_TERMS, TERMS
from core.models import TermsAcceptance


@override_settings(MAILERS={'default': {'BACKEND': 'django.core.mail.backends.locmem.EmailBackend'}})
class AccountWorkflowTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.email = 'person@example.com'
        self.password = 'Correct-horse-battery-41!'

    def register(self):
        challenge = self.client.get('/api/v1/accounts/registration-challenge/').data
        return self.client.post('/api/v1/accounts/register/', {
            'name': 'Example Person', 'email': self.email.upper(), 'password': self.password,
            'terms_version': CURRENT_TERMS, 'terms_accepted': True,
            'challenge_id': challenge['id'], 'challenge_answer': challenge['left'] + challenge['right'],
        }, format='json')

    def link_data(self):
        link = mail.outbox[-1].body.strip().splitlines()[-1]
        parsed = urlsplit(link)
        query = parse_qs(parsed.fragment or parsed.query)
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

    def test_confirmation_expiry_and_cleanup_preserve_other_accounts(self):
        self.assertEqual(self.register().status_code, 202)
        pending = AccountEmail.objects.get(normalized_email=self.email)
        self.assertIsNotNone(pending.confirmation_deadline)
        link = self.link_data()
        users = get_user_model()
        legacy = users.objects.create_user(username='legacy', is_active=False)
        AccountEmail.objects.create(user=legacy, normalized_email='legacy@example.com')
        active = users.objects.create_user(username='active', is_active=True)
        AccountEmail.objects.create(user=active, normalized_email='active@example.com',
                                    confirmation_deadline=timezone.now() - timedelta(seconds=1))
        staff = users.objects.create_user(username='staff', is_active=False, is_staff=True)
        AccountEmail.objects.create(user=staff, normalized_email='staff@example.com',
                                    confirmation_deadline=timezone.now() - timedelta(seconds=1))
        call_command('purge_unconfirmed_accounts', stdout=io.StringIO())
        self.assertTrue(users.objects.filter(pk=pending.user_id).exists())
        pending.confirmation_deadline = timezone.now() - timedelta(seconds=1)
        pending.save(update_fields=['confirmation_deadline'])
        with patch('core.accounts.timezone.now', return_value=pending.confirmation_deadline):
            self.assertEqual(self.client.post('/api/v1/accounts/confirm/', link, format='json').status_code, 400)
        self.assertEqual(self.client.post('/api/v1/accounts/resend-confirmation/', {
            'email': self.email,
        }, format='json').status_code, 202)
        self.assertEqual(len(mail.outbox), 1)
        call_command('purge_unconfirmed_accounts', stdout=io.StringIO())
        self.assertFalse(users.objects.filter(pk=pending.user_id).exists())
        self.assertTrue(users.objects.filter(pk=legacy.pk).exists())
        self.assertTrue(users.objects.filter(pk=active.pk).exists())
        self.assertTrue(users.objects.filter(pk=staff.pk).exists())
        self.assertEqual(self.register().status_code, 202)

    def test_confirmation_clears_the_deadline(self):
        self.register()
        self.assertEqual(self.confirm().status_code, 204)
        self.assertIsNone(AccountEmail.objects.get(normalized_email=self.email).confirmation_deadline)

    def test_confirmation_email_is_clickable_and_does_not_expose_token_in_request_url(self):
        self.register()
        email = mail.outbox[-1]
        link = email.body.strip().splitlines()[-1]
        parsed = urlsplit(link)
        self.assertEqual(parsed.path, '/account/confirm/')
        self.assertEqual(parsed.query, '')
        self.assertIn('77 steps', email.body)
        self.assertIn('<a href=', email.alternatives[0].content)
        response = self.client.get(parsed.path)
        self.assertEqual(response.status_code, 200)
        self.assertIn('no-store', response['Cache-Control'])
        self.assertEqual(response['Referrer-Policy'], 'no-referrer')
        self.assertFalse(AccountEmail.objects.get(normalized_email=self.email).user.is_active)

    @override_settings(FORCE_SCRIPT_NAME='/mobile', SECURE_PROXY_SSL_HEADER=('HTTP_X_FORWARDED_PROTO', 'https'))
    def test_confirmation_behind_prefix_stripping_proxy(self):
        self.addCleanup(set_script_prefix, get_script_prefix())
        set_script_prefix(get_script_name({'SCRIPT_NAME': ''}))
        self.client.defaults['HTTP_X_FORWARDED_PROTO'] = 'https'
        self.assertEqual(self.register().status_code, 202)
        parsed = urlsplit(mail.outbox[-1].body.strip().splitlines()[-1])
        self.assertEqual(parsed.scheme, 'https')
        self.assertEqual(parsed.path, '/mobile/account/confirm/')
        self.assertEqual(parsed.query, '')
        self.assertIn('token', parse_qs(parsed.fragment))
        response = self.client.get(parsed.path.removeprefix('/mobile'))
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "fetch('/mobile/api/v1/accounts/confirm/'")
        self.assertIn('no-store', response['Cache-Control'])
        self.assertEqual(self.confirm().status_code, 204)
        self.assertEqual(self.login().status_code, 200)

    @patch('core.accounts.country_for_request')
    def test_ip_language_default_is_public_and_not_cached(self, country):
        for code, expected in (('NL', 'nl'), ('GB', None), (None, None)):
            country.return_value = code
            response = self.client.get('/api/v1/accounts/language/')
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.data, {'language': expected})
            self.assertIn('no-store', response['Cache-Control'])

    def test_registration_challenge_is_required_expires_and_is_single_use(self):
        response = self.client.get('/api/v1/accounts/registration-challenge/')
        self.assertIn('no-store', response['Cache-Control'])
        challenge = response.data
        data = {
            'name': 'Example Person', 'email': self.email, 'password': self.password,
            'terms_version': CURRENT_TERMS, 'terms_accepted': True,
            'challenge_id': challenge['id'], 'challenge_answer': challenge['left'] + challenge['right'],
        }
        self.assertEqual(self.client.post('/api/v1/accounts/register/', {
            **data, 'challenge_answer': 0,
        }, format='json').status_code, 400)
        self.assertEqual(self.client.post('/api/v1/accounts/register/', data, format='json').status_code, 400)
        self.assertFalse(get_user_model().objects.exists())
        response = self.client.get('/api/v1/accounts/registration-challenge/').data
        challenge = RegistrationChallenge.objects.get(pk=response['id'])
        challenge.expires_at = timezone.now() - timedelta(seconds=1)
        challenge.save(update_fields=['expires_at'])
        self.assertEqual(self.client.post('/api/v1/accounts/register/', {
            **data, 'challenge_id': str(challenge.pk), 'challenge_answer': response['left'] + response['right'],
        }, format='json').status_code, 400)
        self.assertFalse(get_user_model().objects.exists())
        response = self.client.get('/api/v1/accounts/registration-challenge/').data
        data.update(challenge_id=response['id'], challenge_answer=response['left'] + response['right'])
        self.assertEqual(self.client.post('/api/v1/accounts/register/', data, format='json').status_code, 202)
        self.assertEqual(self.client.post('/api/v1/accounts/register/', data, format='json').status_code, 400)

    def test_cleanup_removes_only_expired_challenges(self):
        expired = RegistrationChallenge.objects.create(answer=2, expires_at=timezone.now() - timedelta(seconds=1))
        current = RegistrationChallenge.objects.create(answer=4, expires_at=timezone.now() + timedelta(minutes=5))
        call_command('purge_unconfirmed_accounts', stdout=io.StringIO())
        self.assertFalse(RegistrationChallenge.objects.filter(pk=expired.pk).exists())
        self.assertTrue(RegistrationChallenge.objects.filter(pk=current.pk).exists())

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

    def test_onboarding_is_private_persistent_and_acknowledged(self):
        url = '/api/v1/accounts/onboarding/'
        self.assertEqual(self.client.get(url).status_code, 401)
        self.register()
        self.confirm()
        token = self.login().data['token']
        self.client.credentials(HTTP_AUTHORIZATION='Token ' + token)
        response = self.client.get(url)
        self.assertEqual(response.data, {'pending': True})
        self.assertIn('no-store', response['Cache-Control'])
        self.assertEqual(self.client.get(url).data, {'pending': True})
        self.assertEqual(self.client.post('/api/v1/accounts/logout/').status_code, 204)
        self.client.credentials()
        token = self.login().data['token']
        self.client.credentials(HTTP_AUTHORIZATION='Token ' + token)
        self.assertEqual(self.client.get(url).data, {'pending': True})
        self.assertEqual(self.client.post(url).status_code, 204)
        self.assertEqual(self.client.post(url).status_code, 204)
        self.assertEqual(self.client.get(url).data, {'pending': False})
        self.client.post('/api/v1/accounts/logout/')
        self.client.credentials()
        token = self.login().data['token']
        self.client.credentials(HTTP_AUTHORIZATION='Token ' + token)
        self.assertEqual(self.client.get(url).data, {'pending': False})

    def test_registration_requires_nonempty_name(self):
        for name in (None, '', '   ', 'x' * 151):
            challenge = self.client.get('/api/v1/accounts/registration-challenge/').data
            data = {
                'email': self.email, 'password': self.password, 'terms_version': CURRENT_TERMS,
                'terms_accepted': True, 'challenge_id': challenge['id'],
                'challenge_answer': challenge['left'] + challenge['right'],
            }
            if name is not None:
                data['name'] = name
            with self.subTest(name=name):
                self.assertEqual(self.client.post('/api/v1/accounts/register/', data, format='json').status_code, 400)

    def test_profile_is_private_and_name_can_be_updated(self):
        url = '/api/v1/accounts/profile/'
        self.assertEqual(self.client.get(url).status_code, 401)
        self.assertEqual(self.client.patch(url, {'name': 'Nobody'}, format='json').status_code, 401)
        self.assertEqual(self.register().status_code, 202)
        self.confirm()
        token = self.login().data['token']
        self.email = 'other@example.com'
        self.register()
        self.confirm()
        other_token = self.login().data['token']
        self.client.credentials(HTTP_AUTHORIZATION='Token ' + token)
        response = self.client.get(url)
        self.assertEqual(response.data, {'name': 'Example Person', 'email': 'person@example.com', 'phone': ''})
        self.assertEqual(response['Cache-Control'], 'private, no-store')
        self.assertEqual(self.client.patch(url, {'name': '  New Name  ', 'email': 'changed@example.com'}, format='json').data,
                         {'name': 'New Name', 'email': 'person@example.com', 'phone': ''})
        self.assertEqual(self.client.patch(url, {'name': '  '}, format='json').status_code, 400)
        get_user_model().objects.filter(email='person@example.com').update(first_name='')
        self.assertEqual(self.client.get(url).data['name'], '')
        self.assertEqual(self.client.patch(url, {'name': 'Existing User'}, format='json').data['name'], 'Existing User')
        self.client.credentials(HTTP_AUTHORIZATION='Token ' + other_token)
        self.assertEqual(self.client.get(url).data, {'name': 'Example Person', 'email': 'other@example.com', 'phone': ''})

    def test_phone_is_optional_validated_and_does_not_change_name(self):
        user = get_user_model().objects.create_user(username='phone', first_name='Example')
        self.client.force_authenticate(user)
        url = '/api/v1/accounts/profile/'
        for phone in ('abc', '123', '+1234567890123456', '<script>1234567</script>'):
            self.assertEqual(self.client.patch(url, {'phone': phone}, format='json').status_code, 400)
        response = self.client.patch(url, {'phone': '+31 6 12345678'}, format='json')
        self.assertEqual(response.data['phone'], '+31 6 12345678')
        self.assertEqual(response.data['name'], 'Example')
        self.assertEqual(self.client.get(url).data['phone'], '+31 6 12345678')
        self.assertEqual(self.client.patch(url, {'phone': ''}, format='json').data['phone'], '')

    def test_notification_preferences_are_private_default_on_and_persist(self):
        url = '/api/v1/accounts/notification-preferences/'
        self.assertEqual(self.client.get(url).status_code, 401)
        first = get_user_model().objects.create_user(username='first')
        other = get_user_model().objects.create_user(username='other')
        self.client.force_authenticate(first)
        response = self.client.get(url)
        self.assertEqual(response['Cache-Control'], 'private, no-store')
        self.assertEqual(len(response.data), 9)
        self.assertTrue(all(response.data.values()))
        self.assertEqual(self.client.patch(url, {'questions': False}, format='json').status_code, 200)
        self.assertFalse(self.client.get(url).data['questions'])
        self.assertEqual(self.client.patch(url, {'unknown': False}, format='json').status_code, 400)
        self.assertEqual(self.client.patch(url, ['invalid'], format='json').status_code, 400)
        self.client.force_authenticate(other)
        self.assertTrue(self.client.get(url).data['questions'])

    def test_avatars_are_authenticated_validated_and_account_scoped(self):
        appearance = '/api/v1/accounts/appearance/'
        avatars = '/api/v1/accounts/avatars/'
        self.assertEqual(self.client.get(appearance).status_code, 401)
        self.assertEqual(self.client.post(avatars, {'ids': [1]}, format='json').status_code, 401)
        first = get_user_model().objects.create_user(username='avatar-first', first_name='Alex')
        other = get_user_model().objects.create_user(username='avatar-other')
        accept_terms(first, other)
        self.client.force_authenticate(first)
        self.assertFalse(self.client.get(appearance).data['photo_agreed'])
        self.assertEqual(self.client.patch(appearance, {'color': 'red'}, format='json').status_code, 400)
        self.assertEqual(self.client.patch(appearance, {'photo_agreed': False}, format='json').status_code, 400)
        output = io.BytesIO()
        Image.new('RGB', (12, 8), 'red').save(output, format='PNG')
        image = base64.b64encode(output.getvalue()).decode('ascii')
        self.assertEqual(self.client.patch(appearance, {'image': image}, format='json').status_code, 200)
        self.assertTrue(self.client.patch(appearance, {'photo_agreed': True}, format='json').data['photo_agreed'])
        updated = self.client.patch(appearance, {'image': image, 'color': '#abcdef'}, format='json')
        self.assertEqual(updated.status_code, 200)
        self.assertEqual(Image.open(io.BytesIO(base64.b64decode(updated.data['image']))).size, (96, 96))
        self.client.force_authenticate(other)
        self.assertFalse(self.client.get(appearance).data['photo_agreed'])
        response = self.client.post(avatars, {'ids': [first.id, other.id]}, format='json')
        self.assertEqual(response['Cache-Control'], 'private, no-store')
        self.assertEqual({item['user_id'] for item in response.data}, {first.id, other.id})
        self.assertTrue(next(item for item in response.data if item['user_id'] == first.id)['image'])
        self.assertEqual(self.client.post(avatars, {'ids': [True]}, format='json').status_code, 400)
        self.assertEqual(self.client.post(avatars, {'ids': [2**100]}, format='json').status_code, 400)
        self.client.force_authenticate(first)
        self.assertIsNone(self.client.patch(appearance, {'image': None}, format='json').data['image'])

    def test_explicit_versioned_terms_gate_existing_users_without_reusing_photo_consent(self):
        user = get_user_model().objects.create_user(username='existing')
        from core.models import AccountAppearance
        from django.utils import timezone
        AccountAppearance.objects.create(user=user, photo_agreed_at=timezone.now())
        previous = TermsAcceptance.objects.create(user=user, version='2026-12-23-draft-8', language='en')
        self.client.force_authenticate(user)
        url = '/api/v1/accounts/terms/'
        response = self.client.get(url, HTTP_ACCEPT_LANGUAGE='nl')
        self.assertFalse(response.data['accepted'])
        self.assertEqual(response.data['title'], 'Conceptgebruiksvoorwaarden')
        for language, phrase in (('en', 'corresponding interface language'), ('nl', 'bijbehorende schermtaal')):
            document = self.client.get(url, HTTP_ACCEPT_LANGUAGE=language).data
            self.assertTrue(any(phrase in section['body'] for section in document['sections']))
            self.assertTrue(any('Instagram' in section['body'] for section in document['sections']))
        for language, age, blocking, offline in (
            ('en', '18 or over', 'only the selected contribution', 'Offline copies and synchronization'),
            ('nl', 'vanaf 18 jaar', 'uitsluitend de geselecteerde bijdrage', 'Offline kopieën en synchronisatie'),
        ):
            document = self.client.get(url, HTTP_ACCEPT_LANGUAGE=language).data
            self.assertIn(age, document['sections'][0]['body'])
            self.assertIn(blocking, document['sections'][11]['body'])
            self.assertEqual(document['sections'][10]['title'], offline)
        self.assertEqual(TERMS['2026-12-23-draft-9']['en']['sections'][11][0], 'Reporting and blocking')
        self.assertIn('Reporting contributions through the app is not available.',
                      TERMS['2026-12-26-draft-13']['en']['sections'][11][1])
        self.assertNotIn('Inactivity', [section[0] for section in TERMS['2026-12-26-draft-13']['en']['sections']])
        self.assertNotIn('18 or over', TERMS['2026-12-23-draft-9']['en']['sections'][0][1])
        self.assertEqual(self.client.get('/api/v1/calendar/').status_code, 403)
        self.assertEqual(self.client.patch('/api/v1/accounts/appearance/', {'color': '#abcdef'}, format='json').status_code, 403)
        for data in ({}, {'terms_version': CURRENT_TERMS, 'terms_accepted': False},
                     {'terms_version': 'old', 'terms_accepted': True}):
            self.assertEqual(self.client.post(url, data, format='json').status_code, 400)
        payload = {'terms_version': CURRENT_TERMS, 'terms_accepted': True}
        self.assertEqual(self.client.post(url, payload, format='json', HTTP_ACCEPT_LANGUAGE='nl').status_code, 204)
        record = TermsAcceptance.objects.get(user=user, version=CURRENT_TERMS)
        self.client.post(url, payload, format='json')
        self.assertEqual(TermsAcceptance.objects.get(user=user, version=CURRENT_TERMS).accepted_at, record.accepted_at)
        self.assertEqual(TermsAcceptance.objects.get(pk=previous.pk).accepted_at, previous.accepted_at)
        self.assertEqual(record.language, 'nl')
        self.assertTrue(self.client.get(url).data['accepted'])
        self.assertEqual(self.client.get('/api/v1/calendar/').status_code, 200)

    def test_renamed_date_picker_terms_preserve_old_version_and_require_acceptance(self):
        user = get_user_model().objects.create_user(username='previous-date-poll-terms')
        previous = TermsAcceptance.objects.create(user=user, version='2026-12-27-draft-16', language='nl')
        self.client.force_authenticate(user)
        document = self.client.get('/api/v1/accounts/terms/', HTTP_ACCEPT_LANGUAGE='nl').data
        self.assertFalse(document['accepted'])
        self.assertIn('uitkomsten van datumprikkers', document['sections'][6]['body'])
        self.assertEqual(document['sections'][-2]['title'], 'Opmerkingen bij datumprikkers')
        self.assertIn('datumprikker openstaat', document['sections'][-2]['body'])
        self.assertEqual(TERMS['2026-12-27-draft-16']['nl']['sections'][-1][0], 'Opmerkingen bij datumpolls')
        self.assertIn('polluitslagen', TERMS['2026-12-27-draft-16']['nl']['sections'][6][1])
        self.assertEqual(TERMS['2026-12-27-draft-17']['en'], TERMS['2026-12-27-draft-16']['en'])
        self.assertEqual(self.client.get('/api/v1/calendar/').status_code, 403)
        self.assertEqual(self.client.post('/api/v1/accounts/terms/', {
            'terms_version': CURRENT_TERMS, 'terms_accepted': True,
        }, format='json').status_code, 204)
        self.assertEqual(self.client.get('/api/v1/calendar/').status_code, 200)
        self.assertTrue(TermsAcceptance.objects.filter(pk=previous.pk).exists())

    def test_group_youtube_player_terms_require_new_acceptance(self):
        user = get_user_model().objects.create_user(username='previous-group-media-terms')
        previous = TermsAcceptance.objects.create(user=user, version='2026-12-27-draft-17', language='en')
        self.client.force_authenticate(user)
        url = '/api/v1/accounts/terms/'
        for language, phrase in (('en', 'YouTube Shorts in group media'), ('nl', 'YouTube Shorts bij groepsmedia')):
            document = self.client.get(url, HTTP_ACCEPT_LANGUAGE=language).data
            self.assertFalse(document['accepted'])
            self.assertEqual(document['sections'][-1]['title'], phrase)
            self.assertNotIn(phrase, [section[0] for section in TERMS['2026-12-27-draft-17'][language]['sections']])
        self.assertEqual(self.client.get('/api/v1/calendar/').status_code, 403)
        self.assertEqual(self.client.post(url, {'terms_version': CURRENT_TERMS, 'terms_accepted': True}, format='json').status_code, 204)
        self.assertEqual(self.client.get('/api/v1/calendar/').status_code, 200)
        self.assertTrue(TermsAcceptance.objects.filter(pk=previous.pk).exists())

    def test_youtube_player_identity_requires_new_acceptance(self):
        user = get_user_model().objects.create_user(username='previous-youtube-identity-terms')
        previous = TermsAcceptance.objects.create(user=user, version='2026-12-27-draft-18', language='en')
        self.client.force_authenticate(user)
        url = '/api/v1/accounts/terms/'
        for language, phrase in (('en', 'installed app identifier'), ('nl', 'identificatie van de geïnstalleerde app')):
            document = self.client.get(url, HTTP_ACCEPT_LANGUAGE=language).data
            self.assertFalse(document['accepted'])
            self.assertIn(phrase, document['sections'][-1]['body'])
            self.assertNotIn(phrase, TERMS['2026-12-27-draft-18'][language]['sections'][-1][1])
        self.assertEqual(self.client.get('/api/v1/calendar/').status_code, 403)
        self.assertEqual(self.client.post(url, {'terms_version': CURRENT_TERMS, 'terms_accepted': True}, format='json').status_code, 204)
        self.assertEqual(self.client.get('/api/v1/calendar/').status_code, 200)
        self.assertTrue(TermsAcceptance.objects.filter(pk=previous.pk).exists())

    def test_registration_requires_current_terms_before_creating_an_account(self):
        challenge = self.client.get('/api/v1/accounts/registration-challenge/').data
        data = {
            'name': 'Test', 'email': self.email, 'password': self.password,
            'challenge_id': challenge['id'], 'challenge_answer': challenge['left'] + challenge['right'],
        }
        self.assertEqual(self.client.post('/api/v1/accounts/register/', data, format='json').status_code, 400)
        self.assertEqual(get_user_model().objects.count(), 0)
        self.assertEqual(self.register().status_code, 202)
        self.assertEqual(TermsAcceptance.objects.get().version, CURRENT_TERMS)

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
