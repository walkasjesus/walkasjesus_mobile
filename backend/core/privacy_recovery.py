import logging
from pathlib import Path

from django.conf import settings
from django.db import transaction
from django.http import JsonResponse

from core.models import SyncState
from core.privacy_journal import PrivacyJournal, PrivacyJournalError


logger = logging.getLogger(__name__)


class PrivacyRecoveryMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response
        self.last_seen = None

    def __call__(self, request):
        state = SyncState.objects.filter(pk=1).first()
        if state is not None and state.journal_id is not None:
            try:
                metadata = (Path(settings.PRIVACY_GUARD_DIR) / 'journal.fernet').stat()
                signature = (state.journal_id, metadata.st_mtime_ns, metadata.st_size, state.journal_position)
                if signature != self.last_seen:
                    with PrivacyJournal() as journal:
                        with transaction.atomic():
                            journal.apply_pending()
                        self.last_seen = (*signature[:3], len(journal.document['events']))
            except (PrivacyJournalError, OSError):
                logger.error('Request rejected: development recovery storage is unavailable or invalid.')
                response = JsonResponse({'detail': 'Development recovery storage must be repaired before data can be served.'}, status=503)
                response['Cache-Control'] = 'private, no-store'
                return response
        return self.get_response(request)
