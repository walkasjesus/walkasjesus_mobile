import base64
import io

from django.contrib.auth import get_user_model
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient
from PIL import Image

from core.models import AccountEmail, Membership, StudyGroup
from core.tests import accept_terms


class PrivateConversationTests(TestCase):
    def setUp(self):
        users = get_user_model()
        self.alice = users.objects.create_user(username='alice', first_name='Alice')
        self.bob = users.objects.create_user(username='bob', first_name='Bob')
        self.eve = users.objects.create_user(username='eve', first_name='Eve')
        accept_terms(self.alice, self.bob, self.eve)
        AccountEmail.objects.create(user=self.bob, normalized_email='bob@example.invalid')
        self.group = StudyGroup.objects.create(name='Example', language='en')
        self.alice_period = Membership.objects.create(group=self.group, user=self.alice)
        self.bob_period = Membership.objects.create(group=self.group, user=self.bob)
        self.client = APIClient()
        self.client.force_authenticate(self.alice)
        self.base = '/api/v1/private-conversations/'

    def open(self):
        response = self.client.post(self.base, {'user_id': self.bob.pk}, format='json')
        self.assertEqual(response.status_code, 200)
        return f'{self.base}{response.data["id"]}/messages/'

    def test_only_active_group_members_are_listed_and_conversation_survives_departure(self):
        recipients = f'/api/v1/groups/{self.group.pk}/private-recipients/'
        self.assertEqual(self.client.get(recipients).data, [{'id': self.bob.pk, 'name': 'Bob'}])
        path = self.open()
        self.bob_period.ended_at = timezone.now()
        self.bob_period.save(update_fields=['ended_at'])
        self.assertEqual(self.client.post(path, {'text': 'Hello'}, format='json').status_code, 201)
        self.client.force_authenticate(self.bob)
        self.assertEqual(self.client.get(recipients).status_code, 403)
        self.assertEqual(self.client.get(path).data['messages'][0]['text'], 'Hello')
        self.assertEqual(self.client.post(path, {'text': 'Reply'}, format='json').status_code, 201)
        self.client.force_authenticate(self.eve)
        self.assertEqual(self.client.get(path).status_code, 404)
        self.assertEqual(self.client.post(path, {'text': 'No'}, format='json').status_code, 404)
        self.assertEqual(self.client.get(self.base).data, [])

    def test_non_group_contact_requires_opt_in_and_exact_email(self):
        self.bob_period.ended_at = timezone.now()
        self.bob_period.save(update_fields=['ended_at'])
        self.assertEqual(self.client.post(self.base, {'user_id': self.bob.pk}, format='json').status_code, 404)
        self.assertEqual(self.client.post(self.base, {'email': 'bob@example.invalid'}, format='json').status_code, 404)
        self.client.force_authenticate(self.bob)
        privacy = '/api/v1/accounts/privacy/'
        self.assertFalse(self.client.get(privacy).data['allow_private_from_non_group'])
        self.assertTrue(self.client.patch(privacy, {'allow_private_from_non_group': True}, format='json')
                        .data['allow_private_from_non_group'])
        self.client.force_authenticate(self.alice)
        self.assertEqual(self.client.post(self.base, {'user_id': self.bob.pk}, format='json').status_code, 404)
        opened = self.client.post(self.base, {'email': 'BOB@example.invalid'}, format='json')
        self.assertEqual(opened.status_code, 200)
        self.assertEqual(self.client.post(self.base, {'email': 'BOB@example.invalid'}, format='json').data['id'], opened.data['id'])
        self.client.force_authenticate(self.bob)
        self.client.patch(privacy, {'allow_private_from_non_group': False}, format='json')
        self.client.force_authenticate(self.alice)
        self.assertEqual(self.client.get(f'{self.base}{opened.data["id"]}/messages/').status_code, 200)

    def test_read_receipts_replies_reactions_and_edits_are_private(self):
        path = self.open()
        message = self.client.post(path, {'text': 'Original'}, format='json').data['id']
        self.assertFalse(self.client.get(path).data['messages'][0]['peer_read'])
        self.client.force_authenticate(self.bob)
        listing = self.client.get(self.base).data[0]
        self.assertEqual((listing['unread'], listing['first_unread']), (1, message))
        self.assertFalse(self.client.get(path).data['messages'][0]['read'])
        self.assertEqual(self.client.post(path + 'read/', {'ids': [message]}, format='json').data['unread'], 0)
        self.assertEqual(self.client.post(path + 'read/', {'ids': [message]}, format='json').data['unread'], 0)
        self.assertEqual(self.client.patch(path, {'id': message, 'text': 'No'}, format='json').status_code, 404)
        self.assertEqual(self.client.put(path, {'id': message, 'emoji': '🔥'}, format='json').status_code, 204)
        self.assertEqual(self.client.post(path, {'text': 'Reply', 'reply_to': message}, format='json').status_code, 201)
        quoted = self.client.get(path + f'?after={message}').data['messages']
        self.assertEqual(len(quoted), 1)
        self.assertEqual(quoted[0]['reply']['name'], 'Alice')
        self.assertEqual(quoted[0]['reply']['text'], 'Original')
        self.client.force_authenticate(self.alice)
        self.assertTrue(self.client.get(path).data['messages'][0]['peer_read'])
        self.assertEqual(self.client.get(path).data['messages'][0]['reactions'], {'🔥': 1})
        self.assertEqual(self.client.get(path).data['messages'][0]['reactors'],
                         [{'user_id': self.bob.pk, 'name': 'Bob', 'emoji': '🔥'}])
        self.assertEqual(self.client.patch(path, {'id': message, 'text': 'Changed'}, format='json').status_code, 204)
        self.assertEqual(self.client.get(path + f'?after={message}').data['messages'][0]['reply']['text'], 'Changed')
        self.assertEqual(self.client.post(path + 'search/', {'q': 'Changed'}, format='json').data['messages'][0]['id'], message)
        self.assertEqual(self.client.delete(path, {'id': message}, format='json').status_code, 204)
        self.assertIsNone(self.client.get(path).data['messages'][0]['reply_to'])
        self.assertIsNone(self.client.get(path).data['messages'][0]['reply'])
        self.assertEqual(self.client.post(path + 'read/', {'ids': [message]}, format='json').status_code, 403)

    def test_private_message_photo_is_available_only_to_participants_until_deleted(self):
        path = self.open()
        output = io.BytesIO()
        Image.new('RGB', (2, 2), 'red').save(output, format='PNG')
        image = base64.b64encode(output.getvalue()).decode('ascii')
        self.assertEqual(self.client.post(path, {'text': '', 'image': image}, format='json').status_code, 400)
        message = self.client.post(path, {'text': '', 'image': image, 'rights_confirmed': True}, format='json').data['id']
        image_path = path + f'{message}/image/'
        self.client.force_authenticate(self.bob)
        self.assertTrue(self.client.get(path).data['messages'][0]['has_image'])
        self.assertEqual(self.client.get(image_path).status_code, 200)
        self.bob_period.ended_at = timezone.now()
        self.bob_period.save(update_fields=['ended_at'])
        self.assertEqual(self.client.get(image_path).status_code, 200)
        self.client.force_authenticate(self.eve)
        self.assertEqual(self.client.get(image_path).status_code, 404)
        self.client.force_authenticate(self.alice)
        self.client.delete(path, {'id': message}, format='json')
        self.assertEqual(self.client.get(image_path).status_code, 404)
