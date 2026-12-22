import fcntl
import json
import os
from pathlib import Path
import stat
import tempfile
import uuid

from cryptography.fernet import Fernet, InvalidToken
from django.conf import settings


class PrivacyJournalError(Exception):
    pass


def atomic_private_write(path, data):
    temporary = None
    try:
        with tempfile.NamedTemporaryFile(dir=path.parent, prefix='.privacy-', delete=False) as stream:
            temporary = Path(stream.name)
            stream.write(data)
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(temporary, path)
        directory = os.open(path.parent, os.O_RDONLY)
        try:
            os.fsync(directory)
        finally:
            os.close(directory)
    finally:
        if temporary is not None and temporary.exists():
            temporary.unlink()


class PrivacyJournal:
    """Keep erasures outside database snapshots; commit the journal before erasing."""

    def __init__(self, directory=None):
        self.directory = Path(directory or settings.PRIVACY_GUARD_DIR).resolve()
        self.lock = None

    def __enter__(self):
        try:
            if not self.directory.is_dir() or self.directory.stat().st_mode & 0o077:
                raise PrivacyJournalError('Initialize a private development recovery directory first.')
            lock_path = self.directory / 'journal.lock'
            descriptor = os.open(lock_path, os.O_RDWR | os.O_CREAT | os.O_NOFOLLOW, 0o600)
            self.lock = os.fdopen(descriptor, 'a+b')
            fcntl.flock(self.lock.fileno(), fcntl.LOCK_EX)
            for name in ('recovery.key', 'journal.fernet'):
                path = self.directory / name
                metadata = path.stat()
                if path.is_symlink() or not stat.S_ISREG(metadata.st_mode) or metadata.st_mode & 0o077:
                    raise PrivacyJournalError('Recovery files must be private, regular files.')
            self.cipher = Fernet((self.directory / 'recovery.key').read_bytes())
            self.document = json.loads(self.cipher.decrypt((self.directory / 'journal.fernet').read_bytes()))
            if (not isinstance(self.document, dict) or set(self.document) != {'format', 'journal_id', 'events'} or
                    self.document['format'] != 1 or not isinstance(self.document['events'], list)):
                raise PrivacyJournalError('Invalid development recovery journal.')
            self.id = uuid.UUID(self.document['journal_id'])
            return self
        except (OSError, InvalidToken, ValueError, TypeError) as error:
            self.__exit__(None, None, None)
            raise PrivacyJournalError('Development recovery journal is unavailable or invalid.') from error
        except PrivacyJournalError:
            self.__exit__(None, None, None)
            raise

    def __exit__(self, *args):
        if self.lock is not None:
            fcntl.flock(self.lock.fileno(), fcntl.LOCK_UN)
            self.lock.close()
            self.lock = None

    def check_database(self):
        from core.models import SyncState

        state, _ = SyncState.objects.get_or_create(pk=1)
        if state.journal_id != self.id or state.journal_position > len(self.document['events']):
            raise PrivacyJournalError('The database and recovery journal do not match.')

    def append(self, event):
        self.check_database()
        self.document['events'].append(event)
        try:
            atomic_private_write(
                self.directory / 'journal.fernet',
                self.cipher.encrypt(json.dumps(self.document, separators=(',', ':')).encode('utf-8')),
            )
        except OSError as error:
            raise PrivacyJournalError('The erasure could not be recorded durably.') from error

    def apply_pending(self):
        from core.models import SyncState
        from core.privacy_actions import apply_event

        self.check_database()
        state = SyncState.objects.select_for_update().get(pk=1)
        pending = self.document['events'][state.journal_position:]
        for event in pending:
            apply_event(event)
        if pending:
            state.journal_position = len(self.document['events'])
            state.save(update_fields=['journal_position'])
        return len(pending)


def initialize_journal(directory=None):
    from core.models import SyncState

    path = Path(directory or settings.PRIVACY_GUARD_DIR).resolve()
    state, _ = SyncState.objects.get_or_create(pk=1)
    if state.journal_id is not None:
        with PrivacyJournal(path) as journal:
            journal.check_database()
            return journal.id
    path.mkdir(mode=0o700, parents=True, exist_ok=True)
    if any(path.iterdir()) or path.stat().st_mode & 0o077:
        raise PrivacyJournalError('Use an empty, private recovery directory; existing files are never replaced.')
    key = Fernet.generate_key()
    journal_id = uuid.uuid4()
    document = {'format': 1, 'journal_id': str(journal_id), 'events': []}
    atomic_private_write(path / 'recovery.key', key)
    atomic_private_write(path / 'journal.fernet', Fernet(key).encrypt(json.dumps(document).encode('utf-8')))
    state.journal_id = journal_id
    state.save(update_fields=['journal_id'])
    return journal_id
