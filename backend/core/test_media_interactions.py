import base64
from datetime import timedelta
import io
import json
from uuid import uuid4
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.test import SimpleTestCase, TestCase, override_settings
from django.utils import timezone
from PIL import Image
from rest_framework.test import APIClient
from rest_framework.response import Response

from core.models import ActiveCatalog, GroupMediaImage, GroupMediaSubmission, GroupStepMedia, GroupTreatment, JoinRequest, MediaMessage, MediaReaction, Membership, StepVersion, StudyGroup, TermsAcceptance
from core.group_step_media import ReviewUnavailable, group_media_identity, submit_or_refresh, website_review
from core.images import GroupMediaImageSerializer
from core.conversations import ConversationMessageSerializer
from core.media_interactions import DiscussionSerializer
from core.tests import accept_terms, catalog, initialize_test_privacy
from core.terms import CURRENT_TERMS


class ImageUploadTests(SimpleTestCase):
    def test_ten_mb_photos_are_accepted_by_all_message_serializers_and_reduced(self):
        output = io.BytesIO()
        Image.new('RGB', (1800, 100), 'red').save(output, format='PNG')
        image = base64.b64encode(output.getvalue().ljust(10_000_000, b'\0')).decode('ascii')
        for serializer_class, fields in (
            (GroupMediaImageSerializer, {}),
            (ConversationMessageSerializer, {'text': ''}),
            (DiscussionSerializer, {'kind': 'comment', 'text': ''}),
        ):
            with self.subTest(serializer=serializer_class.__name__):
                serializer = serializer_class(data={**fields, 'image': image, 'rights_confirmed': True})
                self.assertTrue(serializer.is_valid(), serializer.errors)
                data = serializer.validated_data['image']
                self.assertLessEqual(len(data), 1_500_000)
                with Image.open(io.BytesIO(data)) as reduced:
                    self.assertLessEqual(max(reduced.size), 1600)
                    self.assertEqual(reduced.format, 'JPEG')

    def test_photo_just_over_ten_mb_is_rejected_even_when_encoded_length_fits(self):
        output = io.BytesIO()
        Image.new('RGB', (2, 2), 'red').save(output, format='PNG')
        image = base64.b64encode(output.getvalue().ljust(10_000_001, b'\0')).decode('ascii')
        serializer = GroupMediaImageSerializer(data={'image': image, 'rights_confirmed': True})
        self.assertFalse(serializer.is_valid())


class MediaInteractionTests(TestCase):
    def setUp(self):
        initialize_test_privacy(self)
        users = get_user_model()
        self.leader = users.objects.create_user(username='leader')
        self.member = users.objects.create_user(username='member')
        self.outsider = users.objects.create_user(username='outsider')
        accept_terms(self.leader, self.member, self.outsider)
        self.group = StudyGroup.objects.create(name='Example', language='en')
        Membership.objects.create(group=self.group, user=self.leader, leader=True)
        self.member_period = Membership.objects.create(group=self.group, user=self.member)
        self.id1, self.id2 = 'media00001', 'media00002'
        self.document = catalog()
        self.document['steps'][0]['references'] = [{
            'kind': 'primary',
            'display': {language: {'text': 'Matthew 1:1', 'fallback': False} for language in ('en', 'nl')},
        }]
        self.document['steps'][0]['media'] = [
            {'id': self.id1, 'title': 'First', 'type': 'song', 'language': 'en', 'url': 'https://example.org/1'},
            {'id': self.id2, 'title': 'Second', 'type': 'song', 'language': 'nl', 'url': 'https://example.org/2'},
        ]
        self.catalog = ActiveCatalog.objects.create(pk=1, revision='first', document=self.document)
        self.treatment = self.make_treatment()
        self.client = APIClient()
        self.client.force_authenticate(self.member)

    def make_treatment(self, content=None):
        version = StepVersion.objects.create(
            step_id=1, catalog_revision='first', content=content or self.document['steps'][0],
        )
        return GroupTreatment.objects.create(group=self.group, version=version)

    def path(self, treatment=None):
        return f'/api/v1/groups/{self.group.id}/treatments/{(treatment or self.treatment).id}/'

    def test_optional_group_media_author_is_saved_and_validated(self):
        path = self.path() + 'group-media/'
        payload = {'title': 'Example', 'url': 'https://example.org/song', 'media_type': 'song', 'language': 'en'}
        self.assertEqual(self.client.post(path, payload, format='json').data['author'], '')
        response = self.client.post(path, {**payload, 'author': 'Fictional creator'}, format='json')
        self.assertEqual(response.status_code, 201)
        self.assertEqual(self.client.get(path).data[-1]['author'], 'Fictional creator')
        self.assertEqual(self.client.post(path, {**payload, 'author': 'x' * 65}, format='json').status_code, 400)

    def test_new_group_media_are_viewed_for_creator_only_and_can_be_reset(self):
        path = self.path() + 'group-media/'
        existing = GroupStepMedia.objects.create(
            group=self.group, step_id=1, user=self.member, title='Existing',
            url='https://example.org/song', media_type='song', language='en',
        )
        response = self.client.post(path, {
            'title': 'Short', 'url': 'https://www.youtube.com/shorts/11kJeSU_jJg',
            'media_type': 'shorts', 'language': 'en',
        }, format='json')
        self.assertEqual(response.status_code, 201)
        media_id = response.data['id']
        items = self.client.get(path).data
        self.assertIsNone(next(item for item in items if item['id'] == existing.pk)['status'])
        item = next(item for item in items if item['id'] == media_id)
        self.assertEqual(item['status'], 'viewed')
        self.assertTrue(item['youtube_short_player'])
        self.assertTrue(item['youtube_identified_player'])
        self.assertFalse(next(item for item in items if item['id'] == existing.pk)['youtube_identified_player'])
        self.client.force_authenticate(self.leader)
        self.assertTrue(all(item['status'] is None for item in self.client.get(path).data))
        self.client.force_authenticate(self.member)
        self.assertTrue(all(item['status'] is None for item in self.client.get(
            self.path(self.make_treatment()) + 'group-media/').data))
        self.assertEqual(self.client.put(path, {'ids': [media_id], 'status': 'pending'}, format='json').status_code, 200)
        self.assertIsNone(next(item for item in self.client.get(path).data if item['id'] == media_id)['status'])

    def test_group_youtube_player_requires_current_terms(self):
        GroupStepMedia.objects.create(
            group=self.group, step_id=1, user=self.leader, title='Short',
            url='https://www.youtube.com/shorts/11kJeSU_jJg', media_type='shorts', language='en',
        )
        TermsAcceptance.objects.filter(user=self.member).delete()
        TermsAcceptance.objects.create(user=self.member, version='2026-12-27-draft-18', language='en')
        path = self.path() + 'group-media/'
        self.assertEqual(self.client.get(path).status_code, 403)
        self.assertEqual(self.client.post('/api/v1/accounts/terms/', {
            'terms_version': CURRENT_TERMS, 'terms_accepted': True,
        }, format='json').status_code, 204)
        self.assertTrue(self.client.get(path).data[0]['youtube_identified_player'])
        self.client.force_authenticate(self.outsider)
        self.assertEqual(self.client.get(path).status_code, 403)

    @patch('core.group_step_media.instagram_embed')
    def test_group_instagram_embed_requires_visible_media(self, embed):
        media = GroupStepMedia.objects.create(
            group=self.group, step_id=1, user=self.member, title='Private title',
            url='https://www.instagram.com/reel/DhQNtYFN9iV/', media_type='shorts', language='en',
        )
        path = self.path() + f'group-media/{media.pk}/instagram/'
        embed.side_effect = lambda url: Response({'html': '<p>Provider player</p>'})
        response = self.client.get(path)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response['Cache-Control'], 'private, no-store')
        embed.assert_called_once_with(media.url)
        self.client.force_authenticate(self.outsider)
        self.assertEqual(self.client.get(path).status_code, 403)
        self.assertEqual(embed.call_count, 1)
        self.member_period.ended_at = timezone.now()
        self.member_period.save(update_fields=['ended_at'])
        later = GroupStepMedia.objects.create(
            group=self.group, step_id=1, user=self.leader, title='Later',
            url=media.url, media_type='shorts', language='en',
        )
        self.client.force_authenticate(self.member)
        self.assertEqual(self.client.get(self.path() + f'group-media/{later.pk}/instagram/').status_code, 404)
        self.assertEqual(embed.call_count, 1)

    @patch('core.group_step_media.youtube_preview')
    def test_group_youtube_previews_require_visible_media_even_when_metadata_are_cached(self, preview):
        video_id = 'M7lc1UVf-VE'
        media = GroupStepMedia.objects.create(group=self.group, step_id=1, user=self.member, title='Private title',
            url=f'https://www.youtube.com/shorts/{video_id}', media_type='shorts', language='en')
        path = self.path() + f'group-media/{media.pk}/youtube/'
        preview.side_effect = lambda value: Response({'title': 'Public title', 'thumbnail': f'https://i.ytimg.com/vi/{value}/hqdefault.jpg'})
        response = self.client.get(path)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response['Cache-Control'], 'private, no-store')
        preview.assert_called_once_with(video_id)
        self.client.force_authenticate(self.outsider)
        self.assertEqual(self.client.get(path).status_code, 403)
        self.assertEqual(preview.call_count, 1)
        self.member_period.ended_at = timezone.now()
        self.member_period.save(update_fields=['ended_at'])
        self.client.force_authenticate(self.member)
        self.assertEqual(self.client.get(path).status_code, 200)
        self.client.force_authenticate(self.leader)
        later = GroupStepMedia.objects.create(group=self.group, step_id=1, user=self.leader, title='Later',
            url=f'https://youtu.be/{video_id}', media_type='movie', language='en')
        self.client.force_authenticate(self.member)
        self.assertEqual(self.client.get(self.path() + f'group-media/{later.pk}/youtube/').status_code, 404)
        self.assertEqual(preview.call_count, 2)

    def test_discussion_photo_and_message_reactions_follow_history(self):
        path = self.path() + 'questions/'
        output = io.BytesIO()
        Image.new('RGB', (2, 2), 'red').save(output, format='PNG')
        image = base64.b64encode(output.getvalue()).decode('ascii')
        self.assertEqual(self.client.post(path, {'kind': 'question', 'text': '', 'image': image,
                                                'rights_confirmed': False}, format='json').status_code, 400)
        result = self.client.post(path, {'kind': 'question', 'text': '', 'image': image,
                                         'rights_confirmed': True}, format='json')
        message = result.data['messages'][0]
        self.assertTrue(message['has_image'])
        image_path = path + f'{message["id"]}/image/'
        self.assertEqual(self.client.get(image_path).status_code, 200)
        self.client.force_authenticate(self.leader)
        reacted = self.client.post(path, {'kind': 'message_reaction', 'message_id': message['id'],
                                          'emoji': '👍'}, format='json')
        self.assertEqual(reacted.data['messages'][0]['own_reaction'], '👍')
        self.member_period.ended_at = timezone.now()
        self.member_period.save(update_fields=['ended_at'])
        self.client.post(path, {'kind': 'message_reaction', 'message_id': message['id'], 'emoji': '❤️'}, format='json')
        self.client.force_authenticate(self.member)
        archived = self.client.get(path).data['messages'][0]
        self.assertEqual(archived['reactors'][0]['emoji'], '👍')
        self.assertEqual(self.client.get(image_path).status_code, 200)
        self.assertEqual(self.client.post(path, {'kind': 'message_reaction', 'message_id': message['id'],
                                                 'emoji': '👍'}, format='json').status_code, 403)
        self.client.force_authenticate(self.outsider)
        self.assertEqual(self.client.get(image_path).status_code, 403)

    def test_large_discussion_upload_is_resized_before_storage(self):
        output = io.BytesIO()
        Image.effect_noise((1800, 1800), 100).convert('RGB').save(output, format='PNG')
        self.assertGreater(len(output.getvalue()), 1_500_000)
        path = self.path() + 'media/0/discussion/'
        response = self.client.post(path, {
            'kind': 'comment', 'text': '', 'image': base64.b64encode(output.getvalue()).decode('ascii'),
            'rights_confirmed': True,
        }, format='json')
        self.assertEqual(response.status_code, 200)
        message = response.data['messages'][0]
        stored = base64.b64decode(self.client.get(path + f'{message["id"]}/image/').data['image'])
        self.assertLessEqual(len(stored), 1_500_000)
        with Image.open(io.BytesIO(stored)) as reduced:
            self.assertLessEqual(max(reduced.size), 1600)

    def test_progress_is_private_per_treatment_and_bulk_updates_validate_all_keys(self):
        path = self.path() + 'progress/'
        response = self.client.get(path)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response['Cache-Control'], 'private, no-store')
        self.assertEqual(response.data['completed'], [])
        self.assertEqual(response.data['media'], [{'index': 0, 'id': self.id1}, {'index': 1, 'id': self.id2}])
        response = self.client.put(path, {'keys': ['bible', self.id1, self.id2], 'completed': True}, format='json')
        self.assertEqual(set(response.data['completed']), {'bible', self.id1, self.id2})
        self.assertEqual(self.client.put(path, {'keys': [self.id1, str(uuid4())], 'completed': False},
                                         format='json').status_code, 400)
        self.assertIn(self.id1, self.client.get(path).data['completed'])
        self.assertEqual(self.client.get(self.path(self.make_treatment()) + 'progress/').data['completed'], [])
        self.client.force_authenticate(self.leader)
        self.assertEqual(self.client.get(path).data['completed'], [])
        self.client.force_authenticate(self.outsider)
        self.assertEqual(self.client.get(path).status_code, 403)

    def test_progress_statuses_allow_switching_and_bulk_reset(self):
        path = self.path() + 'progress/'
        response = self.client.put(path, {'keys': [self.id1, self.id2], 'status': 'skipped'}, format='json')
        self.assertEqual(response.data['statuses'], {self.id1: 'skipped', self.id2: 'skipped'})
        response = self.client.put(path, {'keys': [self.id1], 'status': 'viewed'}, format='json')
        self.assertEqual(response.data['statuses'], {self.id1: 'viewed', self.id2: 'skipped'})
        response = self.client.put(path, {'keys': [self.id1, self.id2], 'status': 'pending'}, format='json')
        self.assertEqual(response.data['completed'], [])
        self.assertEqual(self.client.put(path, {'keys': [self.id1], 'status': 'unknown'}, format='json').status_code, 400)
        self.assertEqual(self.client.put(path, {'keys': [self.id1], 'status': 'viewed', 'completed': True},
                                         format='json').status_code, 400)

    def test_group_media_bulk_progress_is_private_scoped_and_atomic(self):
        path = self.path() + 'group-media/'
        media = [GroupStepMedia.objects.create(
            group=self.group, step_id=1, user=self.member, title=f'Example {index}',
            url=f'https://example.org/{index}', media_type='song', language='en',
        ) for index in range(2)]
        ids = [item.pk for item in media]
        response = self.client.put(path, {'ids': ids, 'status': 'viewed'}, format='json')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data, {'statuses': {str(pk): 'viewed' for pk in ids}})
        self.assertTrue(all(item['status'] == 'viewed' for item in self.client.get(path).data))
        hidden = GroupStepMedia.objects.create(
            group=self.group, step_id=2, user=self.member, title='Different step',
            url='https://example.org/hidden', media_type='song', language='en',
        )
        self.assertEqual(self.client.put(path, {'ids': [ids[0], hidden.pk], 'status': 'skipped'},
                                         format='json').status_code, 400)
        self.assertTrue(all(item['status'] == 'viewed' for item in self.client.get(path).data))
        self.client.force_authenticate(self.leader)
        self.assertTrue(all(item['status'] is None for item in self.client.get(path).data))
        self.client.force_authenticate(self.member)
        self.assertEqual(self.client.put(path, {'ids': ids, 'status': 'skipped'}, format='json').status_code, 200)
        self.assertTrue(all(item['status'] == 'skipped' for item in self.client.get(path).data))
        repeated = self.make_treatment()
        self.assertTrue(all(item['status'] is None for item in self.client.get(
            self.path(repeated) + 'group-media/').data))
        self.assertEqual(self.client.put(path, {'ids': ids, 'status': 'pending'}, format='json').status_code, 200)
        self.assertTrue(all(item['status'] is None for item in self.client.get(path).data))
        self.member_period.ended_at = timezone.now()
        self.member_period.save(update_fields=['ended_at'])
        self.assertEqual(self.client.put(path, {'ids': ids, 'status': 'viewed'}, format='json').status_code, 403)
        self.client.force_authenticate(self.outsider)
        self.assertEqual(self.client.put(path, {'ids': ids, 'status': 'viewed'}, format='json').status_code, 403)

    def test_explicit_prior_history_excludes_previously_deleted_messages_and_rejoin_gap(self):
        path = self.path() + 'questions/'
        media_path = self.path() + 'group-media/'
        requests_path = f'/api/v1/groups/{self.group.id}/requests/'
        self.client.force_authenticate(self.leader)
        media = self.client.post(media_path, {
            'title': 'Earlier link', 'url': 'https://example.org/song', 'media_type': 'song', 'language': 'en',
        }, format='json').data
        first = self.client.post(path, {'kind': 'question', 'text': 'Earlier question'}, format='json').data['messages'][0]
        self.client.patch(path, {'id': first['id'], 'text': 'Edited before joining'}, format='json')
        deleted = self.client.post(path, {'kind': 'question', 'text': 'Deleted before joining'}, format='json').data['messages'][-1]
        self.client.delete(path, {'id': deleted['id']}, format='json')
        join_request = JoinRequest.objects.create(group=self.group, user=self.outsider)
        self.assertFalse(self.client.get(requests_path).data[0]['returning'])
        self.assertEqual(self.client.post(requests_path + f'{join_request.pk}/', {
            'approved': True, 'include_history': True,
        }, format='json').status_code, 204)
        self.client.force_authenticate(self.outsider)
        self.assertEqual([item['text'] for item in self.client.get(path).data['messages']], ['Edited before joining'])
        self.assertEqual([item['id'] for item in self.client.get(media_path).data], [media['id']])
        self.assertEqual(self.client.delete(f'/api/v1/groups/{self.group.id}/members/{self.outsider.pk}/').status_code, 204)
        self.client.force_authenticate(self.leader)
        self.client.patch(path, {'id': first['id'], 'text': 'Edited during absence'}, format='json')
        next_request = JoinRequest.objects.create(group=self.group, user=self.outsider)
        self.assertTrue(self.client.get(requests_path).data[0]['returning'])
        self.assertEqual(self.client.post(requests_path + f'{next_request.pk}/', {
            'approved': True, 'include_history': True,
        }, format='json').status_code, 400)
        self.assertEqual(self.client.post(requests_path + f'{next_request.pk}/', {
            'approved': True,
        }, format='json').status_code, 204)
        self.client.force_authenticate(self.outsider)
        self.assertEqual([item['text'] for item in self.client.get(path).data['messages']], ['Edited before joining'])

    def test_group_media_before_joining_is_hidden_without_history_permission(self):
        media_path = self.path() + 'group-media/'
        self.client.force_authenticate(self.leader)
        media = self.client.post(media_path, {
            'title': 'Earlier link', 'url': 'https://example.org/song', 'media_type': 'song', 'language': 'en',
        }, format='json').data
        Membership.objects.create(group=self.group, user=self.outsider)
        self.client.force_authenticate(self.outsider)
        self.assertEqual(self.client.get(media_path).data, [])
        self.assertEqual(self.client.get(media_path + f'{media["id"]}/review/').status_code, 404)
        for suffix in ('discussion/',):
            self.assertEqual(self.client.get(media_path + f'{media["id"]}/{suffix}').status_code, 404)
        self.assertEqual(self.client.put(media_path + f'{media["id"]}/progress/', {'status': 'viewed'}, format='json').status_code, 404)

    def test_group_media_discussion_unread_and_personal_progress(self):
        path = self.path() + 'group-media/'
        media = self.client.post(path, {
            'title': 'A song', 'url': 'https://example.org/song', 'media_type': 'song', 'language': 'en',
        }, format='json').data
        item = path + f'{media["id"]}/'
        self.assertEqual(self.client.put(item + 'progress/', {'status': 'skipped'}, format='json').data['status'], 'skipped')
        self.client.force_authenticate(self.leader)
        self.assertIsNone(self.client.get(path).data[0]['status'])
        self.client.post(item + 'discussion/', {'kind': 'reaction', 'emoji': '👍'}, format='json')
        question = self.client.post(item + 'discussion/', {'kind': 'question', 'text': 'A question'}, format='json').data['messages'][0]
        self.client.force_authenticate(self.member)
        state = self.client.get(path).data[0]
        self.assertEqual(state['status'], 'skipped')
        self.assertEqual(state['summary']['reactions'], {'👍': 1})
        self.assertEqual(state['summary']['unread_by_section'], {'question': 1, 'comment': 0})
        self.assertEqual(self.client.post(item + 'read/', {'ids': [question['id']]}, format='json').data['unread'], 0)
        self.assertEqual(self.client.patch(item + 'discussion/', {'id': question['id'], 'text': 'Not mine'}, format='json').status_code, 404)
        repeated = self.path(self.make_treatment()) + f'group-media/{media["id"]}/'
        self.assertEqual(self.client.get(repeated + 'discussion/').data['messages'][0]['text'], 'A question')
        self.assertIsNone(self.client.get(self.path(self.make_treatment()) + 'group-media/').data[0]['status'])
        self.assertEqual(self.client.put(item + 'progress/', {'status': 'pending'}, format='json').data['status'], None)
        self.assertIsNone(self.client.get(path).data[0]['status'])
        self.member_period.ended_at = timezone.now()
        self.member_period.save(update_fields=['ended_at'])
        self.assertEqual(self.client.get(item + 'discussion/').data['messages'][0]['text'], 'A question')
        self.assertEqual(self.client.post(item + 'discussion/', {'kind': 'comment', 'text': 'Not allowed'}, format='json').status_code, 403)
        self.assertEqual(self.client.post(item + 'read/', {'ids': []}, format='json').status_code, 200)

    def test_group_media_namespace_is_separate_from_catalog_even_with_matching_ids(self):
        path = self.path() + 'group-media/'
        media = self.client.post(path, {
            'title': 'Private', 'url': 'https://example.org/private', 'media_type': 'blog', 'language': 'en',
        }, format='json').data
        identity = str(group_media_identity(GroupStepMedia.objects.get(pk=media['id'])))
        version = self.treatment.version
        version.content['media'][0]['id'] = identity
        version.save(update_fields=['content'])
        private = path + f'{media["id"]}/discussion/'
        public = self.path() + 'media/0/discussion/'
        self.client.post(private, {'kind': 'comment', 'text': 'Private comment'}, format='json')
        self.client.post(private, {'kind': 'reaction', 'emoji': '👍'}, format='json')
        self.client.post(public, {'kind': 'comment', 'text': 'Catalog comment'}, format='json')
        self.assertEqual([item['text'] for item in self.client.get(private).data['messages']], ['Private comment'])
        self.assertEqual([item['text'] for item in self.client.get(public).data['messages']], ['Catalog comment'])
        self.assertEqual(self.client.get(self.path() + 'progress/').data['summaries'][identity]['reactions'], {})

    def test_group_image_is_private_validated_and_stripped_of_metadata(self):
        path = self.path() + 'group-media/'
        media = self.client.post(path, {
            'title': 'A video', 'url': 'https://example.org/video', 'media_type': 'movie', 'language': 'en',
        }, format='json').data
        image_path = path + f'{media["id"]}/image/'
        image = Image.new('RGB', (1800, 100), 'red')
        metadata = image.getexif()
        metadata[270] = 'private metadata'
        output = io.BytesIO()
        image.save(output, 'JPEG', exif=metadata)
        encoded = base64.b64encode(output.getvalue()).decode('ascii')
        self.assertEqual(self.client.put(image_path, {'image': encoded, 'rights_confirmed': False}, format='json').status_code, 400)
        self.assertEqual(self.client.put(image_path, {'image': 'not-an-image', 'rights_confirmed': True}, format='json').status_code, 400)
        self.assertEqual(self.client.put(image_path, {'image': 'a' * 2_000_004, 'rights_confirmed': True}, format='json').status_code, 400)
        self.assertEqual(self.client.put(image_path, {'image': encoded, 'rights_confirmed': True}, format='json').status_code, 204)
        self.assertIsNotNone(self.client.get(path).data[0]['image_updated_at'])
        response = self.client.get(image_path)
        self.assertEqual(response['Cache-Control'], 'private, no-store')
        with Image.open(io.BytesIO(base64.b64decode(response.data['image']))) as result:
            self.assertEqual(result.size, (1600, 89))
            self.assertEqual(len(result.getexif()), 0)
        self.client.force_authenticate(self.outsider)
        self.assertEqual(self.client.get(image_path).status_code, 403)
        self.assertEqual(self.client.put(image_path, {'image': encoded, 'rights_confirmed': True}, format='json').status_code, 403)
        self.client.force_authenticate(self.leader)
        self.assertEqual(self.client.put(image_path, {'image': encoded, 'rights_confirmed': True}, format='json').status_code, 204)
        self.assertEqual(GroupMediaImage.objects.get(media_id=media['id']).user, self.leader)
        self.assertEqual(self.client.delete(image_path).status_code, 204)
        self.assertIsNone(self.client.get(path).data[0]['image_updated_at'])

    def test_group_image_added_during_absence_is_not_visible(self):
        path = self.path() + 'group-media/'
        media = self.client.post(path, {
            'title': 'A video', 'url': 'https://example.org/video', 'media_type': 'movie', 'language': 'en',
        }, format='json').data
        image_path = path + f'{media["id"]}/image/'
        self.member_period.ended_at = timezone.now()
        self.member_period.save(update_fields=['ended_at'])
        GroupMediaImage.objects.create(media_id=media['id'], user=self.leader, data=b'example', created_at=timezone.now())
        Membership.objects.create(group=self.group, user=self.member)
        self.assertIsNone(self.client.get(path).data[0]['image_updated_at'])
        self.assertEqual(self.client.get(image_path).status_code, 404)
        self.assertEqual(self.client.delete(image_path).status_code, 404)
        self.assertTrue(GroupMediaImage.objects.filter(media_id=media['id']).exists())
        output = io.BytesIO()
        Image.new('RGB', (1, 1), 'blue').save(output, 'JPEG')
        image = base64.b64encode(output.getvalue()).decode('ascii')
        self.assertEqual(self.client.put(image_path, {'image': image, 'rights_confirmed': True}, format='json').status_code, 204)
        self.assertEqual(self.client.get(image_path).status_code, 200)

    def test_history_choice_requires_leader_approval_and_boolean(self):
        requests_path = f'/api/v1/groups/{self.group.id}/requests/'
        join_request = JoinRequest.objects.create(group=self.group, user=self.outsider)
        path = requests_path + f'{join_request.pk}/'
        self.assertEqual(self.client.post(path, {'approved': True, 'include_history': True}, format='json').status_code, 403)
        self.client.force_authenticate(self.leader)
        self.assertEqual(self.client.post(path, {'approved': False, 'include_history': True}, format='json').status_code, 400)
        self.assertEqual(self.client.post(path, {'approved': True, 'include_history': 'yes'}, format='json').status_code, 400)
        self.assertEqual(self.client.post(path, {'approved': False}, format='json').status_code, 204)
        self.assertFalse(Membership.objects.filter(group=self.group, user=self.outsider).exists())

    def test_group_media_is_limited_to_active_group_and_reused_on_repeat(self):
        path = self.path() + 'group-media/'
        data = {'title': 'A song', 'url': 'https://example.org/song', 'media_type': 'song', 'language': 'en'}
        self.assertEqual(self.client.post(path, data, format='json').status_code, 201)
        self.assertEqual(self.client.get(self.path(self.make_treatment()) + 'group-media/').data[0]['title'], 'A song')
        self.assertEqual(self.client.get(path)['Cache-Control'], 'private, no-store')
        other_group = StudyGroup.objects.create(name='Other', language='en')
        Membership.objects.create(group=other_group, user=self.member)
        other_treatment = GroupTreatment.objects.create(group=other_group, version=self.treatment.version)
        self.assertEqual(self.client.get(f'/api/v1/groups/{other_group.id}/treatments/{other_treatment.id}/group-media/').data, [])
        for field, value in (('url', 'javascript:alert(1)'), ('url', 'https://user:pass@example.org/'),
                             ('media_type', 'unrecognized'), ('title', '  ')):
            self.assertEqual(self.client.post(path, {**data, field: value}, format='json').status_code, 400)
        self.client.force_authenticate(self.outsider)
        self.assertEqual(self.client.get(path).status_code, 403)
        self.member_period.ended_at = timezone.now()
        self.member_period.save(update_fields=['ended_at'])
        self.client.force_authenticate(self.member)
        self.assertEqual(self.client.get(path).status_code, 200)
        self.assertEqual(self.client.post(path, data, format='json').status_code, 403)

    def test_group_media_accepts_shorts_and_existing_waj_videos(self):
        path = self.path() + 'group-media/'
        for media_type in ('shorts', 'wajvideo'):
            response = self.client.post(path, {
                'title': media_type, 'url': 'https://www.youtube.com/shorts/11kJeSU_jJg' if media_type == 'shorts' else 'https://example.org/wajvideo',
                'media_type': media_type, 'language': 'en',
            }, format='json')
            self.assertEqual(response.status_code, 201)
            self.assertEqual(response.data['media_type'], media_type)

    def test_group_shorts_validate_supported_link_formats_without_network(self):
        path = self.path() + 'group-media/'
        valid = (
            'https://www.youtube.com/shorts/11kJeSU_jJg?feature=share',
            'https://www.instagram.com/reel/C12Ab_cdEfg/',
            'https://www.instagram.com/reels/DhQNtYFN9iV',
            'https://www.tiktok.com/@praise.break163/video/7662173655295659277',
            'https://www.tiktok.com/@example/video/6718335390845095173',
            'https://vm.tiktok.com/ZMexample/',
            'https://www.facebook.com/reel/1234567890/',
            'https://www.facebook.com/share/r/abc123/',
        )
        invalid = (
            'https://example.org/short', 'https://www.youtube.com/watch?v=11kJeSU_jJg',
            'https://youtube.com/shorts/abc', 'https://youtube.com.evil.example/shorts/11kJeSU_jJg',
            'https://user:pass@youtube.com/shorts/11kJeSU_jJg', 'http://youtube.com/shorts/11kJeSU_jJg',
            'https://youtube.com:0/shorts/11kJeSU_jJg',
            'https://www.instagram.com/p/C12Ab_cdEfg/', 'https://www.tiktok.com/@example',
        )
        for url in valid + invalid:
            with self.subTest(url=url):
                response = self.client.post(path, {
                    'title': 'Short', 'url': url, 'media_type': 'shorts', 'language': 'en',
                }, format='json')
                self.assertEqual(response.status_code, 201 if url in valid else 400)

    def test_group_media_review_requires_confirmation_and_retries_same_submission(self):
        path = self.path() + 'group-media/'
        media = self.client.post(path, {'title': 'A song', 'url': 'https://example.org/song',
                                       'media_type': 'song', 'language': 'en'}, format='json').data
        review = path + f'{media["id"]}/review/'
        self.assertEqual(self.client.get(review).data['status'], 'not_submitted')
        self.assertEqual(self.client.post(review, {}, format='json').status_code, 400)
        with patch('core.group_step_media.website_review', side_effect=ReviewUnavailable('offline')) as request:
            self.assertEqual(self.client.post(review, {'rights_confirmed': True}, format='json').status_code, 503)
            submission_id = request.call_args.args[0].submission_id
        self.assertEqual(self.client.get(review).data['status'], 'failed')
        with patch('core.group_step_media.website_review', return_value={
            'status': 'pending', 'rejection_reason': '', 'removal_requested': False, 'is_public': False,
        }) as request:
            self.assertEqual(self.client.post(review, {'rights_confirmed': True}, format='json').data['status'], 'pending')
            self.assertEqual(request.call_args.args[0].submission_id, submission_id)
            self.assertEqual(self.client.post(review, {'rights_confirmed': True}, format='json').data['status'], 'pending')
            self.assertEqual(request.call_count, 2)
        with patch('core.group_step_media.website_review', return_value={
            'status': 'approved', 'rejection_reason': '', 'removal_requested': False, 'is_public': True,
        }):
            self.assertEqual(self.client.get(review).data['status'], 'approved')
        self.client.force_authenticate(self.outsider)
        self.assertEqual(self.client.get(review).status_code, 403)
        self.member_period.ended_at = timezone.now()
        self.member_period.save(update_fields=['ended_at'])
        self.client.force_authenticate(self.member)
        self.assertEqual(self.client.post(review, {'rights_confirmed': True}, format='json').status_code, 403)

    def test_group_media_deletion_requires_owner_or_leader_and_erases_discussion(self):
        Membership.objects.create(group=self.group, user=self.outsider)
        media = GroupStepMedia.objects.create(group=self.group, step_id=1, user=self.member, title='Example',
                                              url='https://example.org/video', media_type='song', language='en')
        GroupMediaSubmission.objects.create(media=media, submitted_by=self.member, status='approved')
        identity = group_media_identity(media)
        MediaMessage.objects.create(group=self.group, step_id=1, media_id=identity, group_media=True,
                                    user=self.member, kind='comment', text='A comment')
        MediaReaction.objects.create(group=self.group, step_id=1, media_id=identity, group_media=True,
                                     user=self.member, emoji='👍')
        path = self.path() + f'group-media/{media.pk}/'
        self.client.force_authenticate(self.outsider)
        self.assertFalse(self.client.get(self.path() + 'group-media/').data[0]['can_delete'])
        self.assertEqual(self.client.delete(path, {'confirmed': True}, format='json').status_code, 403)
        self.assertEqual(self.client.post('/api/v1/reports/', {
            'kind': 'group_media', 'id': media.pk, 'reason': 'other', 'explanation': '', 'confirmed': True,
            'expected_text': '', 'expected_image': False,
        }, format='json').status_code, 400)
        self.client.force_authenticate(self.leader)
        self.assertTrue(self.client.get(self.path() + 'group-media/').data[0]['can_delete'])
        self.assertEqual(self.client.delete(path, {}, format='json').status_code, 400)
        with patch('core.group_step_media.website_review') as website:
            self.assertEqual(self.client.delete(path, {'confirmed': True}, format='json').status_code, 204)
            website.assert_not_called()
        self.assertFalse(GroupStepMedia.objects.filter(pk=media.pk).exists())
        self.assertFalse(MediaMessage.objects.filter(media_id=identity, group_media=True).exists())
        self.assertFalse(MediaReaction.objects.filter(media_id=identity, group_media=True).exists())
        self.assertFalse(GroupMediaSubmission.objects.filter(media_id=media.pk).exists())
        own = GroupStepMedia.objects.create(group=self.group, step_id=1, user=self.member, title='Own',
                                            url='https://example.org/own', media_type='song', language='en')
        self.client.force_authenticate(self.member)
        self.assertTrue(self.client.get(self.path() + 'group-media/').data[0]['can_delete'])
        self.assertEqual(self.client.delete(self.path() + f'group-media/{own.pk}/',
                                            {'confirmed': True}, format='json').status_code, 204)

    def test_review_feedback_is_private_to_submitter_and_leaders(self):
        Membership.objects.create(group=self.group, user=self.outsider)
        media = GroupStepMedia.objects.create(group=self.group, step_id=1, user=self.leader, title='Example',
                                              url='https://example.org/video', media_type='song', language='en')
        GroupMediaSubmission.objects.create(media=media, submitted_by=self.member, status='pending')
        path = self.path() + f'group-media/{media.pk}/review/'
        result = {'status': 'approved', 'rejection_reason': '', 'removal_requested': False, 'is_public': True,
                  'applicant_feedback': 'Moved because it fits better.', 'published_step_id': 2}
        with patch('core.group_step_media.website_review', return_value=result):
            for user, allowed in ((self.member, True), (self.leader, True), (self.outsider, False)):
                self.client.force_authenticate(user)
                response = self.client.get(path)
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response.data['applicant_feedback'], result['applicant_feedback'] if allowed else None)
                self.assertEqual(response.data['published_step_id'], 2 if allowed else None)
                self.assertEqual(response['Cache-Control'], 'private, no-store')

    @override_settings(MOBILE_REVIEW_WEBSITE_URL='https://example.org', MOBILE_REVIEW_SERVICE_KEY='test-key')
    def test_review_transfer_contains_only_approved_fields(self):
        media = GroupStepMedia.objects.create(group=self.group, step_id=1, user=self.member, title='Example',
                                              url='https://example.org/video', media_type='song', language='en',
                                              author='Source creator')
        submission = GroupMediaSubmission.objects.create(media=media, submitted_by=self.member)
        with patch('core.group_step_media.build_opener') as opener:
            response = opener.return_value.open.return_value.__enter__.return_value
            response.read.return_value = (b'{"status":"pending","rejection_reason":"","removal_requested":false,'
                                          b'"is_public":false,"applicant_feedback":"","published_step_id":null}')
            self.assertEqual(website_review(submission, 'POST')['status'], 'pending')
            sent = opener.return_value.open.call_args.args[0]
            self.assertEqual(json.loads(sent.data), {'step_id': 1, 'title': 'Example', 'url': 'https://example.org/video',
                                                    'media_type': 'song', 'language': 'en', 'author': 'Source creator'})
        with override_settings(MOBILE_REVIEW_WEBSITE_URL='http://example.org'):
            with self.assertRaises(ReviewUnavailable):
                website_review(submission, 'POST')

    def test_submitted_media_cannot_be_withdrawn_from_the_app(self):
        media = GroupStepMedia.objects.create(group=self.group, step_id=1, user=self.member, title='Example',
                                              url='https://example.org/video', media_type='song', language='en')
        GroupMediaSubmission.objects.create(media=media, submitted_by=self.member, status='approved')
        path = self.path() + f'group-media/{media.pk}/review/removal/'
        with patch('core.group_step_media.website_review') as transfer:
            self.assertEqual(self.client.post(path, {'confirmed': True}, format='json').status_code, 404)
            transfer.assert_not_called()
        self.assertTrue(GroupMediaSubmission.objects.filter(media=media, status='approved').exists())

    def test_late_status_response_does_not_overwrite_newer_status(self):
        media = GroupStepMedia.objects.create(group=self.group, step_id=1, user=self.member, title='Example',
                                              url='https://example.org/video', media_type='song', language='en')
        submission = GroupMediaSubmission.objects.create(media=media, submitted_by=self.member, status='pending')

        def delayed(*args):
            GroupMediaSubmission.objects.filter(pk=submission.pk).update(status='approved')
            return {'status': 'pending', 'rejection_reason': '', 'removal_requested': False, 'is_public': False}

        with patch('core.group_step_media.website_review', side_effect=delayed):
            self.assertIsNone(submit_or_refresh(submission, 'GET'))
        submission.refresh_from_db()
        self.assertEqual(submission.status, 'approved')

    def test_only_author_can_edit_media_and_group_questions(self):
        for suffix in ('media/0/discussion/', 'questions/'):
            path = self.path() + suffix
            created = self.client.post(path, {'kind': 'question', 'text': 'Original?'}, format='json')
            message = created.data['messages'][0]
            self.assertTrue(message['own'])
            self.client.force_authenticate(self.leader)
            self.assertEqual(self.client.patch(path, {'id': message['id'], 'text': 'Not mine'}, format='json').status_code, 404)
            self.client.force_authenticate(self.member)
            self.assertEqual(self.client.patch(path, {'id': message['id'], 'text': 'Edited?'}, format='json').data['messages'][0]['text'],
                             'Edited?')
            self.assertEqual(self.client.patch(path, {'id': message['id'], 'text': ' '}, format='json').status_code, 400)
        self.assertEqual(self.client.get(self.path() + 'media/0/discussion/').data['messages'][0]['text'], 'Edited?')
        self.assertEqual(self.client.get(self.path() + 'questions/').data['messages'][0]['text'], 'Edited?')
        self.client.force_authenticate(self.outsider)
        self.assertEqual(self.client.get(self.path() + 'questions/').status_code, 403)
        self.member_period.ended_at = timezone.now()
        self.member_period.save(update_fields=['ended_at'])
        self.client.force_authenticate(self.member)
        self.assertEqual(self.client.patch(self.path() + 'questions/', {'id': message['id'], 'text': 'Late'},
                                           format='json').status_code, 403)

    def test_unread_counts_are_private_and_follow_membership_visibility(self):
        path = self.path() + 'media/0/discussion/'
        self.client.force_authenticate(self.leader)
        before = self.client.post(path, {'kind': 'comment', 'text': 'Hidden'}, format='json').data['messages'][0]['id']
        MediaMessage.objects.filter(pk=before).update(created_at=self.member_period.started_at - timedelta(seconds=1))
        question = self.client.post(path, {'kind': 'question', 'text': 'Question'}, format='json').data['messages'][-1]['id']
        comment = self.client.post(path, {'kind': 'comment', 'text': 'Comment'}, format='json').data['messages'][-1]['id']
        self.client.post(path, {'kind': 'reaction', 'emoji': '🎉'}, format='json')
        self.client.force_authenticate(self.member)
        progress = self.client.get(self.path() + 'progress/').data
        self.assertEqual(progress['summaries'][self.id1], {'reactions': {'🎉': 1},
                                                           'reactors': [{'user_id': self.leader.id, 'emoji': '🎉', 'name': ''}],
                                                           'own_reaction': '', 'unread': 2,
                                                           'unread_by_section': {'question': 1, 'comment': 1}})
        read = self.path() + 'media/0/read/'
        self.assertEqual(self.client.post(read, {'ids': [before]}, format='json').status_code, 403)
        self.assertEqual(self.client.post(read, {'ids': [question]}, format='json').data['unread'], 1)
        self.assertEqual(self.client.post(read, {'ids': [question]}, format='json').data['unread'], 1)
        self.assertEqual(self.client.post(read, {'ids': [comment]}, format='json').data['unread'], 0)
        self.client.force_authenticate(self.leader)
        self.assertEqual(self.client.get(self.path() + 'progress/').data['summaries'][self.id1]['unread'], 0)

    def test_unread_sections_follow_reply_threads_and_mark_read_independently(self):
        discussion = self.path() + 'media/0/discussion/'
        self.client.force_authenticate(self.leader)
        question = self.client.post(discussion, {'kind': 'question', 'text': 'Why?'}, format='json').data['messages'][0]
        comment = self.client.post(discussion, {'kind': 'comment', 'text': 'Thought'}, format='json').data['messages'][-1]
        answer = self.client.post(discussion, {'kind': 'comment', 'text': 'Answer', 'reply_to': question['id']}, format='json').data['messages'][-1]
        reply = self.client.post(discussion, {'kind': 'comment', 'text': 'Reply', 'reply_to': comment['id']}, format='json').data['messages'][-1]
        self.client.force_authenticate(self.member)
        summary = self.client.get(self.path() + 'progress/').data['summaries'][self.id1]
        self.assertEqual(summary['unread_by_section'], {'question': 2, 'comment': 2})
        read = self.path() + 'media/0/read/'
        response = self.client.post(read, {'ids': [question['id'], answer['id']]}, format='json')
        self.assertEqual(response.data, {'unread': 2, 'unread_by_section': {'question': 0, 'comment': 2}})
        response = self.client.post(read, {'ids': [comment['id'], reply['id']]}, format='json')
        self.assertEqual(response.data, {'unread': 0, 'unread_by_section': {'question': 0, 'comment': 0}})

    def test_group_question_unread_is_personal_and_respects_history(self):
        questions = self.path() + 'questions/'
        read = questions + 'read/'
        self.client.force_authenticate(self.leader)
        hidden = self.client.post(questions, {'kind': 'question', 'text': 'Earlier'}, format='json').data['messages'][0]
        MediaMessage.objects.filter(pk=hidden['id']).update(created_at=self.member_period.started_at - timedelta(seconds=1))
        question = self.client.post(questions, {'kind': 'question', 'text': 'Question'}, format='json').data['messages'][-1]
        reply = self.client.post(questions, {'kind': 'comment', 'text': 'Answer', 'reply_to': question['id']},
                                 format='json').data['messages'][-1]
        media_message = self.client.post(self.path() + 'media/0/discussion/', {
            'kind': 'question', 'text': 'Media question',
        }, format='json').data['messages'][0]
        self.assertEqual(self.client.get(self.path() + 'progress/').data['questions_unread'], 0)
        self.client.force_authenticate(self.member)
        self.assertEqual(self.client.get(self.path() + 'progress/').data['questions_unread'], 1)
        self.assertEqual(self.client.post(read, {'ids': [hidden['id']]}, format='json').status_code, 403)
        self.assertEqual(self.client.post(read, {'ids': [media_message['id']]}, format='json').status_code, 403)
        self.assertEqual(self.client.post(read, {'ids': [question['id']]}, format='json').data['unread'], 0)
        self.assertEqual(self.client.post(read, {'ids': [question['id']]}, format='json').data['unread'], 0)
        self.assertEqual(self.client.post(read, {'ids': [reply['id']]}, format='json').data['unread'], 0)
        self.assertEqual(self.client.get(self.path(self.make_treatment()) + 'progress/').data['questions_unread'], 0)
        self.assertEqual(self.client.get(self.path() + 'progress/').data['summaries'][self.id1]['unread'], 1)
        self.client.force_authenticate(self.outsider)
        self.assertEqual(self.client.get(self.path() + 'progress/').status_code, 403)
        self.assertEqual(self.client.post(read, {'ids': []}, format='json').status_code, 403)

    def test_sharing_a_group_question_is_immediate_idempotent_and_group_scoped(self):
        url = self.path() + 'questions/share/'
        payload = {'text': 'A shared reflection question?'}
        first = self.client.post(url, payload, format='json')
        self.assertEqual(first.status_code, 200)
        self.assertEqual(self.client.post(url, payload, format='json').data['messages'], first.data['messages'])
        self.assertEqual(MediaMessage.objects.filter(text=payload['text']).count(), 1)
        self.assertEqual(self.client.post(url, {'text': 'x' * 257}, format='json').status_code, 400)
        self.member_period.ended_at = timezone.now()
        self.member_period.save(update_fields=['ended_at'])
        self.assertEqual(self.client.post(url, {'text': 'No longer allowed'}, format='json').status_code, 403)
        self.client.force_authenticate(self.outsider)
        self.assertEqual(self.client.get(self.path() + 'questions/').status_code, 403)

    def test_message_names_follow_reaction_name_privacy(self):
        self.leader.first_name = 'Alex'
        self.leader.save(update_fields=['first_name'])
        self.client.force_authenticate(self.leader)
        for suffix in ('questions/', 'media/0/discussion/'):
            self.client.post(self.path() + suffix, {'kind': 'question', 'text': 'Question'}, format='json')
        self.client.force_authenticate(self.member)
        for suffix in ('questions/', 'media/0/discussion/'):
            self.assertEqual(self.client.get(self.path() + suffix).data['messages'][0]['name'], 'Alex')
        self.member_period.ended_at = timezone.now()
        self.member_period.save(update_fields=['ended_at'])
        self.assertIsNone(self.client.get(self.path() + 'questions/').data['messages'][0]['name'])
        Membership.objects.create(group=self.group, user=self.member)
        Membership.objects.filter(group=self.group, user=self.leader, ended_at__isnull=True).update(ended_at=timezone.now())
        self.assertIsNone(self.client.get(self.path() + 'questions/').data['messages'][0]['name'])
        self.client.force_authenticate(self.outsider)
        self.assertEqual(self.client.get(self.path() + 'questions/').status_code, 403)

    def test_reaction_names_respect_active_membership_and_history_gaps(self):
        path = self.path() + 'media/0/discussion/'
        self.leader.first_name = 'Alex'
        self.leader.save(update_fields=['first_name'])
        self.client.force_authenticate(self.leader)
        self.client.post(path, {'kind': 'reaction', 'emoji': '👍'}, format='json')
        self.client.force_authenticate(self.member)
        self.assertEqual(self.client.get(path).data['reactions'][0]['name'], 'Alex')
        self.member_period.ended_at = timezone.now()
        self.member_period.save(update_fields=['ended_at'])
        self.leader.first_name = 'New name'
        self.leader.save(update_fields=['first_name'])
        self.client.force_authenticate(self.leader)
        self.client.post(path, {'kind': 'reaction', 'emoji': '🎉'}, format='json')
        self.client.force_authenticate(self.member)
        reaction = self.client.get(path).data['reactions'][0]
        self.assertEqual((reaction['emoji'], reaction['name']), ('👍', None))
        Membership.objects.create(group=self.group, user=self.member)
        reaction = self.client.get(path).data['reactions'][0]
        self.assertEqual((reaction['emoji'], reaction['name']), ('👍', 'New name'))
        Membership.objects.filter(group=self.group, user=self.leader, ended_at__isnull=True).update(ended_at=timezone.now())
        self.assertIsNone(self.client.get(path).data['reactions'][0]['name'])
        self.client.force_authenticate(self.outsider)
        self.assertEqual(self.client.get(path).status_code, 403)

    def test_edit_history_does_not_reveal_changes_during_membership_absence(self):
        path = self.path() + 'media/0/discussion/'
        self.client.force_authenticate(self.leader)
        message_id = self.client.post(path, {'kind': 'comment', 'text': 'Original'}, format='json').data['messages'][0]['id']
        self.client.patch(path, {'id': message_id, 'text': 'Visible edit'}, format='json')
        self.member_period.ended_at = timezone.now()
        self.member_period.save(update_fields=['ended_at'])
        self.client.patch(path, {'id': message_id, 'text': 'During absence'}, format='json')
        self.client.force_authenticate(self.member)
        self.assertEqual(self.client.get(path).data['messages'][0]['text'], 'Visible edit')
        Membership.objects.create(group=self.group, user=self.member)
        self.assertEqual(self.client.get(path).data['messages'][0]['text'], 'Visible edit')
        self.client.force_authenticate(self.leader)
        self.client.patch(path, {'id': message_id, 'text': 'After rejoining'}, format='json')
        self.client.force_authenticate(self.member)
        self.assertEqual(self.client.get(path).data['messages'][0]['text'], 'After rejoining')

    def test_deletion_permissions_and_unread_counts(self):
        discussion = self.path() + 'media/0/discussion/'
        questions = self.path() + 'questions/'
        self.client.force_authenticate(self.leader)
        media_id = self.client.post(discussion, {'kind': 'comment', 'text': 'Media comment'}, format='json').data['messages'][0]['id']
        self.client.force_authenticate(self.member)
        self.assertEqual(self.client.get(self.path() + 'progress/').data['summaries'][self.id1]['unread'], 1)
        self.assertFalse(self.client.get(discussion).data['messages'][0]['can_delete'])
        self.assertEqual(self.client.delete(discussion, {'id': media_id}, format='json').status_code, 403)
        question_id = self.client.post(questions, {'kind': 'question', 'text': 'Question'}, format='json').data['messages'][0]['id']
        self.client.force_authenticate(self.leader)
        self.assertTrue(self.client.get(questions).data['messages'][0]['can_delete'])
        self.assertEqual(self.client.delete(questions, {'id': question_id}, format='json').data['messages'], [])
        self.assertEqual(self.client.delete(discussion, {'id': media_id}, format='json').data['messages'], [])
        self.client.force_authenticate(self.member)
        self.assertEqual(self.client.get(self.path() + 'progress/').data['summaries'][self.id1]['unread'], 0)
        self.assertEqual(self.client.post(discussion, {'kind': 'comment', 'text': 'Reply', 'reply_to': media_id},
                                          format='json').status_code, 404)
        self.client.force_authenticate(self.outsider)
        self.assertEqual(self.client.delete(questions, {'id': question_id}, format='json').status_code, 403)

    def test_deletion_during_absence_preserves_only_last_visible_version(self):
        path = self.path() + 'questions/'
        question_id = self.client.post(path, {'kind': 'question', 'text': 'Original'}, format='json').data['messages'][0]['id']
        self.member_period.ended_at = timezone.now()
        self.member_period.save(update_fields=['ended_at'])
        self.client.force_authenticate(self.leader)
        self.client.delete(path, {'id': question_id}, format='json')
        self.client.force_authenticate(self.member)
        self.assertEqual(self.client.get(path).data['messages'][0]['text'], 'Original')
        self.assertEqual(self.client.delete(path, {'id': question_id}, format='json').status_code, 403)
        Membership.objects.create(group=self.group, user=self.member)
        self.assertEqual(self.client.get(path).data['messages'][0]['text'], 'Original')
        self.assertEqual(self.client.patch(path, {'id': question_id, 'text': 'Change'}, format='json').status_code, 404)

    def test_discussion_repeats_safely_and_respects_membership_periods(self):
        path = self.path() + 'media/0/discussion/'
        self.client.force_authenticate(self.leader)
        first = self.client.post(path, {'kind': 'question', 'text': 'Before joining'}, format='json')
        first_id = first.data['messages'][0]['id']
        earlier = self.member_period.started_at - timedelta(seconds=2)
        MediaMessage.objects.filter(pk=first_id).update(created_at=earlier)
        self.client.post(path, {'kind': 'reaction', 'emoji': '👍'}, format='json')
        MediaReaction.objects.filter(user=self.leader).update(created_at=earlier)
        self.client.force_authenticate(self.member)
        self.assertEqual(self.client.get(path).data['messages'], [])
        self.assertEqual(self.client.get(path).data['reactions'], [])
        self.assertEqual(self.client.post(path, {'kind': 'comment', 'text': 'No access', 'reply_to': first_id},
                                          format='json').status_code, 404)
        response = self.client.post(path, {'kind': 'comment', 'text': 'Visible'}, format='json')
        visible_id = response.data['messages'][0]['id']
        self.client.post(path, {'kind': 'reaction', 'emoji': '👍'}, format='json')
        self.client.force_authenticate(self.leader)
        self.client.post(path, {'kind': 'reaction', 'emoji': '❤️'}, format='json')
        self.client.force_authenticate(self.member)
        repeated_path = self.path(self.make_treatment()) + 'media/0/discussion/'
        self.assertEqual(self.client.get(repeated_path).data['messages'][0]['id'], visible_id)
        self.assertEqual(self.client.get(repeated_path).data['own_reaction'], '👍')
        self.member_period.ended_at = timezone.now()
        self.member_period.save(update_fields=['ended_at'])
        self.assertEqual(self.client.post(path, {'kind': 'comment', 'text': 'Denied'}, format='json').status_code, 403)
        self.client.force_authenticate(self.leader)
        self.client.post(path, {'kind': 'comment', 'text': 'During absence'}, format='json')
        self.client.post(path, {'kind': 'reaction', 'emoji': '🙏'}, format='json')
        Membership.objects.create(group=self.group, user=self.member)
        self.client.force_authenticate(self.member)
        self.assertEqual([item['text'] for item in self.client.get(path).data['messages']], ['Visible'])
        self.assertEqual({item['emoji'] for item in self.client.get(path).data['reactions']}, {'❤️', '👍'})
        self.client.force_authenticate(self.outsider)
        self.assertEqual(self.client.get(path).status_code, 403)

    def test_legacy_matching_is_unique_and_remains_stable_after_catalog_change(self):
        old = dict(self.document['steps'][0])
        old['media'] = [{key: value for key, value in item.items() if key != 'id'} for item in old['media']]
        treatment = self.make_treatment(old)
        path = self.path(treatment) + 'progress/'
        self.assertEqual(self.client.get(path).data['media'][0]['id'], self.id1)
        self.document['steps'][0]['media'][0]['id'] = 'media00003'
        self.catalog.document = self.document
        self.catalog.save(update_fields=['document'])
        self.assertEqual(self.client.get(path).data['media'][0]['id'], self.id1)
        ambiguous = dict(old)
        ambiguous['media'] = [old['media'][0], old['media'][0]]
        response = self.client.get(self.path(self.make_treatment(ambiguous)) + 'progress/')
        self.assertEqual([item['id'] for item in response.data['media']], [None, None])

    def test_account_deletion_removes_authored_contributions(self):
        path = self.path() + 'media/0/discussion/'
        self.client.post(path, {'kind': 'comment', 'text': 'A message'}, format='json')
        self.client.post(path, {'kind': 'reaction', 'emoji': '🙏'}, format='json')
        self.member.delete()
        self.client.force_authenticate(self.leader)
        self.assertEqual(self.client.get(path).data, {'messages': [], 'reactions': [], 'own_reaction': ''})

    def test_expanded_emoji_can_be_saved_changed_and_removed(self):
        path = self.path() + 'media/0/discussion/'
        response = self.client.post(path, {'kind': 'reaction', 'emoji': '🎉'}, format='json')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['own_reaction'], '🎉')
        self.assertEqual(self.client.post(path, {'kind': 'reaction', 'emoji': 'not-an-emoji'}, format='json').status_code, 400)
        self.assertEqual(self.client.post(path, {'kind': 'reaction', 'emoji': '🕊️'}, format='json').data['own_reaction'], '🕊️')
        self.assertEqual(self.client.post(path, {'kind': 'reaction', 'emoji': ''}, format='json').data['reactions'], [])

    def test_former_member_archive_excludes_later_treatments_and_is_read_only(self):
        discussion = self.path() + 'media/0/discussion/'
        self.client.post(discussion, {'kind': 'comment', 'text': 'Visible'}, format='json')
        before = self.make_treatment()
        GroupTreatment.objects.filter(pk=before.pk).update(
            selected_at=self.member_period.started_at - timedelta(days=2),
            completed_at=self.member_period.started_at - timedelta(days=1),
        )
        self.client.post(self.path(before) + 'media/0/discussion/',
                         {'kind': 'comment', 'text': 'On an earlier treatment'}, format='json')
        self.member_period.ended_at = timezone.now()
        self.member_period.save(update_fields=['ended_at'])
        after = self.make_treatment()
        self.client.force_authenticate(self.outsider)
        self.assertEqual(self.client.get(f'/api/v1/groups/archive/{self.group.id}/treatments/').status_code, 403)
        self.client.force_authenticate(self.member)
        response = self.client.get('/api/v1/groups/archive/')
        self.assertEqual(response.data, [{'id': self.group.id, 'name': self.group.name}])
        self.assertEqual(response['Cache-Control'], 'private, no-store')
        response = self.client.get(f'/api/v1/groups/archive/{self.group.id}/treatments/')
        self.assertEqual([item['id'] for item in response.data], [self.treatment.id, before.id])
        self.assertIsNone(response.data[0]['completed_at'])
        self.assertEqual(self.client.get(self.path(before) + 'progress/').status_code, 200)
        self.assertEqual(self.client.get(self.path(after) + 'progress/').status_code, 403)
        self.assertFalse(self.client.get(self.path() + 'progress/').data['can_write'])
        self.assertEqual(self.client.get(discussion).data['messages'][0]['text'], 'Visible')
        self.assertIn('On an earlier treatment', [
            item['text'] for item in self.client.get(self.path(before) + 'media/0/discussion/').data['messages']
        ])
        self.assertEqual(self.client.post(discussion, {'kind': 'reaction', 'emoji': '👍'}, format='json').status_code, 403)
        Membership.objects.create(group=self.group, user=self.member)
        self.assertEqual(self.client.get('/api/v1/groups/archive/').data, [])
        self.assertEqual(self.client.get(f'/api/v1/groups/archive/{self.group.id}/treatments/').status_code, 403)
