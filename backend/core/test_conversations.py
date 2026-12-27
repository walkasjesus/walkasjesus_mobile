import base64
import io

from django.contrib.auth import get_user_model
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient
from PIL import Image

from core.models import ConversationMessage, ConversationMessageImage, GroupConversation, GroupTreatment, Membership, StepVersion, StudyGroup
from core.tests import accept_terms, catalog


class ConversationTests(TestCase):
    def setUp(self):
        users = get_user_model()
        self.leader = users.objects.create_user(username='leader', first_name='Leader')
        self.member = users.objects.create_user(username='member', first_name='Member')
        self.outsider = users.objects.create_user(username='outsider')
        accept_terms(self.leader, self.member, self.outsider)
        self.group = StudyGroup.objects.create(name='Example', language='en')
        Membership.objects.create(group=self.group, user=self.leader, leader=True)
        self.period = Membership.objects.create(group=self.group, user=self.member)
        version = StepVersion.objects.create(step_id=1, catalog_revision='one', content=catalog()['steps'][0])
        GroupTreatment.objects.create(group=self.group, version=version)
        self.base = f'/api/v1/groups/{self.group.pk}/'
        self.client = APIClient()
        self.client.force_authenticate(self.leader)

    def create_channel(self):
        response = self.client.post(self.base + 'conversations/', {'name': 'Discussion'}, format='json')
        self.assertEqual(response.status_code, 201)
        return self.base + f'conversations/{response.data["id"]}/messages/'

    def test_unread_counts_and_read_status_respect_membership_history(self):
        path = self.create_channel()
        first = self.client.post(path, {'text': 'First'}, format='json').data['id']
        second = self.client.post(path, {'text': 'Second'}, format='json').data['id']
        self.client.force_authenticate(self.member)
        channel = self.client.get(self.base + 'conversations/').data['conversations'][0]
        self.assertEqual((channel['unread'], channel['first_unread']), (2, first))
        self.assertFalse(self.client.get(path).data['messages'][0]['read'])
        self.assertEqual(self.client.post(path + 'read/', {'ids': [first]}, format='json').data,
                         {'unread': 1, 'first_unread': second})
        self.assertTrue(self.client.get(path).data['messages'][0]['read'])
        self.assertEqual(self.client.post(path + 'read/', {'ids': [first]}, format='json').data['unread'], 1)
        self.period.ended_at = timezone.now()
        self.period.save(update_fields=['ended_at'])
        self.client.force_authenticate(self.leader)
        hidden = self.client.post(path, {'text': 'Outside membership'}, format='json').data['id']
        self.client.force_authenticate(self.member)
        self.assertEqual(self.client.post(path + 'read/', {'ids': [hidden]}, format='json').status_code, 403)
        Membership.objects.create(group=self.group, user=self.member)
        self.assertEqual(self.client.get(self.base + 'conversations/').data['conversations'][0]['unread'], 1)
        self.client.force_authenticate(self.outsider)
        self.assertEqual(self.client.get(self.base + 'conversations/').status_code, 403)
        self.assertEqual(self.client.post(path + 'read/', {'ids': [first]}, format='json').status_code, 403)

    def test_channels_require_leader_and_step_conversations_are_reused(self):
        path = self.create_channel()
        self.assertEqual(self.client.post(self.base + 'conversations/', {'name': 'discussion'}, format='json').status_code, 400)
        first = self.client.post(self.base + 'steps/1/conversation/')
        self.assertEqual(first.status_code, 201)
        self.client.force_authenticate(self.member)
        self.assertEqual(self.client.post(self.base + 'steps/1/conversation/').data['id'], first.data['id'])
        self.assertEqual(self.client.post(self.base + 'steps/2/conversation/').status_code, 404)
        self.assertEqual(self.client.post(self.base + 'conversations/', {'name': 'New'}, format='json').status_code, 403)
        self.client.force_authenticate(self.outsider)
        self.assertEqual(self.client.get(path).status_code, 403)

    def test_leader_can_edit_and_pin_channels_and_step_conversations(self):
        first = self.client.post(self.base + 'conversations/', {'name': 'Discussion', 'icon': 'chat'}, format='json').data
        second = self.client.post(self.base + 'conversations/', {'name': 'Prayer', 'icon': 'prayer'}, format='json').data
        step = self.client.post(self.base + 'steps/1/conversation/').data
        path = self.base + f'conversations/{first["id"]}/'
        self.assertEqual(self.client.patch(path, {'name': 'Prayer'}, format='json').status_code, 400)
        self.assertEqual(self.client.patch(path, {'name': '   '}, format='json').status_code, 400)
        self.assertEqual(self.client.patch(path, {'icon': 'invalid'}, format='json').status_code, 400)
        self.assertEqual(self.client.patch(path, {'other': True}, format='json').status_code, 400)
        changed = self.client.patch(path, {'name': 'Updated', 'icon': 'heart', 'is_pinned': True}, format='json')
        self.assertEqual(changed.status_code, 200)
        self.assertEqual((changed.data['name'], changed.data['icon'], changed.data['is_pinned']), ('Updated', 'heart', True))
        step_path = self.base + f'conversations/{step["id"]}/'
        self.assertEqual(self.client.patch(step_path, {'name': 'Cannot rename'}, format='json').status_code, 400)
        self.assertEqual(self.client.patch(step_path, {'is_pinned': True}, format='json').status_code, 200)
        self.client.force_authenticate(self.member)
        listing = self.client.get(self.base + 'conversations/').data['conversations']
        self.assertEqual([item['id'] for item in listing], [first['id'], step['id'], second['id']])
        self.assertEqual([item['is_pinned'] for item in listing], [True, True, False])
        self.assertEqual(self.client.patch(path, {'is_pinned': False}, format='json').status_code, 403)
        self.client.force_authenticate(self.outsider)
        self.assertEqual(self.client.patch(path, {'name': 'No'}, format='json').status_code, 403)
        self.client.force_authenticate(self.leader)
        self.assertEqual(self.client.patch(path, {'is_pinned': False}, format='json').status_code, 200)
        self.assertFalse(self.client.get(self.base + 'conversations/').data['conversations'][-2]['is_pinned'])

    def test_former_member_sees_channel_name_at_departure_not_later_changes(self):
        channel = self.client.post(self.base + 'conversations/', {'name': 'Original', 'icon': 'chat'}, format='json').data
        path = self.base + f'conversations/{channel["id"]}/'
        self.client.patch(path, {'name': 'Before leaving', 'icon': 'heart'}, format='json')
        self.period.ended_at = timezone.now()
        self.period.save(update_fields=['ended_at'])
        self.client.patch(path, {'name': 'After leaving', 'icon': 'prayer', 'is_pinned': True}, format='json')
        self.client.force_authenticate(self.member)
        visible = self.client.get(self.base + 'conversations/').data['conversations'][0]
        self.assertEqual((visible['name'], visible['icon'], visible['is_pinned']), ('Before leaving', 'heart', False))
        self.assertEqual(self.client.patch(path, {'is_pinned': False}, format='json').status_code, 403)
        Membership.objects.create(group=self.group, user=self.member)
        visible = self.client.get(self.base + 'conversations/').data['conversations'][0]
        self.assertEqual((visible['name'], visible['icon'], visible['is_pinned']), ('After leaving', 'prayer', True))

    def test_first_channel_edit_after_departure_preserves_original_metadata(self):
        channel = self.client.post(self.base + 'conversations/', {'name': 'Original', 'icon': 'chat'}, format='json').data
        self.period.ended_at = timezone.now()
        self.period.save(update_fields=['ended_at'])
        path = self.base + f'conversations/{channel["id"]}/'
        self.assertEqual(self.client.patch(path, {'name': 'Later', 'icon': 'heart'}, format='json').status_code, 200)
        self.client.force_authenticate(self.member)
        visible = self.client.get(self.base + 'conversations/').data['conversations'][0]
        self.assertEqual((visible['name'], visible['icon']), ('Original', 'chat'))

    def test_channel_icons_and_private_images_respect_permissions_and_history(self):
        created = self.client.post(self.base + 'conversations/', {'name': 'Prayer', 'icon': 'prayer'}, format='json')
        self.assertEqual(created.data['icon'], 'prayer')
        self.assertEqual(self.client.post(self.base + 'conversations/', {'name': 'Invalid', 'icon': 'x'}, format='json').status_code, 400)
        path = self.base + f'conversations/{created.data["id"]}/image/'
        output = io.BytesIO()
        Image.new('RGB', (2, 2), 'red').save(output, format='PNG')
        image = base64.b64encode(output.getvalue()).decode('ascii')
        self.assertEqual(self.client.put(path, {'image': image, 'rights_confirmed': False}, format='json').status_code, 400)
        self.assertEqual(self.client.put(path, {'image': 'invalid', 'rights_confirmed': True}, format='json').status_code, 400)
        self.assertEqual(self.client.put(path, {'image': image, 'rights_confirmed': True}, format='json').status_code, 204)
        self.client.force_authenticate(self.member)
        response = self.client.get(path)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response['Cache-Control'], 'private, no-store')
        self.assertEqual(Image.open(io.BytesIO(base64.b64decode(response.data['image']))).format, 'JPEG')
        self.assertIsNotNone(self.client.get(self.base + 'conversations/').data['conversations'][0]['image_updated_at'])
        self.assertEqual(self.client.put(path, {'image': image, 'rights_confirmed': True}, format='json').status_code, 403)
        self.period.ended_at = timezone.now()
        self.period.save(update_fields=['ended_at'])
        self.client.force_authenticate(self.leader)
        self.assertEqual(self.client.put(path, {'image': image, 'rights_confirmed': True}, format='json').status_code, 204)
        self.client.force_authenticate(self.member)
        self.assertEqual(self.client.get(path).status_code, 404)
        self.assertIsNone(self.client.get(self.base + 'conversations/').data['conversations'][0]['image_updated_at'])
        Membership.objects.create(group=self.group, user=self.member)
        self.assertEqual(self.client.get(path).status_code, 404)
        self.client.force_authenticate(self.outsider)
        self.assertEqual(self.client.get(path).status_code, 403)
        self.client.force_authenticate(self.leader)
        step = self.client.post(self.base + 'steps/1/conversation/').data['id']
        self.assertEqual(self.client.put(self.base + f'conversations/{step}/image/', {
            'image': image, 'rights_confirmed': True,
        }, format='json').status_code, 404)

    def test_message_photos_follow_message_history_and_delete_visibility(self):
        path = self.create_channel()
        output = io.BytesIO()
        Image.new('RGB', (2, 2), 'red').save(output, format='PNG')
        image = base64.b64encode(output.getvalue()).decode('ascii')
        self.assertEqual(self.client.post(path, {'text': ''}, format='json').status_code, 400)
        self.assertEqual(self.client.post(path, {'text': '', 'image': image, 'rights_confirmed': False}, format='json').status_code, 400)
        self.assertEqual(self.client.post(path, {'text': '', 'image': 'invalid', 'rights_confirmed': True}, format='json').status_code, 400)
        message = self.client.post(path, {'text': '', 'image': image, 'rights_confirmed': True}, format='json').data['id']
        image_path = path + f'{message}/image/'
        self.client.force_authenticate(self.member)
        self.assertTrue(self.client.get(path).data['messages'][0]['has_image'])
        response = self.client.get(image_path)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response['Cache-Control'], 'private, no-store')
        self.assertEqual(Image.open(io.BytesIO(base64.b64decode(response.data['image']))).format, 'JPEG')
        self.period.ended_at = timezone.now()
        self.period.save(update_fields=['ended_at'])
        self.client.force_authenticate(self.leader)
        gap = self.client.post(path, {'text': '', 'image': image, 'rights_confirmed': True}, format='json').data['id']
        self.client.delete(path, {'id': message}, format='json')
        self.client.force_authenticate(self.member)
        self.assertEqual(self.client.get(image_path).status_code, 200)
        self.assertEqual(self.client.get(path + f'{gap}/image/').status_code, 404)
        Membership.objects.create(group=self.group, user=self.member)
        self.assertEqual(self.client.get(image_path).status_code, 200)
        self.assertEqual(self.client.get(path + f'{gap}/image/').status_code, 404)
        self.client.force_authenticate(self.outsider)
        self.assertEqual(self.client.get(image_path).status_code, 403)
        self.client.force_authenticate(self.leader)
        self.assertEqual(self.client.get(image_path).status_code, 404)

    def test_large_stored_photo_can_be_prepared_for_forwarding(self):
        path = self.create_channel()
        output = io.BytesIO()
        Image.new('RGB', (2, 2), 'red').save(output, format='PNG')
        image = base64.b64encode(output.getvalue()).decode('ascii')
        message = self.client.post(path, {'text': '', 'image': image, 'rights_confirmed': True}, format='json').data['id']
        output = io.BytesIO()
        Image.effect_noise((1600, 1600), 100).convert('RGB').save(output, format='JPEG', quality=100)
        original = output.getvalue()
        self.assertGreater(len(original), 1_500_000)
        ConversationMessageImage.objects.filter(message_id=message).update(data=original)
        image_path = path + f'{message}/image/'
        response = self.client.get(image_path + '?forward=1')
        self.assertEqual(response.status_code, 200)
        self.assertLessEqual(len(base64.b64decode(response.data['image'])), 1_500_000)
        self.assertEqual(ConversationMessageImage.objects.get(message_id=message).data, original)
        self.client.force_authenticate(self.outsider)
        self.assertEqual(self.client.get(image_path + '?forward=1').status_code, 403)

    def test_edit_delete_and_reply_visibility_preserve_archived_version(self):
        path = self.create_channel()
        original = self.client.post(path, {'text': 'First'}, format='json').data['id']
        self.client.force_authenticate(self.member)
        reply = self.client.post(path, {'text': 'Reply', 'reply_to': original}, format='json').data['id']
        self.assertEqual(self.client.patch(path, {'id': original, 'text': 'No'}, format='json').status_code, 404)
        self.assertEqual(self.client.patch(path, {'id': 'invalid', 'text': 'No'}, format='json').status_code, 400)
        self.assertEqual(self.client.post(path, {'text': 'No', 'reply_to': 999999}, format='json').status_code, 404)
        self.period.ended_at = timezone.now()
        self.period.save(update_fields=['ended_at'])
        self.client.force_authenticate(self.leader)
        self.assertEqual(self.client.patch(path, {'id': original, 'text': 'Edited later'}, format='json').status_code, 204)
        self.assertEqual(self.client.delete(path, {'id': original}, format='json').status_code, 204)
        self.assertIsNone(self.client.get(path).data['messages'][0]['reply'])
        self.client.force_authenticate(self.member)
        result = self.client.get(path)
        self.assertEqual(result['Cache-Control'], 'private, no-store')
        self.assertFalse(result.data['can_write'])
        self.assertEqual([(item['text'], item['reply_to']) for item in result.data['messages']], [('First', None), ('Reply', original)])
        self.assertEqual(result.data['messages'][1]['reply']['text'], 'First')
        self.assertEqual(result.data['messages'][1]['reply']['name'], '')
        self.assertEqual(self.client.post(path, {'text': 'No'}, format='json').status_code, 403)
        Membership.objects.create(group=self.group, user=self.member)
        self.assertEqual([item['text'] for item in self.client.get(path).data['messages']], ['First', 'Reply'])
        self.assertEqual(self.client.delete(path, {'id': reply}, format='json').status_code, 204)

    def test_prior_history_deleted_messages_and_hidden_reply_targets(self):
        path = self.create_channel()
        hidden = self.client.post(path, {'text': 'Deleted'}, format='json').data['id']
        self.client.delete(path, {'id': hidden}, format='json')
        earlier = self.client.post(path, {'text': 'Earlier'}, format='json').data['id']
        prior = Membership.objects.create(group=self.group, user=self.outsider, history_start=self.group.created_at)
        self.client.force_authenticate(self.outsider)
        self.assertEqual([item['id'] for item in self.client.get(path).data['messages']], [earlier])
        prior.ended_at = timezone.now()
        prior.save(update_fields=['ended_at'])
        self.client.force_authenticate(self.leader)
        gap = self.client.post(path, {'text': 'Gap'}, format='json').data['id']
        Membership.objects.create(group=self.group, user=self.outsider)
        self.client.force_authenticate(self.outsider)
        self.assertEqual(self.client.post(path, {'text': 'No', 'reply_to': gap}, format='json').status_code, 404)
        self.client.force_authenticate(self.leader)
        self.client.post(path, {'text': 'Visible reply', 'reply_to': gap}, format='json')
        self.client.force_authenticate(self.outsider)
        messages = self.client.get(path).data['messages']
        self.assertEqual([item['text'] for item in messages], ['Earlier', 'Visible reply'])
        self.assertIsNone(messages[-1]['reply_to'])
        self.assertIsNone(messages[-1]['reply'])

    def test_reply_preview_includes_visible_parent_outside_page_and_search_results(self):
        path = self.create_channel()
        original = self.client.post(path, {'text': 'Original text'}, format='json').data['id']
        self.client.post(path, {'text': 'Unique answer', 'reply_to': original}, format='json')
        self.client.patch(path, {'id': original, 'text': 'Updated first sentence! Second sentence. Third sentence.'}, format='json')
        for result in (
            self.client.get(path + f'?after={original}'),
            self.client.post(path + 'search/', {'q': 'Unique answer'}, format='json'),
        ):
            self.assertEqual(result.status_code, 200)
            self.assertEqual(len(result.data['messages']), 1)
            preview = result.data['messages'][0]['reply']
            self.assertEqual(preview['id'], original)
            self.assertEqual(preview['name'], self.leader.first_name)
            self.assertEqual(preview['text'], 'Updated first sentence! Second sentence. Third sentence.')

    def test_cursor_pagination_and_new_channels_after_departure(self):
        path = self.create_channel()
        conversation = GroupConversation.objects.get(group=self.group, name='Discussion')
        ConversationMessage.objects.bulk_create([
            ConversationMessage(conversation=conversation, user=self.leader, text=str(index)) for index in range(52)
        ])
        self.client.force_authenticate(self.member)
        page = self.client.get(path).data
        self.assertTrue(page['more'])
        self.assertEqual(len(page['messages']), 50)
        older = self.client.get(path, {'before': page['messages'][0]['id']}).data
        self.assertEqual(len(older['messages']), 2)
        self.assertFalse(older['more'])
        self.assertEqual(len(self.client.get(path, {'after': older['messages'][-1]['id']}).data['messages']), 50)
        first = self.client.get(path, {'after': 0}).data
        self.assertEqual(len(first['messages']), 50)
        self.assertTrue(first['more'])
        self.assertEqual(len(self.client.get(path, {'after': first['messages'][-1]['id']}).data['messages']), 2)
        self.assertEqual(self.client.get(path, {'before': '-1'}).status_code, 400)
        self.assertEqual(self.client.get(path, {'before': 0}).status_code, 400)
        self.assertEqual(self.client.get(path, {'after': 0, 'before': 1}).status_code, 400)
        self.period.ended_at = timezone.now()
        self.period.save(update_fields=['ended_at'])
        self.client.force_authenticate(self.leader)
        self.client.post(self.base + 'conversations/', {'name': 'Later'}, format='json')
        self.client.force_authenticate(self.member)
        self.assertEqual([item['name'] for item in self.client.get(self.base + 'conversations/').data['conversations']], ['Discussion'])

    def test_reactions_follow_membership_periods(self):
        path = self.create_channel()
        message = self.client.post(path, {'text': 'A message'}, format='json').data['id']
        self.assertEqual(self.client.put(path, {'id': message, 'emoji': '👍'}, format='json').status_code, 204)
        self.assertEqual(self.client.put(path, {'id': message, 'emoji': 'not supported'}, format='json').status_code, 400)
        self.period.ended_at = timezone.now()
        self.period.save(update_fields=['ended_at'])
        self.client.put(path, {'id': message, 'emoji': '❤️'}, format='json')
        self.client.force_authenticate(self.member)
        archived = self.client.get(path).data['messages'][0]
        self.assertEqual(archived['reactions'], {'👍': 1})
        self.assertEqual(archived['reactors'], [{'user_id': self.leader.pk, 'emoji': '👍', 'name': None}])
        self.assertEqual(self.client.put(path, {'id': message, 'emoji': '🙏'}, format='json').status_code, 403)
        Membership.objects.create(group=self.group, user=self.member)
        self.assertEqual(self.client.get(path).data['messages'][0]['reactions'], {'👍': 1})
        self.client.put(path, {'id': message, 'emoji': '🙏'}, format='json')
        current = self.client.get(path).data['messages'][0]
        self.assertEqual(current['reactions'], {'👍': 1, '🙏': 1})
        self.assertEqual(current['reactors'][-1], {'user_id': self.member.pk, 'emoji': '🙏', 'name': 'Member'})
        self.assertEqual(current['own_reaction'], '🙏')
        self.client.put(path, {'id': message, 'emoji': ''}, format='json')
        self.assertEqual(self.client.get(path).data['messages'][0]['reactions'], {'👍': 1})

    def test_search_uses_accessible_message_versions_and_membership_periods(self):
        path = self.create_channel()
        search = path + 'search/'
        message = self.client.post(path, {'text': 'Original keyword'}, format='json').data['id']
        self.client.patch(path, {'id': message, 'text': 'Visible replacement'}, format='json')
        self.assertEqual(self.client.post(search, {'q': 'keyword'}, format='json').data['messages'], [])
        self.assertEqual(self.client.post(search, {'q': ' RePlAcEmEnT '}, format='json').data['messages'][0]['id'], message)

        self.period.ended_at = timezone.now()
        self.period.save(update_fields=['ended_at'])
        self.client.patch(path, {'id': message, 'text': 'Hidden alteration'}, format='json')
        gap = self.client.post(path, {'text': 'Hidden keyword'}, format='json').data['id']
        self.client.force_authenticate(self.member)
        self.assertEqual(self.client.post(search, {'q': 'alteration'}, format='json').data['messages'], [])
        self.assertEqual(self.client.post(search, {'q': 'replacement'}, format='json').data['messages'][0]['id'], message)
        self.assertEqual(self.client.post(search, {'q': 'keyword'}, format='json').data['messages'], [])

        Membership.objects.create(group=self.group, user=self.member)
        self.assertEqual(self.client.post(search, {'q': 'hidden'}, format='json').data['messages'], [])
        self.client.force_authenticate(self.leader)
        self.assertEqual(self.client.post(search, {'q': 'hidden'}, format='json').data['messages'][-1]['id'], gap)
        self.client.delete(path, {'id': gap}, format='json')
        self.assertNotIn(gap, [item['id'] for item in self.client.post(search, {'q': 'hidden'}, format='json').data['messages']])
        self.client.force_authenticate(self.outsider)
        self.assertEqual(self.client.post(search, {'q': 'hidden'}, format='json').status_code, 403)

    def test_search_validation_and_cursor_pagination(self):
        path = self.create_channel()
        search = path + 'search/'
        conversation = GroupConversation.objects.get(group=self.group, name='Discussion')
        ConversationMessage.objects.bulk_create([
            ConversationMessage(conversation=conversation, user=self.leader, text=f'Match {index}')
            for index in range(52)
        ])
        self.assertEqual(self.client.get(path, {'q': 'match'}).status_code, 400)
        self.assertEqual(self.client.get(search).status_code, 405)
        self.assertEqual(self.client.post(search, {'q': ' '}, format='json').status_code, 400)
        self.assertEqual(self.client.post(search, {'q': 'x' * 201}, format='json').status_code, 400)
        response = self.client.post(search, {'q': 'match'}, format='json')
        self.assertEqual(response['Cache-Control'], 'private, no-store')
        page = response.data
        self.assertEqual(page['search'], 'match')
        self.assertEqual(len(page['messages']), 50)
        self.assertTrue(page['more'])
        older = self.client.post(search, {'q': 'match', 'before': page['messages'][0]['id']}, format='json').data
        self.assertEqual(len(older['messages']), 2)
        self.assertFalse(older['more'])
