import json
from unittest.mock import patch
from urllib.error import HTTPError, URLError

from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from core.models import AccountMediaPreferences, TermsAcceptance
from core.tests import accept_terms


class MusicPreferencesTests(TestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user(username='music-example')
        accept_terms(self.user)
        self.client = APIClient()

    @override_settings(MOBILE_REVIEW_WEBSITE_URL='http://127.0.0.1:8000', DEBUG=True)
    @patch('core.spotify.build_opener')
    def test_website_redirect_is_explicit_without_logging_redirect_target(self, opener):
        opener.return_value.open.side_effect = HTTPError(
            'https://provider.invalid/?private=hidden', 301, 'Moved', {}, None)
        with self.assertLogs('core.spotify', level='WARNING') as logs:
            response = self.client.get('/api/v1/steps/1/songs/')
        self.assertEqual(response.status_code, 503)
        self.assertIn('HTTP 301', ' '.join(logs.output))
        self.assertNotIn('hidden', ' '.join(logs.output))

    def test_preference_persists_privately_without_spotify_configuration(self):
        path = '/api/v1/accounts/media-preferences/'
        self.assertEqual(self.client.get(path).status_code, 401)
        self.client.force_authenticate(self.user)
        response = self.client.get(path)
        self.assertEqual(response.data, {'song_provider': 'youtube', 'spotify_embed_allowed': True})
        self.assertIn('no-store', response['Cache-Control'])
        with patch('core.spotify.build_opener') as network:
            response = self.client.patch(path, {'song_provider': 'spotify'}, format='json')
        network.assert_not_called()
        self.assertEqual(response.status_code, 200)
        self.assertEqual(AccountMediaPreferences.objects.get(user=self.user).song_provider, 'spotify')
        self.assertEqual(self.client.get(path).data['song_provider'], 'spotify')
        for data in ({'song_provider': 'other'}, {'song_provider': None}, {'user': self.user.pk}, []):
            self.assertEqual(self.client.patch(path, data, format='json').status_code, 400)
        other = get_user_model().objects.create_user(username='music-other')
        accept_terms(other)
        self.client.force_authenticate(other)
        self.assertEqual(self.client.get(path).data['song_provider'], 'youtube')
        TermsAcceptance.objects.filter(user=other).delete()
        self.assertEqual(self.client.get(path).status_code, 403)
        self.assertEqual(self.client.patch(path, {'song_provider': 'spotify'}, format='json').status_code, 403)

    @override_settings(MOBILE_REVIEW_WEBSITE_URL='http://127.0.0.1:8000', DEBUG=True)
    @patch('core.spotify.build_opener')
    def test_mobile_reads_public_links_without_sending_app_credentials(self, opener):
        path = '/api/v1/steps/1/songs/'
        document = {'language': 'en', 'songs': [{'url': 'https://youtu.be/M7lc1UVf-VE', 'title': 'Example', 'author': 'Artist',
                              'status': 'matched', 'spotify_url': 'https://open.spotify.com/track/' + '1' * 22}],
                    'podcasts': [{'url': 'https://youtu.be/jNQXAC9IVRw', 'title': 'Episode', 'author': 'Show',
                                  'status': 'matched', 'spotify_url': 'https://open.spotify.com/episode/' + '2' * 22}],
                    'playlist_url': None, 'pending': False, 'sync_error': False,
                    'private': 'must not be forwarded'}
        result = opener.return_value.open.return_value.__enter__.return_value
        result.read.return_value = json.dumps(document).encode()
        response = self.client.get(path)
        self.assertEqual(response.status_code, 200)
        self.assertIn('no-store', response['Cache-Control'])
        self.assertNotIn('private', response.data)
        self.assertEqual(response.data['podcasts'], document['podcasts'])
        request = opener.return_value.open.call_args.args[0]
        self.assertEqual(request.full_url, 'http://127.0.0.1:8000/api/mobile/v1/steps/1/songs/?language=en')
        self.assertIsNone(request.get_header('Authorization'))
        self.assertIsNone(request.get_header('Cookie'))
        for invalid in (
            {**document, 'language': 'nl'},
            {key: value for key, value in document.items() if key != 'language'},
            {**document, 'playlist_url': 'https://example.invalid/playlist'},
            {**document, 'songs': [{**document['songs'][0], 'status': []}]},
            {**document, 'songs': [{key: value for key, value in document['songs'][0].items() if key != 'spotify_url'}]},
            {**document, 'podcasts': None},
            {**document, 'podcasts': [{**document['podcasts'][0], 'spotify_url': document['songs'][0]['spotify_url']}]},
        ):
            result.read.return_value = json.dumps(invalid).encode()
            self.assertEqual(self.client.get(path).status_code, 503)
        result.read.return_value = json.dumps({key: value for key, value in document.items() if key != 'podcasts'}).encode()
        self.assertEqual(self.client.get(path).data['podcasts'], [])
        result.read.return_value = json.dumps({**document, 'language': 'nl'}).encode()
        self.assertEqual(self.client.get(path, {'language': 'nl'}).data['language'], 'nl')
        self.assertTrue(opener.return_value.open.call_args.args[0].full_url.endswith('?language=nl'))
        opener.reset_mock()
        self.assertEqual(self.client.get(path, {'language': 'xx'}).status_code, 400)
        opener.return_value.open.assert_not_called()
        opener.return_value.open.side_effect = URLError('fictional outage')
        self.assertEqual(self.client.get(path).status_code, 503)
