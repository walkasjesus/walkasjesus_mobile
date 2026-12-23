from io import StringIO
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.management import CommandError, call_command
from django.db import transaction
from django.test import TestCase
from django.utils import timezone
from rest_framework.authtoken.models import Token
from rest_framework.test import APIClient

from core import models
from core.group_step_media import ReviewUnavailable
from core.privacy_actions import account_identity, privacy_event
from core.privacy_journal import PrivacyJournal
from core.tests import accept_terms, catalog, initialize_test_privacy


class PrivacyWorkflowTests(TestCase):
    def setUp(self):
        self.directory = initialize_test_privacy(self)
        users = get_user_model()
        self.author = users.objects.create_user(username='fictional-author', password='Fictional-test-password-781!')
        self.reader = users.objects.create_user(username='fictional-reader')
        self.admin = users.objects.create_user(username='fictional-administrator', is_superuser=True, is_staff=True)
        self.outsider = users.objects.create_user(username='fictional-outsider')
        accept_terms(self.author, self.reader, self.admin, self.outsider)
        self.group = models.StudyGroup.objects.create(name='Fictional group', language='en', discoverable=True)
        self.membership = models.Membership.objects.create(group=self.group, user=self.author, leader=True)
        models.Membership.objects.create(group=self.group, user=self.reader, leader=True)
        version = models.StepVersion.objects.create(step_id=1, catalog_revision='test', content=catalog()['steps'][0])
        self.treatment = models.GroupTreatment.objects.create(group=self.group, version=version)
        self.channel = models.GroupConversation.objects.create(group=self.group, step_id=1)
        self.message = models.ConversationMessage.objects.create(conversation=self.channel, user=self.author, text='Original selected text')
        models.ConversationMessageEdit.objects.create(message=self.message, text='Edited selected text')
        models.ConversationMessageImage.objects.create(message=self.message, data=b'fictional-image')
        self.reply = models.ConversationMessage.objects.create(
            conversation=self.channel, user=self.reader, text='An independent reply', reply_to=self.message,
        )
        self.private = models.PrivateConversation.objects.create(participant_a=self.author, participant_b=self.reader)
        self.private_message = models.PrivateMessage.objects.create(conversation=self.private, user=self.author, text='Private selected text')
        models.PrivateMessageEdit.objects.create(message=self.private_message, text='Edited private text')
        models.PrivateMessageImage.objects.create(message=self.private_message, data=b'fictional-private-image')
        self.other_message = models.PrivateMessage.objects.create(
            conversation=self.private, user=self.reader, text='Not selected', reply_to=self.private_message,
        )
        self.media_message = models.MediaMessage.objects.create(
            group=self.group, step_id=1, user=self.author, kind='question', text='A fictional group question',
        )
        models.MediaMessageEdit.objects.create(message=self.media_message, text='Edited group question')
        models.PersonalPreparation.objects.create(treatment=self.treatment, user=self.author, notes='Fictional private notes')
        models.AccountContact.objects.create(user=self.author, phone='+31 6 00000000')
        models.AccountMediaPreferences.objects.create(user=self.author, song_provider='spotify')
        models.AccountEmail.objects.create(user=self.author, normalized_email='fictional@example.invalid')
        models.AccountAppearance.objects.create(user=self.author, image=b'fictional-avatar')
        self.client = APIClient()
        self.client.force_authenticate(self.author)
        self.deletion = '/api/v1/accounts/deletion/'
        self.payload = {'password': 'Fictional-test-password-781!', 'mode': 'wipe', 'confirmed': True}
        self.private_path = f'/api/v1/private-conversations/{self.private.pk}/messages/'
        self.channel_path = f'/api/v1/groups/{self.group.pk}/conversations/{self.channel.pk}/messages/'

    def report(self, kind, source):
        response = self.client.post('/api/v1/reports/', {
            'kind': kind, 'id': source.pk, 'reason': 'privacy', 'confirmed': True,
            'explanation': 'Please review this selected contribution.',
        }, format='json')
        self.assertIn(response.status_code, (200, 201), response.data)
        return response.data['id']

    def test_erasure_requires_password_confirmation_and_explicit_last_group_closure(self):
        for changes in ({'password': 'incorrect'}, {'confirmed': False}):
            self.assertEqual(self.client.post(self.deletion, {**self.payload, **changes}, format='json').status_code, 400)
        models.Membership.objects.filter(group=self.group, user=self.reader).update(leader=False)
        summary = self.client.get(self.deletion)
        self.assertEqual(summary.data['last_led_groups'], [{'id': self.group.pk, 'name': self.group.name}])
        self.assertEqual(self.client.post(self.deletion, self.payload, format='json').status_code, 409)
        self.assertTrue(models.ConversationMessage.objects.filter(pk=self.message.pk).exists())
        response = self.client.post(self.deletion, {**self.payload, 'close_last_groups': True}, format='json')
        self.assertEqual(response.status_code, 200, response.data)
        self.group.refresh_from_db()
        self.assertIsNotNone(self.group.closed_at)
        self.assertFalse(self.group.discoverable)
        self.assertFalse(models.Membership.objects.filter(group=self.group, ended_at__isnull=True).exists())

    def test_account_wipe_removes_versions_images_replies_contacts_and_tokens_but_not_others(self):
        token = Token.objects.create(user=self.author)
        self.client.force_authenticate(self.reader)
        report_id = self.report('private', self.private_message)
        self.client.force_authenticate(self.author)
        response = self.client.post(self.deletion, self.payload, format='json')
        self.assertEqual(response.status_code, 200, response.data)
        self.assertFalse(models.ConversationMessage.objects.filter(user=self.author).exists())
        self.assertFalse(models.ConversationMessageEdit.objects.exists())
        self.assertFalse(models.ConversationMessageImage.objects.exists())
        self.assertFalse(models.PrivateMessage.objects.filter(user=self.author).exists())
        self.assertFalse(models.PrivateMessageEdit.objects.exists())
        self.assertFalse(models.PrivateMessageImage.objects.exists())
        self.assertFalse(models.MediaMessage.objects.filter(user=self.author).exists())
        self.assertFalse(models.MediaMessageEdit.objects.exists())
        self.assertFalse(models.PersonalPreparation.objects.filter(user=self.author).exists())
        self.assertFalse(models.AccountContact.objects.filter(user=self.author).exists())
        self.assertFalse(models.AccountMediaPreferences.objects.filter(user=self.author).exists())
        self.assertFalse(models.AccountEmail.objects.filter(user=self.author).exists())
        self.assertFalse(models.AccountAppearance.objects.filter(user=self.author).exists())
        self.assertFalse(Token.objects.filter(key=token.key).exists())
        self.reply.refresh_from_db()
        self.other_message.refresh_from_db()
        self.assertIsNone(self.reply.reply_to_id)
        self.assertIsNone(self.other_message.reply_to_id)
        self.assertEqual(self.other_message.text, 'Not selected')
        report = models.ContentReport.objects.get(pk=report_id)
        self.assertEqual((report.text, report.image, report.explanation), ('', None, ''))
        self.author.refresh_from_db()
        self.assertFalse(self.author.is_active)
        self.assertFalse(self.author.has_usable_password())
        self.assertEqual((self.author.first_name, self.author.email), ('', ''))
        self.client.force_authenticate(self.reader)
        self.assertFalse(self.client.get(self.private_path).data['can_write'])
        self.assertEqual(self.client.post(self.private_path + 'search/', {'q': 'Edited private'}, format='json').data['messages'], [])
        self.assertEqual(self.client.get(self.private_path + f'{self.private_message.pk}/image/').status_code, 404)

    def test_retain_choice_removes_identity_and_notes_without_destroying_conversation(self):
        self.author.first_name = 'Fictional Author'
        self.author.save(update_fields=['first_name'])
        response = self.client.post(self.deletion, {**self.payload, 'mode': 'retain'}, format='json')
        self.assertEqual(response.status_code, 200, response.data)
        self.assertTrue(models.PrivateMessage.objects.filter(pk=self.private_message.pk).exists())
        self.assertFalse(models.PersonalPreparation.objects.filter(user=self.author).exists())
        self.client.force_authenticate(self.reader)
        page = self.client.get(self.private_path).data
        message = next(item for item in page['messages'] if item['id'] == self.private_message.pk)
        self.assertEqual(message['text'], 'Edited private text')
        self.assertEqual(message['name'], '')
        self.assertFalse(page['can_write'])
        self.assertEqual(self.client.post(self.private_path, {'text': 'Cannot contact a deleted account'}, format='json').status_code, 403)

    def test_blocking_is_bidirectional_private_only_and_suppresses_unread(self):
        before = self.client.get('/api/v1/sync/').data['generation']
        self.assertEqual(self.client.post('/api/v1/accounts/blocks/', {'user_id': self.reader.pk}, format='json').status_code, 200)
        self.assertEqual(self.client.get(f'/api/v1/accounts/blocks/?user_id={self.reader.pk}').data['blocks'][0]['user_id'], self.reader.pk)
        self.assertEqual(self.client.get(f'/api/v1/accounts/blocks/?user_id={self.outsider.pk}').data['blocks'], [])
        self.assertEqual(self.client.get('/api/v1/accounts/blocks/?user_id=invalid').status_code, 400)
        self.assertNotEqual(self.client.get('/api/v1/sync/').data['generation'], before)
        self.assertEqual(self.client.post('/api/v1/accounts/blocks/', {'user_id': self.reader.pk}, format='json').status_code, 200)
        self.assertEqual(models.UserBlock.objects.count(), 1)
        for user in (self.author, self.reader):
            self.client.force_authenticate(user)
            self.assertFalse(self.client.get(self.private_path).data['can_write'])
            self.assertEqual(self.client.post(self.private_path, {'text': 'Unavailable'}, format='json').status_code, 403)
            self.assertEqual(self.client.put(self.private_path, {'id': self.private_message.pk, 'emoji': '👍'}, format='json').status_code, 403)
            self.assertEqual(self.client.get('/api/v1/private-conversations/').data[0]['unread'], 0)
            target = self.reader if user == self.author else self.author
            self.assertEqual(self.client.post('/api/v1/private-conversations/', {'user_id': target.pk}, format='json').status_code, 404)
            self.assertEqual(self.client.post(self.channel_path, {'text': 'Shared group remains usable'}, format='json').status_code, 201)
        self.client.force_authenticate(self.author)
        self.assertEqual(self.client.delete(self.private_path, {'id': self.private_message.pk}, format='json').status_code, 204)
        self.assertEqual(self.client.delete(f'/api/v1/accounts/blocks/{self.reader.pk}/').status_code, 204)
        self.assertTrue(self.client.get(self.private_path).data['can_write'])
        self.assertEqual(self.client.post(self.private_path, {'text': 'Available again'}, format='json').status_code, 201)

    def test_reporting_shares_only_selected_version_and_grants_no_general_admin_access(self):
        self.client.force_authenticate(self.reader)
        report_id = self.report('private', self.private_message)
        self.assertEqual(self.report('private', self.private_message), report_id)
        self.client.force_authenticate(self.outsider)
        denied = self.client.post('/api/v1/reports/', {
            'kind': 'private', 'id': self.private_message.pk, 'reason': 'privacy', 'confirmed': True,
        }, format='json')
        self.assertEqual(denied.status_code, 404)
        self.assertEqual(self.client.get('/api/v1/admin/reports/').status_code, 403)
        self.client.force_authenticate(self.admin)
        self.assertEqual(self.client.get(self.private_path).status_code, 404)
        report = self.client.get(f'/api/v1/admin/reports/{report_id}/').data
        self.assertEqual(report['text'], 'Edited private text')
        self.assertNotIn('Not selected', str(report))
        self.assertNotIn('reporter', report)
        self.assertNotIn('author', report)
        self.assertEqual(self.client.post(f'/api/v1/admin/reports/{report_id}/', {
            'action': 'erase', 'confirmed': True,
        }, format='json').status_code, 204)
        self.assertFalse(models.PrivateMessage.objects.filter(pk=self.private_message.pk).exists())
        self.assertFalse(models.PrivateMessageEdit.objects.exists())
        self.assertFalse(models.PrivateMessageImage.objects.exists())
        self.assertTrue(models.PrivateMessage.objects.filter(pk=self.other_message.pk).exists())
        report = self.client.get(f'/api/v1/admin/reports/{report_id}/').data
        self.assertEqual((report['status'], report['text'], report['image']), ('removed', '', None))

    def test_group_closure_is_leader_only_and_preserves_read_only_archive(self):
        self.client.force_authenticate(self.outsider)
        path = f'/api/v1/groups/{self.group.pk}/close/'
        self.assertEqual(self.client.post(path, {'confirmed': True}, format='json').status_code, 404)
        self.client.force_authenticate(self.author)
        self.assertEqual(self.client.post(path, {'confirmed': True}, format='json').status_code, 204)
        self.client.force_authenticate(self.reader)
        self.assertEqual(self.client.get(self.channel_path).status_code, 200)
        self.assertFalse(self.client.get(self.channel_path).data['can_write'])
        self.assertEqual(self.client.post(self.channel_path, {'text': 'No more writes'}, format='json').status_code, 403)
        groups = self.client.get('/api/v1/groups/').data
        self.assertEqual(groups['discoverable'], [])
        self.assertEqual(groups['mine'], [])

    def test_invalid_recovery_storage_fails_closed_without_deleting_data(self):
        (self.directory / 'journal.fernet').write_bytes(b'not-a-valid-encrypted-journal')
        with self.assertLogs('core', level='ERROR'):
            response = self.client.post(self.deletion, self.payload, format='json')
        self.assertEqual(response.status_code, 503)
        self.author.refresh_from_db()
        self.assertTrue(self.author.is_active)
        self.assertTrue(models.PrivateMessage.objects.filter(pk=self.private_message.pk).exists())

    def test_recorded_erasure_survives_database_rollback_and_replays_once(self):
        event = privacy_event(
            'content', source_kind='channel', source_id=str(self.message.storage_id),
            actor=str(account_identity(self.admin).storage_id),
        )
        with self.assertRaises(RuntimeError):
            with PrivacyJournal() as journal:
                with transaction.atomic():
                    journal.append(event)
                    journal.apply_pending()
                    raise RuntimeError('Fictional interrupted database transaction')
        self.assertTrue(models.ConversationMessage.objects.filter(pk=self.message.pk).exists())
        with PrivacyJournal() as journal:
            with transaction.atomic():
                self.assertEqual(journal.apply_pending(), 1)
        self.assertFalse(models.ConversationMessage.objects.filter(pk=self.message.pk).exists())
        state = models.SyncState.objects.get(pk=1).revision
        with PrivacyJournal() as journal:
            with transaction.atomic():
                self.assertEqual(journal.apply_pending(), 0)
        self.assertEqual(models.SyncState.objects.get(pk=1).revision, state)

    def test_website_cleanup_is_durable_explicit_and_retryable_without_sending_personal_fields(self):
        submission = models.QuestionSubmission.objects.create(
            user=self.author, step_id=1, text='Fictional reviewed question?', language='en',
            submitter_name='Fictional private name', status='pending',
        )
        response = self.client.post(self.deletion, self.payload, format='json')
        self.assertEqual(response.status_code, 202)
        self.assertEqual(response.data['pending_website_erasures'], 1)
        self.assertFalse(models.QuestionSubmission.objects.filter(pk=submission.pk).exists())
        job = models.WebsiteErasureJob.objects.get(submission_id=submission.submission_id)
        self.assertIsNone(job.completed_at)
        with patch('core.privacy_jobs.review_request', side_effect=ReviewUnavailable('Fictional outage')):
            with self.assertLogs('core.privacy_jobs', level='WARNING'):
                with self.assertRaises(CommandError):
                    call_command('process_privacy_jobs', stdout=StringIO())
        job.refresh_from_db()
        self.assertEqual((job.attempts, job.last_error, job.completed_at), (1, 'review_unavailable', None))
        with patch('core.privacy_jobs.review_request', return_value={'submitter_erased': True}) as remote:
            call_command('process_privacy_jobs', stdout=StringIO())
            remote.assert_called_once_with(f'question-review/{submission.submission_id}/erase-submitter/', 'POST', {})
        job.refresh_from_db()
        self.assertIsNotNone(job.completed_at)
        self.assertEqual((job.attempts, job.last_error), (2, ''))
        with patch('core.privacy_jobs.review_request') as remote:
            call_command('process_privacy_jobs', stdout=StringIO())
            remote.assert_not_called()
