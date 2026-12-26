import io
import json
from unittest.mock import patch

from django.test import TestCase, override_settings
from django.core.cache import cache

from core.models import ActiveCatalog
from core.tests import catalog


@override_settings(INSTAGRAM_GRAPH_VERSION='v27.0')
class InstagramEmbedTests(TestCase):
    def setUp(self):
        cache.clear()
        document = catalog()
        document['steps'][0]['media'].append({
            'url': 'https://www.instagram.com/reels/DhQNtYFN9iV?tracking=1',
            'title': 'Reel', 'type': 'shorts', 'language': 'en',
        })
        ActiveCatalog.objects.create(pk=1, revision='test', document=document)
        self.endpoint = '/api/v1/media/instagram/DhQNtYFN9iV/'

    @patch('core.instagram.build_opener')
    def test_public_catalog_allowlist_and_isolated_html(self, opener):
        html = ('<blockquote class="instagram-media" data-instgrm-permalink="https://www.instagram.com/reel/DhQNtYFN9iV/"></blockquote>'
                '<script>alert("untrusted")</script>')
        opener.return_value.open.return_value.__enter__.return_value = io.BytesIO(json.dumps({'html': html}).encode())
        response = self.client.get(self.endpoint)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response['Cache-Control'], 'no-store')
        self.assertNotIn('untrusted', response.json()['html'])
        self.assertNotIn('test-secret', response.content.decode())
        self.assertEqual(self.client.get('/api/v1/media/instagram/unknown/').status_code, 404)
        self.assertEqual(self.client.get(self.endpoint).status_code, 200)
        self.assertEqual(opener.return_value.open.call_count, 1)
        self.assertNotIn('access_token', opener.return_value.open.call_args.args[0].full_url)

    @override_settings(INSTAGRAM_GRAPH_VERSION='invalid')
    @patch('core.instagram.build_opener')
    def test_invalid_version_is_explicit(self, opener):
        self.assertEqual(self.client.get(self.endpoint).status_code, 503)
        opener.assert_not_called()

    @patch('core.instagram.cache.add', return_value=False)
    @patch('core.instagram.build_opener')
    def test_budget_exhaustion_does_not_contact_meta(self, opener, _add):
        self.assertEqual(self.client.get(self.endpoint).status_code, 503)
        opener.assert_not_called()

    @patch('core.instagram.build_opener')
    def test_private_endpoint_requires_account_and_never_uses_public_catalog(self, opener):
        response = self.client.get('/api/v1/groups/1/treatments/1/group-media/1/instagram/')
        self.assertIn(response.status_code, (401, 403))
        opener.assert_not_called()
