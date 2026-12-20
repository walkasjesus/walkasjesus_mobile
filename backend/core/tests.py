import io
import json
import tempfile
from pathlib import Path

from django.core.management import CommandError, call_command
from django.test import TestCase

from core.models import ActiveCatalog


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
        ):
            with self.subTest(field=field), tempfile.TemporaryDirectory() as directory:
                document = catalog()
                document['steps'][0][field] = value
                path = Path(directory) / 'invalid.json'
                path.write_text(json.dumps(document), encoding='utf-8')
                with self.assertRaises(CommandError):
                    call_command('import_catalog', path, stdout=io.StringIO())
                self.assertEqual(ActiveCatalog.objects.get(pk=1).revision, 'old')
