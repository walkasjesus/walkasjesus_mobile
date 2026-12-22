from datetime import timedelta
from uuid import uuid4

from django.contrib.auth import get_user_model
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from core.models import (
    ConversationMessage, GroupConversation, GroupStepMedia, GroupTreatment, HistoryGrant,
    MediaMessage, Membership, StepVersion, StudyGroup,
)
from core.tests import accept_terms, catalog, initialize_test_privacy


class HistoryGrantTests(TestCase):
    def setUp(self):
        initialize_test_privacy(self)
        users = get_user_model()
        self.admin = users.objects.create_user(username='app-admin', is_superuser=True, is_staff=True)
        self.leader = users.objects.create_user(username='leader')
        self.member = users.objects.create_user(username='returned')
        self.other = users.objects.create_user(username='other')
        accept_terms(self.admin, self.leader, self.member, self.other)
        self.group = StudyGroup.objects.create(name='Fictional group', language='en')
        Membership.objects.create(group=self.group, user=self.leader, leader=True)
        self.start = timezone.now() - timedelta(days=30)
        first = Membership.objects.create(group=self.group, user=self.member, ended_at=self.at(10))
        Membership.objects.filter(pk=first.pk).update(started_at=self.at(0))
        self.current = Membership.objects.create(group=self.group, user=self.member)
        Membership.objects.filter(pk=self.current.pk).update(started_at=self.at(20))
        document = catalog()['steps'][0]
        self.media_id = uuid4()
        document['media'] = [{'id': str(self.media_id), 'title': 'Fictional', 'type': 'blog',
                              'language': 'en', 'url': 'https://example.org/fictional'}]
        version = StepVersion.objects.create(step_id=1, catalog_revision='test', content=document)
        self.treatment = GroupTreatment.objects.create(group=self.group, version=version)
        GroupTreatment.objects.filter(pk=self.treatment.pk).update(selected_at=self.at(1))
        self.channel = GroupConversation.objects.create(group=self.group, step_id=1)
        GroupConversation.objects.filter(pk=self.channel.pk).update(created_at=self.at(1))
        self.messages = []
        for day in (11, 12, 13, 14, 15):
            message = ConversationMessage.objects.create(conversation=self.channel, user=self.leader, text=f'Day {day}')
            ConversationMessage.objects.filter(pk=message.pk).update(created_at=self.at(day))
            media_message = MediaMessage.objects.create(group=self.group, step_id=1, user=self.leader,
                                                        kind='comment', text=f'Medium day {day}', media_id=self.media_id)
            MediaMessage.objects.filter(pk=media_message.pk).update(created_at=self.at(day))
            self.messages.append(message)
        self.client = APIClient()
        self.url = '/api/v1/admin/history-grants/'
        self.path = f'/api/v1/groups/{self.group.pk}/conversations/{self.channel.pk}/messages/'
        self.media_path = f'/api/v1/groups/{self.group.pk}/treatments/{self.treatment.pk}/media/0/discussion/'
        self.payload = {'group_id': self.group.pk, 'user_id': self.member.pk,
                        'started_at': self.at(12).isoformat(), 'ended_at': self.at(14).isoformat(), 'confirmed': True}

    def at(self, day):
        return self.start + timedelta(days=day)

    def test_only_app_admin_can_confirm_a_bounded_missing_period(self):
        for actor in (self.leader, self.member, self.other):
            self.client.force_authenticate(actor)
            self.assertEqual(self.client.post(self.url, self.payload, format='json').status_code, 403)
        self.client.force_authenticate(self.admin)
        for changes in ({'confirmed': False}, {'started_at': self.at(9).isoformat()},
                        {'ended_at': self.at(21).isoformat()}, {'user_id': self.other.pk}):
            self.assertEqual(self.client.post(self.url, {**self.payload, **changes}, format='json').status_code, 400)
        response = self.client.post(self.url, self.payload, format='json')
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data['created_by'], self.admin.pk)
        self.assertEqual(self.client.post(self.url, self.payload, format='json').status_code, 200)
        self.assertEqual(HistoryGrant.objects.count(), 1)
        self.assertEqual(self.client.get(self.path).status_code, 403)
        self.assertEqual(self.client.get(self.media_path).status_code, 403)

    def test_grant_applies_only_to_selected_user_interval_search_and_media(self):
        self.client.force_authenticate(self.member)
        self.assertEqual(self.client.get(self.path).data['messages'], [])
        self.client.force_authenticate(self.admin)
        grant_id = self.client.post(self.url, self.payload, format='json').data['id']
        self.client.force_authenticate(self.member)
        messages = self.client.get(self.path).data['messages']
        self.assertEqual([item['text'] for item in messages], ['Day 12', 'Day 13'])
        self.assertEqual([item['text'] for item in self.client.get(self.media_path).data['messages']],
                         ['Medium day 12', 'Medium day 13'])
        self.assertEqual(len(self.client.post(self.path + 'search/', {'q': 'Day'}, format='json').data['messages']), 2)
        self.client.force_authenticate(self.other)
        self.assertEqual(self.client.get(self.path).status_code, 403)
        self.client.force_authenticate(self.admin)
        self.assertEqual(self.client.delete(f'{self.url}{grant_id}/').status_code, 204)
        self.assertEqual(self.client.delete(f'{self.url}{grant_id}/').status_code, 204)
        self.client.force_authenticate(self.member)
        self.assertEqual(self.client.get(self.path).data['messages'], [])

    def test_former_member_can_read_historical_group_media_but_never_write(self):
        medium = GroupStepMedia.objects.create(group=self.group, step_id=1, user=self.leader,
                                               title='Archive link', url='https://example.org/old',
                                               media_type='blog', language='en')
        GroupStepMedia.objects.filter(pk=medium.pk).update(created_at=self.at(5))
        self.current.ended_at = timezone.now()
        self.current.save(update_fields=['ended_at'])
        self.client.force_authenticate(self.member)
        url = f'/api/v1/groups/{self.group.pk}/treatments/{self.treatment.pk}/group-media/'
        response = self.client.get(url)
        self.assertEqual(response.status_code, 200)
        self.assertEqual([item['id'] for item in response.data], [medium.pk])
        self.assertEqual(self.client.post(url, {'title': 'No'}, format='json').status_code, 403)
