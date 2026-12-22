from django.core.management.base import BaseCommand, CommandError

from core.privacy_journal import PrivacyJournalError, initialize_journal


class Command(BaseCommand):
    help = 'Initialize private, development-only recovery storage without printing its key.'

    def handle(self, *args, **options):
        try:
            initialize_journal()
        except PrivacyJournalError as error:
            raise CommandError(str(error)) from error
        self.stdout.write(self.style.SUCCESS('Development recovery storage is ready. Keep it separate from database backups.'))
