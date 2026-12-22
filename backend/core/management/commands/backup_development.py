from django.core.management.base import BaseCommand, CommandError

from core.backups import DevelopmentBackupError, create_development_backup
from core.privacy_journal import PrivacyJournalError


class Command(BaseCommand):
    help = 'Create an encrypted development SQLite backup; never include recovery storage in it.'

    def add_arguments(self, parser):
        parser.add_argument('destination')

    def handle(self, *args, **options):
        try:
            create_development_backup(options['destination'])
        except (DevelopmentBackupError, PrivacyJournalError, OSError) as error:
            raise CommandError(str(error)) from error
        self.stdout.write(self.style.SUCCESS('Encrypted development backup created. Store the recovery key and current erasure journal separately.'))
