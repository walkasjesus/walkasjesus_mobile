import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from unittest.mock import patch

from django.test import RequestFactory, SimpleTestCase, TestCase, override_settings

from config import settings as config_settings
from core.kjv import _available, _client_ip
from core.models import ActiveCatalog
from core.tests import catalog


class KJVLocalSettingsTests(SimpleTestCase):
    def test_local_settings_override_environment_and_invalid_file_fails(self):
        with tempfile.TemporaryDirectory() as directory:
            config = Path(directory) / 'config'
            config.mkdir()
            (config / '__init__.py').touch()
            shutil.copyfile(config_settings.__file__, config / 'settings.py')
            environment = os.environ.copy()
            environment.update(KJV_BIBLE_PATH='env-bible', KJV_GEOIP_DATABASE='env-geo', DJANGO_DEBUG='1')
            command = [sys.executable, '-c', (
                'import json; from config import settings; '
                'print(json.dumps([settings.KJV_BIBLE_PATH, settings.KJV_GEOIP_DATABASE]))'
            )]

            def read_settings():
                return subprocess.run(command, cwd=directory, env=environment, capture_output=True, text=True)

            result = read_settings()
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertEqual(json.loads(result.stdout), ['env-bible', 'env-geo'])
            local = config / 'local_settings.py'
            local.write_text("KJV_BIBLE_PATH = 'local-bible'\nKJV_GEOIP_DATABASE = 'local-geo'\n", encoding='utf-8')
            result = read_settings()
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertEqual(json.loads(result.stdout), ['local-bible', 'local-geo'])
            local.write_text("KJV_BIBLE_PATH = 'local-bible'\n", encoding='utf-8')
            result = read_settings()
            self.assertNotEqual(result.returncode, 0)
            self.assertIn('ImportError', result.stderr)


@override_settings(KJV_BIBLE_PATH='/private/kjv.json', KJV_GEOIP_DATABASE='/private/country.mmdb')
class KJVTests(TestCase):
    def setUp(self):
        self.request = RequestFactory().get('/', REMOTE_ADDR='8.8.8.8')
        document = catalog()
        document['steps'][0]['references'] = [{
            'kind': 'primary',
            'display': {language: {'text': 'Matthew 1:1', 'fallback': False} for language in ('en', 'nl')},
            'source': {'book': 'Matthew', 'book_number': 40, 'start_chapter': 1, 'start_verse': 1,
                       'end_chapter': 1, 'end_verse': 1},
        }]
        ActiveCatalog.objects.create(pk=1, revision='test', document=document)

    @patch('core.kjv._bible_index')
    @patch('core.kjv.geoip2.database.Reader')
    def test_allowed_country_and_denied_or_unknown_country(self, reader, bible_index):
        database = reader.return_value.__enter__.return_value
        database.metadata.return_value.build_epoch = int(time.time())
        database.country.return_value.country.iso_code = 'NL'
        self.assertTrue(_available(self.request))
        database.country.return_value.country.iso_code = 'GB'
        self.assertFalse(_available(self.request))
        database.country.return_value.country.iso_code = None
        self.assertFalse(_available(self.request))
        database.country.return_value.country.iso_code = 'XX'
        self.assertFalse(_available(self.request))
        database.country.return_value.country.iso_code = 'AA'
        self.assertFalse(_available(self.request))
        database.country.return_value.country.iso_code = 'NL'
        bible_index.side_effect = OSError('missing')
        with self.assertLogs('core.kjv', level='WARNING'):
            self.assertFalse(_available(self.request))

    @patch('core.kjv.geoip2.database.Reader')
    def test_missing_and_stale_database_fail_closed(self, reader):
        database = reader.return_value.__enter__.return_value
        database.metadata.return_value.build_epoch = int(time.time()) - 31 * 86400
        with self.assertLogs('core.kjv', level='WARNING'):
            self.assertFalse(_available(self.request))
        reader.side_effect = OSError('missing')
        with self.assertLogs('core.kjv', level='WARNING'):
            self.assertFalse(_available(self.request))

    def test_forwarded_header_only_used_for_explicit_trusted_proxy(self):
        spoofed = RequestFactory().get('/', REMOTE_ADDR='8.8.8.8', HTTP_X_FORWARDED_FOR='1.1.1.1')
        self.assertEqual(_client_ip(spoofed), '8.8.8.8')
        with self.settings(KJV_TRUSTED_PROXIES=('10.0.0.1',)):
            proxy = RequestFactory().get('/', REMOTE_ADDR='10.0.0.1',
                                         HTTP_X_FORWARDED_FOR='8.8.8.8, 1.1.1.1')
            self.assertEqual(_client_ip(proxy), '1.1.1.1')
            proxy.META['HTTP_X_FORWARDED_FOR'] = '8.8.8.8, invalid'
            with self.assertLogs('core.kjv', level='WARNING'):
                self.assertIsNone(_client_ip(proxy))

    @patch('core.kjv._available', return_value=True)
    @patch('core.kjv._passages', return_value=['1:1 Example KJV'])
    def test_only_allowed_requests_receive_non_cacheable_text(self, passages, available):
        response = self.client.get('/api/v1/bible/kjv/steps/1/')
        self.assertEqual(response.json(), {'passages': ['1:1 Example KJV']})
        self.assertIn('no-store', response['Cache-Control'])
        available.return_value = False
        response = self.client.get('/api/v1/bible/kjv/steps/1/')
        self.assertEqual(response.status_code, 403)
        self.assertIn('no-store', response['Cache-Control'])
        self.assertEqual(passages.call_count, 1)

    @patch('core.kjv._available', return_value=True)
    @patch('core.kjv._passages', side_effect=OSError('missing'))
    def test_missing_text_file_returns_error(self, _passages, _available):
        with self.assertLogs('core.kjv', level='ERROR'):
            self.assertEqual(self.client.get('/api/v1/bible/kjv/steps/1/').status_code, 503)

    @patch('core.kjv._bible_index')
    def test_missing_middle_verse_is_not_returned_as_complete(self, bible_index):
        from core.kjv import _passages

        bible_index.return_value = {40: {(1, 1): 'first', (1, 3): 'third'}}
        step = {'references': [{'source': {'book_number': 40, 'start_chapter': 1,
                                            'start_verse': 1, 'end_chapter': 1, 'end_verse': 3}}]}
        self.assertEqual(_passages(step), [None])
