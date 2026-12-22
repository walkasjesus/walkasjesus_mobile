from django.core.management.base import BaseCommand, CommandError

from core.backups import DevelopmentBackupError, restore_development_backup
from core.privacy_journal import PrivacyJournalError


class Command(BaseCommand):
    help = 'Restore to a new, isolated development database, replay erasures and invalidate old sessions.'

    def add_arguments(self, parser):
        parser.add_argument('source')
        parser.add_argument('destination')
        parser.add_argument('--confirmed', action='store_true')

    def handle(self, *args, **options):
        if not options['confirmed']:
            raise CommandError('Explicit --confirmed is required. The current database is never replaced.')
        try:
            restore_development_backup(options['source'], options['destination'])
        except (DevelopmentBackupError, PrivacyJournalError, OSError) as error:
            raise CommandError(str(error)) from error
        self.stdout.write(self.style.SUCCESS(
            'Isolated development restore verified; old sessions are invalid. The current database was not changed. '
            'Check pending website cleanup before using the restored database.',
        ))
