import io
import json
from unittest.mock import patch
from urllib.error import HTTPError, URLError

from django.core.cache import cache
from django.test import TestCase, override_settings

from core.models import ActiveCatalog
from core.tests import catalog
from core.youtube import youtube_video_id


VIDEO_ID = 'M7lc1UVf-VE'


class YouTubePreviewTests(TestCase):
    def setUp(self):
        cache.clear()
        document = catalog()
        document['steps'][0]['media'].append({
            'url': f'https://www.youtube.com/watch?v={VIDEO_ID}',
            'title': 'Video', 'type': 'video', 'language': 'en',
        })
        ActiveCatalog.objects.create(pk=1, revision='test', document=document)
        self.url = f'/api/v1/media/youtube/{VIDEO_ID}/'

    def test_video_url_rejects_lookalikes(self):
        self.assertEqual(youtube_video_id(f'https://youtu.be/{VIDEO_ID}'), VIDEO_ID)
        self.assertIsNone(youtube_video_id(f'https://youtube.com@evil.example/watch?v={VIDEO_ID}'))
        self.assertIsNone(youtube_video_id(f'https://youtube.com.evil.example/watch?v={VIDEO_ID}'))

    @override_settings(YOUTUBE_API_KEY='test-key')
    @patch('core.youtube.urlopen')
    def test_preview_uses_catalog_allowlist_and_caches(self, open_url):
        payload = {'items': [{'id': VIDEO_ID, 'snippet': {
            'title': 'Example', 'thumbnails': {
                'medium': {'url': f'https://i.ytimg.com/vi/{VIDEO_ID}/mqdefault.jpg'},
            },
        }}]}
        open_url.return_value.__enter__.return_value = io.BytesIO(json.dumps(payload).encode())
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()['title'], 'Example')
        self.assertEqual(self.client.get(self.url).status_code, 200)
        self.assertEqual(open_url.call_count, 1)
        self.assertEqual(self.client.get('/api/v1/media/youtube/aaaaaaaaaaa/').status_code, 404)
        self.assertEqual(open_url.call_count, 1)

    @override_settings(YOUTUBE_API_KEY='')
    def test_missing_key_is_explicit(self):
        self.assertEqual(self.client.get(self.url).status_code, 503)

    @override_settings(YOUTUBE_API_KEY='test-key')
    @patch('core.youtube.urlopen', side_effect=URLError('network unavailable'))
    def test_failed_request_is_explicit_and_does_not_log_key(self, _open_url):
        with self.assertLogs('core.youtube', level='WARNING') as logs:
            response = self.client.get(self.url)
        self.assertEqual(response.status_code, 503)
        self.assertNotIn('test-key', ' '.join(logs.output))

    @override_settings(YOUTUBE_API_KEY='test-key')
    @patch('core.youtube.urlopen', side_effect=HTTPError('https://provider.invalid/?key=test-key', 403, 'Forbidden', {}, None))
    def test_http_failure_reports_status_without_provider_url_or_key(self, _open_url):
        with self.assertLogs('core.youtube', level='WARNING') as logs:
            self.assertEqual(self.client.get(self.url).status_code, 503)
        self.assertIn('HTTP 403', ' '.join(logs.output))
        self.assertNotIn('test-key', ' '.join(logs.output))

    @override_settings(YOUTUBE_API_KEY='test-key')
    @patch('core.youtube.urlopen')
    def test_rejects_untrusted_thumbnail(self, open_url):
        payload = {'items': [{'id': VIDEO_ID, 'snippet': {
            'title': 'Example', 'thumbnails': {'default': {'url': 'https://evil.example/x'}},
        }}]}
        open_url.return_value.__enter__.return_value = io.BytesIO(json.dumps(payload).encode())
        self.assertEqual(self.client.get(self.url).status_code, 503)
