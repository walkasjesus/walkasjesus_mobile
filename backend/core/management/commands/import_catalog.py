import json
from pathlib import Path

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from core.catalog import validate_catalog
from core.models import ActiveCatalog


class Command(BaseCommand):
    help = 'Validate and activate a complete versioned step catalog.'

    def add_arguments(self, parser):
        parser.add_argument('path', type=Path)

    def handle(self, *args, **options):
        try:
            with options['path'].open(encoding='utf-8') as source:
                document = validate_catalog(json.load(source))
        except (OSError, UnicodeError, ValueError) as error:
            raise CommandError(f'Cannot import catalog: {error}') from error
        with transaction.atomic():
            ActiveCatalog.objects.update_or_create(
                pk=1, defaults={'revision': document['revision'], 'document': document}
            )
        self.stdout.write(self.style.SUCCESS(f'Activated catalog {document["revision"]}.'))
