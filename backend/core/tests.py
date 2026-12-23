import io
import json
import tempfile
from pathlib import Path

from django.core.management import CommandError, call_command
from django.test import TestCase, override_settings

from core.models import ActiveCatalog
from core.models import TermsAcceptance
from core.terms import CURRENT_TERMS


def accept_terms(*users):
    TermsAcceptance.objects.bulk_create([
        TermsAcceptance(user=user, version=CURRENT_TERMS, language='en') for user in users
    ])


def initialize_test_privacy(test):
    from core.privacy_journal import initialize_journal

    directory = tempfile.TemporaryDirectory()
    test.addCleanup(directory.cleanup)
    configuration = override_settings(PRIVACY_GUARD_DIR=directory.name)
    configuration.enable()
    test.addCleanup(configuration.disable)
    initialize_journal()
    return Path(directory.name)


def catalog():
    return {
        'schema_version': 1,
        'revision': 'test-1',
        'steps': [
            {
                'id': number,
                'translations': {
                    'en': {'title': f'Step {number}', 'fallback': False},
                    'nl': {'title': f'Stap {number}', 'fallback': False},
                },
                'references': [], 'questions': [], 'media': [],
                'urls': {'en': f'https://example.org/en/{number}', 'nl': f'https://example.org/nl/{number}'},
            }
            for number in range(1, 78)
        ],
    }


class CatalogTests(TestCase):
    def test_development_cors_allows_configured_origin_only(self):
        origin = 'http://localhost:8081'
        preflight = self.client.options(
            '/api/v1/accounts/register/',
            HTTP_ORIGIN=origin,
            HTTP_ACCESS_CONTROL_REQUEST_METHOD='POST',
            HTTP_ACCESS_CONTROL_REQUEST_HEADERS='content-type',
        )
        self.assertEqual(preflight.status_code, 204)
        self.assertEqual(preflight['Access-Control-Allow-Origin'], origin)
        self.assertIn('Content-Type', preflight['Access-Control-Allow-Headers'])
        self.assertIn('PUT', preflight['Access-Control-Allow-Methods'])
        response = self.client.get('/api/v1/catalog/', HTTP_ORIGIN=origin)
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response['Access-Control-Allow-Origin'], origin)
        forbidden = self.client.get('/api/v1/catalog/', HTTP_ORIGIN='https://untrusted.example')
        self.assertNotIn('Access-Control-Allow-Origin', forbidden)
        self.assertNotIn('Access-Control-Allow-Origin', self.client.get('/admin/', HTTP_ORIGIN=origin))

    def test_import_and_public_endpoint(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'catalog.json'
            document = catalog()
            path.write_text(json.dumps(document), encoding='utf-8')
            self.assertEqual(self.client.get('/api/v1/catalog/').status_code, 503)
            call_command('import_catalog', path, stdout=io.StringIO())
            response = self.client.get('/api/v1/catalog/')
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json(), document)

    def test_invalid_import_keeps_previous_catalog(self):
        ActiveCatalog.objects.create(pk=1, revision='old', document=catalog())
        invalid = catalog()
        invalid['steps'][-1]['id'] = 1
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'catalog.json'
            path.write_text(json.dumps(invalid), encoding='utf-8')
            with self.assertRaises(CommandError):
                call_command('import_catalog', path, stdout=io.StringIO())
        self.assertEqual(ActiveCatalog.objects.get(pk=1).revision, 'old')

    def test_demo_catalog_does_not_replace_existing_catalog(self):
        ActiveCatalog.objects.create(pk=1, revision='old', document=catalog())
        with self.assertRaises(CommandError):
            call_command('create_demo_catalog', stdout=io.StringIO())
        self.assertEqual(ActiveCatalog.objects.get(pk=1).revision, 'old')

    def test_invalid_nested_content_cannot_replace_catalog(self):
        ActiveCatalog.objects.create(pk=1, revision='old', document=catalog())
        for field, value in (
            ('questions', [{'en': {'text': 'Question', 'fallback': False}}]),
            ('references', ['not structured']),
            ('media', [{'url': 'javascript:alert(1)', 'title': 'x', 'type': 'video', 'language': 'en'}]),
            ('media', [{'url': 'https://example.org/song', 'title': 'x', 'type': 'song', 'language': 'en', 'author': None}]),
            ('drawing', {'url': 'https://example.org/image.jpg', 'author': ''}),
            ('drawing', {'url': 'javascript:alert(1)', 'author': 'Jenske Visser'}),
        ):
            with self.subTest(field=field), tempfile.TemporaryDirectory() as directory:
                document = catalog()
                document['steps'][0][field] = value
                path = Path(directory) / 'invalid.json'
                path.write_text(json.dumps(document), encoding='utf-8')
                with self.assertRaises(CommandError):
                    call_command('import_catalog', path, stdout=io.StringIO())
                self.assertEqual(ActiveCatalog.objects.get(pk=1).revision, 'old')

    def test_passage_extensions_are_validated_without_rejecting_old_catalogs(self):
        from core.catalog import validate_catalog

        document = catalog()
        validate_catalog(document)
        document['steps'][0]['references'] = [{
            'kind': 'primary',
            'display': {language: {'text': 'Matthew 1:1', 'fallback': False} for language in ('en', 'nl')},
            'source': {'book': 'Matthew', 'start_chapter': 1, 'start_verse': 1, 'end_chapter': 1, 'end_verse': 1},
            'passages': {'asv': '1:1 text', 'openvertaling': '1:1 tekst',
                         'openvertaling-parafrase': None, 'statenvertaling': '1:1 tekst'},
        }]
        validate_catalog(document)
        document['steps'][0]['references'][0]['passages']['kjv'] = 'restricted'
        with self.assertRaises(ValueError):
            validate_catalog(document)
        del document['steps'][0]['references'][0]['passages']['kjv']
        document['steps'][0]['references'][0]['source']['end_verse'] = 0
        with self.assertRaises(ValueError):
            validate_catalog(document)

    def test_media_identity_is_optional_but_must_be_unique_and_canonical(self):
        from core.catalog import validate_catalog

        document = catalog()
        medium = {'id': '12345678-1234-5678-9234-567812345678', 'title': 'Example',
                  'type': 'song', 'language': 'en', 'url': 'https://example.org/song'}
        document['steps'][0]['media'] = [medium]
        validate_catalog(document)
        document['steps'][0]['media'].append(dict(medium))
        with self.assertRaises(ValueError):
            validate_catalog(document)
        document['steps'][0]['media'] = [dict(medium, id='invalid')]
        with self.assertRaises(ValueError):
            validate_catalog(document)
