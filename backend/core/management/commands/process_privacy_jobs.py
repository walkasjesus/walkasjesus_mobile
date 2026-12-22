import time

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from core.models import WebsiteErasureJob
from core.privacy_jobs import process_website_erasure
from core.privacy_journal import PrivacyJournal, PrivacyJournalError


class Command(BaseCommand):
    help = 'Reconcile recorded erasures and retry website submitter cleanup; development only.'

    def add_arguments(self, parser):
        parser.add_argument('--limit', type=int, default=100)
        parser.add_argument('--watch', type=int, default=0, metavar='SECONDS')
        parser.add_argument('--recheck-completed', action='store_true', help='Reapply cleanup after a website database restore.')

    def handle(self, *args, **options):
        if not 1 <= options['limit'] <= 1000 or not 0 <= options['watch'] <= 3600:
            raise CommandError('Use a limit from 1 to 1000 and a watch interval from 0 to 3600 seconds.')
        if options['watch'] and options['recheck_completed']:
            raise CommandError('Completed-job rechecks are a one-off recovery operation.')
        while True:
            try:
                with PrivacyJournal() as journal:
                    with transaction.atomic():
                        applied = journal.apply_pending()
            except PrivacyJournalError as error:
                raise CommandError(str(error)) from error
            jobs = WebsiteErasureJob.objects.order_by('id')
            if not options['recheck_completed']:
                jobs = jobs.filter(completed_at__isnull=True)
            processed = failed = 0
            for job in jobs[:options['limit']]:
                processed += 1
                if not process_website_erasure(job):
                    failed += 1
            self.stdout.write(f'Reconciled {applied} privacy events; processed {processed} website jobs; {failed} still pending.')
            if not options['watch']:
                if failed:
                    raise CommandError('Website cleanup remains pending; check service configuration and retry.')
                return
            time.sleep(options['watch'])
