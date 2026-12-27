import io
import re
import zlib
from datetime import timedelta
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.test import TestCase
from django.utils import timezone
from PIL import Image
from rest_framework.test import APIClient

from core import models
from core.tests import accept_terms, catalog, initialize_test_privacy


class PersonalExportTests(TestCase):
    def setUp(self):
        initialize_test_privacy(self)
        users = get_user_model()
        self.user = users.objects.create_user(username='export-user', first_name='Fictional user')
        self.other = users.objects.create_user(username='export-other', first_name='Fictional other')
        self.outsider = users.objects.create_user(username='export-outsider')
        accept_terms(self.user, self.other, self.outsider)
        self.group = models.StudyGroup.objects.create(name='Fictional group', language='en')
        self.membership = models.Membership.objects.create(group=self.group, user=self.user)
        models.Membership.objects.create(group=self.group, user=self.other)
        version = models.StepVersion.objects.create(step_id=1, catalog_revision='test', content=catalog()['steps'][0])
        self.treatment = models.GroupTreatment.objects.create(group=self.group, version=version)
        models.PersonalPreparation.objects.create(treatment=self.treatment, user=self.user, notes='My notes')
        models.PersonalPreparation.objects.create(treatment=self.treatment, user=self.other, notes='Other private notes')
        self.channel = models.GroupConversation.objects.create(group=self.group, step_id=1)
        self.message = models.ConversationMessage.objects.create(conversation=self.channel, user=self.other, text='Original')
        self.edit = models.ConversationMessageEdit.objects.create(message=self.message, text='Visible edit')
        private = models.PrivateConversation.objects.create(participant_a=self.user, participant_b=self.other)
        models.PrivateMessage.objects.create(conversation=private, user=self.other, text='Allowed private')
        hidden = models.PrivateConversation.objects.create(participant_a=self.other, participant_b=self.outsider)
        models.PrivateMessage.objects.create(conversation=hidden, user=self.other, text='Other private conversation')
        self.client = APIClient()
        self.client.force_authenticate(self.user)
        self.url = '/api/v1/accounts/export/?type=txt&language=en'

    def test_txt_exports_only_visible_content_and_never_deleted_messages(self):
        models.ConversationMessage.objects.create(
            conversation=self.channel, user=self.other, text='Deleted content', deleted_at=timezone.now(),
        )
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response['Cache-Control'], 'private, no-store')
        text = response.content.decode()
        for value in ('My notes', 'Visible edit', 'Allowed private'):
            self.assertIn(value, text)
        for value in ('Other private notes', 'Other private conversation', 'Deleted content', 'Original'):
            self.assertNotIn(value, text)

    def test_former_member_sees_only_edit_from_membership_and_no_later_completion(self):
        ended = timezone.now()
        models.Membership.objects.filter(pk=self.membership.pk).update(ended_at=ended)
        models.GroupTreatment.objects.filter(pk=self.treatment.pk).update(completed_at=ended + timedelta(seconds=1))
        later = models.ConversationMessageEdit.objects.create(message=self.message, text='Later private edit')
        models.ConversationMessageEdit.objects.filter(pk=later.pk).update(created_at=ended + timedelta(seconds=1))
        response = self.client.get(self.url)
        text = response.content.decode()
        self.assertIn('Visible edit', text)
        self.assertNotIn('Later private edit', text)
        self.assertNotIn('Completed:', text)

    def test_former_member_export_uses_channel_name_at_departure(self):
        channel = models.GroupConversation.objects.create(group=self.group, name='Original channel', icon='chat')
        models.Membership.objects.filter(group=self.group, user=self.other).update(leader=True)
        self.client.force_authenticate(self.other)
        path = f'/api/v1/groups/{self.group.pk}/conversations/{channel.pk}/'
        self.assertEqual(self.client.patch(path, {'name': 'Visible channel'}, format='json').status_code, 200)
        models.Membership.objects.filter(pk=self.membership.pk).update(ended_at=timezone.now())
        self.assertEqual(self.client.patch(path, {'name': 'Later channel'}, format='json').status_code, 200)
        self.client.force_authenticate(self.user)
        text = self.client.get(self.url).content.decode()
        self.assertIn('Visible channel', text)
        self.assertNotIn('Later channel', text)

    def test_poll_export_contains_only_own_answers_in_current_groups(self):
        poll = models.CalendarEntry.objects.create(
            group=self.group, title='Fictional poll', location='', timezone='UTC', kind='poll', step={},
        )
        option = models.CalendarOption.objects.create(
            entry=poll, starts_at=timezone.now(), ends_at=timezone.now() + timedelta(hours=1),
        )
        models.CalendarVote.objects.create(option=option, user=self.user, answer='maybe', comment='My fictional comment')
        models.CalendarVote.objects.create(option=option, user=self.other, answer='yes', comment='Other fictional comment')
        text = self.client.get(self.url).content.decode()
        self.assertIn('Fictional poll', text)
        self.assertIn('Maybe', text)
        self.assertIn('My fictional comment', text)
        self.assertNotIn('Other fictional comment', text)
        dutch = self.client.get('/api/v1/accounts/export/?type=txt&language=nl').content.decode()
        self.assertIn('Mijn antwoorden op datumprikkers', dutch)
        models.Membership.objects.filter(pk=self.membership.pk).update(ended_at=timezone.now())
        self.assertNotIn('My fictional comment', self.client.get(self.url).content.decode())

    def test_revoked_gap_and_other_media_are_not_exported(self):
        now = timezone.now()
        models.Membership.objects.filter(pk=self.membership.pk).update(ended_at=now - timedelta(days=3))
        second = models.Membership.objects.create(group=self.group, user=self.user)
        models.Membership.objects.filter(pk=second.pk).update(started_at=now - timedelta(days=1))
        gap_message = models.ConversationMessage.objects.create(
            conversation=self.channel, user=self.other, text='Gap content',
        )
        models.ConversationMessage.objects.filter(pk=gap_message.pk).update(created_at=now - timedelta(days=2))
        grant = models.HistoryGrant.objects.create(
            group=self.group, user=self.user, started_at=now - timedelta(days=2, hours=1),
            ended_at=now - timedelta(days=1, hours=1), created_by=self.other,
        )
        models.MediaMessage.objects.create(
            group=self.group, step_id=1, media_id='not-in-snapshot', user=self.other,
            kind='comment', text='Unavailable media content',
        )
        models.MediaMessage.objects.create(
            group=self.group, step_id=1, user=self.other, kind='question', text='Allowed step question',
        )
        text = self.client.get(self.url).content.decode()
        self.assertIn('Gap content', text)
        self.assertIn('Allowed step question', text)
        self.assertNotIn('Unavailable media content', text)
        models.HistoryGrant.objects.filter(pk=grant.pk).update(revoked_at=now)
        self.assertNotIn('Gap content', self.client.get(self.url).content.decode())

    def test_pdf_embeds_visible_image_and_handles_unsupported_text_explicitly(self):
        image = io.BytesIO()
        Image.new('RGB', (2, 2), 'red').save(image, format='PNG')
        models.ConversationMessageImage.objects.create(message=self.message, data=image.getvalue())
        response = self.client.get('/api/v1/accounts/export/?type=pdf&language=en')
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.content.startswith(b'%PDF'))
        self.assertIn(b'/Subtype /Image', response.content)
        models.ConversationMessageEdit.objects.create(message=self.message, text='Unsupported \U00020000')
        response = self.client.get('/api/v1/accounts/export/?type=pdf&language=en')
        self.assertEqual(response.status_code, 422)
        self.assertEqual(response.data['code'], 'unsupported_pdf_text')
        self.assertEqual(self.client.get(self.url).status_code, 200)

    def test_pdf_accepts_simple_emoji_but_rejects_unshaped_sequences(self):
        models.ConversationMessageEdit.objects.create(message=self.message, text='Hello 👍 🙏 ❤️')
        response = self.client.get('/api/v1/accounts/export/?type=pdf&language=en')
        self.assertEqual(response.status_code, 200)
        streams = re.findall(rb'stream\r?\n(.*?)endstream', response.content, re.DOTALL)
        decoded = []
        for stream in streams:
            try:
                decoded.append(zlib.decompress(stream))
            except zlib.error:
                pass
        self.assertTrue(any(b'<D83DDC4D>' in stream for stream in decoded))
        self.assertTrue(any(b'<D83DDE4F>' in stream for stream in decoded))
        models.ConversationMessageEdit.objects.create(message=self.message, text='Family 👨\u200d👩\u200d👧')
        response = self.client.get('/api/v1/accounts/export/?type=pdf&language=en')
        self.assertEqual(response.status_code, 422)

    def test_pdf_does_not_embed_photos_from_inaccessible_or_deleted_messages(self):
        image = io.BytesIO()
        Image.new('RGB', (2, 2), 'red').save(image, format='PNG')
        deleted = models.ConversationMessage.objects.create(
            conversation=self.channel, user=self.other, text='Deleted', deleted_at=timezone.now(),
        )
        models.ConversationMessageImage.objects.create(message=deleted, data=image.getvalue())
        hidden = models.MediaMessage.objects.create(
            group=self.group, step_id=1, media_id='not-in-snapshot', user=self.other,
            kind='comment', text='Not visible',
        )
        models.MediaMessageImage.objects.create(message=hidden, data=image.getvalue())
        response = self.client.get('/api/v1/accounts/export/?type=pdf&language=en')
        self.assertEqual(response.status_code, 200)
        self.assertNotIn(b'/Subtype /Image', response.content)

    def test_limits_and_authentication_fail_closed(self):
        with patch('core.personal_export.MAX_EXPORT_BYTES', 10):
            self.assertEqual(self.client.get(self.url).status_code, 413)
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(self.url).status_code, 401)
        self.assertEqual(self.client.get('/api/v1/accounts/activity/').status_code, 401)
