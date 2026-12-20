from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from core.catalog import validate_catalog
from core.models import ActiveCatalog


class Command(BaseCommand):
    help = 'Create fictional step data in the development database.'

    def handle(self, *args, **options):
        from django.conf import settings
        if not settings.DEBUG:
            raise CommandError('Demo data can only be created with DEBUG enabled.')
        document = {
            'schema_version': 1,
            'revision': 'fictional-development-data',
            'steps': [
                {
                    'id': number,
                    'translations': {
                        'en': {'title': f'Example step {number}', 'fallback': False},
                        'nl': {'title': f'Voorbeeldstap {number}', 'fallback': False},
                    },
                    'references': [], 'questions': [], 'media': [],
                    'urls': {
                        'en': f'https://example.org/en/steps/{number}',
                        'nl': f'https://example.org/nl/steps/{number}',
                    },
                }
                for number in range(1, 78)
            ],
        }
        validate_catalog(document)
        with transaction.atomic():
            if ActiveCatalog.objects.filter(pk=1).exists():
                raise CommandError('An active catalog already exists; it will not be overwritten.')
            ActiveCatalog.objects.create(pk=1, revision=document['revision'], document=document)
        self.stdout.write(self.style.WARNING('Activated fictional development catalog.'))
