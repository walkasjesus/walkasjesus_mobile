import uuid

from django.contrib.sessions.models import Session
from django.core.management.base import BaseCommand, CommandError
from django.db import connection, transaction
from rest_framework.authtoken.models import Token

from core.backups import development_only
from core.models import SyncState
from core.privacy_journal import PrivacyJournal, PrivacyJournalError


class Command(BaseCommand):
    help = 'Internal development restore step: apply erasures, invalidate sessions and compact the isolated copy.'

    def add_arguments(self, parser):
        parser.add_argument('--confirmed', action='store_true')

    def handle(self, *args, **options):
        if not options['confirmed']:
            raise CommandError('Explicit restore confirmation is required.')
        development_only()
        try:
            with PrivacyJournal() as journal:
                with transaction.atomic():
                    journal.apply_pending()
                    Token.objects.all().delete()
                    Session.objects.all().delete()
                    SyncState.objects.filter(pk=1).update(instance=uuid.uuid4())
                with connection.cursor() as cursor:
                    violations = cursor.execute('PRAGMA foreign_key_check').fetchall()
                    integrity = cursor.execute('PRAGMA integrity_check').fetchall()
                    if violations or integrity != [('ok',)]:
                        raise CommandError('The restored SQLite database failed its integrity checks.')
                    cursor.execute('VACUUM')
        except PrivacyJournalError as error:
            raise CommandError(str(error)) from error
        self.stdout.write('Restored database reconciled and checked.')
