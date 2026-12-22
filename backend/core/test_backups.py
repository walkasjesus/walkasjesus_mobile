import sqlite3
import tempfile
from pathlib import Path

from django.contrib.auth import get_user_model
from django.contrib.sessions.models import Session
from django.db import transaction
from django.test import TransactionTestCase, override_settings
from django.utils import timezone
from rest_framework.authtoken.models import Token
from rest_framework.test import APIClient

from core import models
from core.backups import DevelopmentBackupError, create_development_backup, restore_development_backup
from core.privacy_actions import account_identity, privacy_event
from core.privacy_journal import PrivacyJournal
from core.tests import accept_terms, initialize_test_privacy


@override_settings(DEBUG=True)
class DevelopmentBackupTests(TransactionTestCase):
    def setUp(self):
        initialize_test_privacy(self)
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.directory = Path(directory.name)
        users = get_user_model()
        self.author = users.objects.create_user(username='fictional-erased-author', first_name='Fictional Author')
        self.reader = users.objects.create_user(username='fictional-preserved-reader', first_name='Fictional Reader')
        accept_terms(self.author, self.reader)
        self.group = models.StudyGroup.objects.create(name='Fictional restore group', language='en', discoverable=True)
        models.Membership.objects.create(group=self.group, user=self.author, leader=True)
        models.Membership.objects.create(group=self.group, user=self.reader, leader=True)
        self.conversation = models.PrivateConversation.objects.create(participant_a=self.author, participant_b=self.reader)
        self.message = models.PrivateMessage.objects.create(conversation=self.conversation, user=self.author, text='Fictional erased text')
        models.PrivateMessageEdit.objects.create(message=self.message, text='Fictional erased version')
        models.PrivateMessageImage.objects.create(message=self.message, data=b'fictional-erased-image')
        self.preserved = models.PrivateMessage.objects.create(
            conversation=self.conversation, user=self.reader, text='Fictional preserved text', reply_to=self.message,
        )
        self.forced = models.PrivateMessage.objects.create(conversation=self.conversation, user=self.reader, text='Fictional forced erasure')
        models.AccountContact.objects.create(user=self.author, phone='+31 6 00000000')
        Token.objects.create(user=self.author)
        Token.objects.create(user=self.reader)
        Session.objects.create(session_key='fictional-session', session_data='', expire_date=timezone.now())
        self.backup = self.directory / 'before-erasure.wajbackup'

    def test_old_encrypted_backup_replays_account_and_content_erasure_and_group_closure(self):
        original_instance = models.SyncState.objects.get(pk=1).instance
        create_development_backup(self.backup)
        self.assertNotIn(b'Fictional erased text', self.backup.read_bytes())
        self.assertEqual(self.backup.stat().st_mode & 0o077, 0)
        with PrivacyJournal() as journal:
            with transaction.atomic():
                journal.append(privacy_event(
                    'account', account_id=str(account_identity(self.author).storage_id),
                    mode='wipe', close_groups=[], submissions=[],
                ))
                journal.append(privacy_event(
                    'content', source_kind='private', source_id=str(self.forced.storage_id),
                    actor=str(account_identity(self.reader).storage_id),
                ))
                journal.append(privacy_event('group', group_id=str(self.group.storage_id)))
                journal.apply_pending()
        destination = self.directory / 'restored.sqlite3'
        restore_development_backup(self.backup, destination)
        restored = sqlite3.connect(destination)
        self.addCleanup(restored.close)
        self.assertEqual(restored.execute('SELECT is_active, email, first_name FROM auth_user WHERE id = ?', (self.author.pk,)).fetchone(), (0, '', ''))
        self.assertEqual(restored.execute('SELECT text, reply_to_id FROM core_privatemessage').fetchall(), [('Fictional preserved text', None)])
        self.assertEqual(restored.execute('SELECT COUNT(*) FROM core_privatemessageedit').fetchone()[0], 0)
        self.assertEqual(restored.execute('SELECT COUNT(*) FROM core_privatemessageimage').fetchone()[0], 0)
        self.assertEqual(restored.execute('SELECT COUNT(*) FROM core_accountcontact').fetchone()[0], 0)
        self.assertEqual(restored.execute('SELECT COUNT(*) FROM authtoken_token').fetchone()[0], 0)
        self.assertEqual(restored.execute('SELECT COUNT(*) FROM django_session').fetchone()[0], 0)
        state = restored.execute('SELECT instance, journal_position FROM core_syncstate WHERE id = 1').fetchone()
        self.assertNotEqual(state[0], original_instance.hex)
        self.assertEqual(state[1], 3)
        self.assertEqual(restored.execute('SELECT COUNT(*) FROM core_membership WHERE ended_at IS NULL').fetchone()[0], 0)
        self.assertEqual(restored.execute('SELECT discoverable, open_for_members FROM core_studygroup').fetchone(), (0, 0))
        self.assertEqual(restored.execute('PRAGMA foreign_key_check').fetchall(), [])
        self.assertEqual(restored.execute('PRAGMA integrity_check').fetchall(), [('ok',)])
        self.assertTrue(models.PrivateMessage.objects.filter(pk=self.preserved.pk).exists())
        self.assertEqual(models.SyncState.objects.get(pk=1).instance, original_instance)

    def test_restore_refuses_existing_destinations_and_invalid_backups_without_touching_them(self):
        create_development_backup(self.backup)
        existing = self.directory / 'existing.sqlite3'
        existing.write_bytes(b'fictional-existing-data')
        with self.assertRaises(DevelopmentBackupError):
            restore_development_backup(self.backup, existing)
        self.assertEqual(existing.read_bytes(), b'fictional-existing-data')
        invalid = self.directory / 'invalid.wajbackup'
        invalid.write_bytes(b'not-an-authenticated-development-backup')
        destination = self.directory / 'never-created.sqlite3'
        with self.assertRaises(DevelopmentBackupError):
            restore_development_backup(invalid, destination)
        self.assertFalse(destination.exists())
        with self.assertRaises(DevelopmentBackupError):
            create_development_backup(self.backup)

    def test_recorded_but_uncommitted_erasure_is_reconciled_before_authentication(self):
        client = APIClient()
        token = Token.objects.get(user=self.author)
        client.credentials(HTTP_AUTHORIZATION=f'Token {token.key}')
        self.assertEqual(client.get('/api/v1/sync/').status_code, 200)
        with PrivacyJournal() as journal:
            journal.append(privacy_event(
                'account', account_id=str(account_identity(self.author).storage_id),
                mode='wipe', close_groups=[], submissions=[],
            ))
        self.assertTrue(get_user_model().objects.get(pk=self.author.pk).is_active)
        self.assertEqual(client.get('/api/v1/sync/').status_code, 401)
        self.assertFalse(get_user_model().objects.get(pk=self.author.pk).is_active)
        self.assertFalse(models.PrivateMessage.objects.filter(pk=self.message.pk).exists())
