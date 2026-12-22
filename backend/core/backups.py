import json
import os
from pathlib import Path
import sqlite3
import subprocess
import sys

from cryptography.fernet import InvalidToken
from django.conf import settings
from django.db import connection, transaction
from django.utils import timezone

from core.privacy_journal import PrivacyJournal


PREFIX = b'WALKASJESUS-DEVELOPMENT-BACKUP-1\n'
MAX_DATABASE_BYTES = 128 * 1024 * 1024
MAX_ENCRYPTED_BYTES = MAX_DATABASE_BYTES * 2 + 4096


class DevelopmentBackupError(Exception):
    pass


def development_only():
    if not settings.DEBUG or connection.vendor != 'sqlite':
        raise DevelopmentBackupError('This recovery tool supports development SQLite databases only.')
    if connection.in_atomic_block:
        raise DevelopmentBackupError('Run recovery outside an existing database transaction.')


def create_development_backup(destination):
    development_only()
    destination = Path(destination).resolve()
    if destination.suffix != '.wajbackup':
        raise DevelopmentBackupError('Use the .wajbackup extension for encrypted development backups.')
    if destination.exists():
        raise DevelopmentBackupError('Existing backup files are never replaced.')
    with PrivacyJournal() as journal:
        with transaction.atomic():
            journal.apply_pending()
        connection.ensure_connection()
        with connection.cursor() as cursor:
            pages = cursor.execute('PRAGMA page_count').fetchone()[0]
            page_size = cursor.execute('PRAGMA page_size').fetchone()[0]
        if pages * page_size > MAX_DATABASE_BYTES:
            raise DevelopmentBackupError('The development database exceeds the 128 MiB backup limit.')
        snapshot = sqlite3.connect(':memory:')
        try:
            connection.connection.backup(snapshot)
            snapshot.execute('VACUUM')
            document = snapshot.serialize()
        finally:
            snapshot.close()
        metadata = {'format': 1, 'journal_id': str(journal.id), 'created_at': timezone.now().isoformat()}
        encrypted = journal.cipher.encrypt(PREFIX + json.dumps(metadata).encode('utf-8') + b'\n' + document)
        descriptor = os.open(destination, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        try:
            with os.fdopen(descriptor, 'wb') as stream:
                stream.write(encrypted)
                stream.flush()
                os.fsync(stream.fileno())
        except OSError:
            destination.unlink(missing_ok=True)
            raise


def restore_development_backup(source, destination):
    development_only()
    source, destination = Path(source).resolve(), Path(destination).resolve()
    current_name = str(connection.settings_dict['NAME'])
    if destination.exists() or destination == Path(current_name).resolve():
        raise DevelopmentBackupError('Restore only to a new, isolated database path; the current database is never overwritten.')
    if destination.suffix != '.sqlite3':
        raise DevelopmentBackupError('Use a new .sqlite3 destination.')
    with PrivacyJournal() as journal:
        journal.check_database()
        if destination.is_relative_to(journal.directory):
            raise DevelopmentBackupError('Do not restore a database inside recovery-key storage.')
        with source.open('rb') as stream:
            encrypted = stream.read(MAX_ENCRYPTED_BYTES + 1)
        if len(encrypted) > MAX_ENCRYPTED_BYTES:
            raise DevelopmentBackupError('The encrypted development backup is too large.')
        try:
            plaintext = journal.cipher.decrypt(encrypted)
        except InvalidToken as error:
            raise DevelopmentBackupError('The backup cannot be authenticated with this recovery key.') from error
        if not plaintext.startswith(PREFIX):
            raise DevelopmentBackupError('Unsupported development backup format.')
        metadata_bytes, separator, database = plaintext[len(PREFIX):].partition(b'\n')
        try:
            metadata = json.loads(metadata_bytes)
            if (not separator or not isinstance(metadata, dict) or metadata.get('format') != 1 or
                    metadata.get('journal_id') != str(journal.id)):
                raise ValueError('Mismatched recovery journal.')
        except (ValueError, TypeError) as error:
            raise DevelopmentBackupError('Invalid or mismatched backup metadata.') from error
        if not database.startswith(b'SQLite format 3\x00') or len(database) > MAX_DATABASE_BYTES:
            raise DevelopmentBackupError('The backup does not contain a supported SQLite database.')
        descriptor = os.open(destination, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        try:
            with os.fdopen(descriptor, 'wb') as stream:
                stream.write(database)
                stream.flush()
                os.fsync(stream.fileno())
        except OSError:
            destination.unlink(missing_ok=True)
            raise
    environment = {
        **os.environ, 'MOBILE_DATABASE_PATH': str(destination),
        'MOBILE_PRIVACY_GUARD_DIR': str(settings.PRIVACY_GUARD_DIR),
        'DJANGO_DEBUG': '1',
    }
    try:
        for arguments in (('migrate', '--noinput'), ('finalize_privacy_restore', '--confirmed')):
            result = subprocess.run(
                [sys.executable, str(settings.BASE_DIR / 'manage.py'), *arguments],
                cwd=settings.BASE_DIR, env=environment, capture_output=True, text=True, timeout=120,
            )
            if result.returncode:
                raise DevelopmentBackupError(
                    f'The isolated restore failed during {arguments[0]} (exit {result.returncode}); the current database was not changed.'
                )
    except (DevelopmentBackupError, subprocess.TimeoutExpired, OSError):
        for path in (destination, Path(f'{destination}-journal'), Path(f'{destination}-wal'), Path(f'{destination}-shm')):
            path.unlink(missing_ok=True)
        raise
