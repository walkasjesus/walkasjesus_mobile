from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.test import APIClient

from core.group_step_media import ReviewUnavailable
from core.models import ActiveCatalog, QuestionSubmission
from core.tests import accept_terms, catalog


class QuestionReviewTests(TestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user(username='one', first_name='A Person')
        self.other = get_user_model().objects.create_user(username='two', first_name='Other')
        accept_terms(self.user, self.other)
        ActiveCatalog.objects.create(pk=1, revision='test', document=catalog())
        self.client = APIClient()
        self.client.force_authenticate(self.user)
        self.path = '/api/v1/steps/1/question-proposals/'
        self.payload = {'text': 'A question?', 'language': 'en', 'confirmed': True}

    @patch('core.question_review.review_request')
    def test_explicit_consent_retry_idempotence_and_status(self, review):
        self.assertEqual(self.client.post(self.path, {**self.payload, 'confirmed': False}, format='json').status_code, 400)
        review.side_effect = ReviewUnavailable('offline')
        self.assertEqual(self.client.post(self.path, self.payload, format='json').status_code, 503)
        item = QuestionSubmission.objects.get()
        self.assertEqual(item.status, 'failed')
        path, method, payload = review.call_args.args
        self.assertEqual(path, f'question-review/{item.submission_id}/')
        self.assertEqual(method, 'POST')
        self.assertEqual(payload, {'step_id': 1, 'text': 'A question?', 'language': 'en', 'submitter_name': 'A Person'})
        review.side_effect = None
        review.return_value = {'status': 'pending', 'reason': ''}
        self.assertEqual(self.client.post(self.path, self.payload, format='json').data['status'], 'pending')
        self.assertEqual(QuestionSubmission.objects.count(), 1)
        review.return_value = {'status': 'rejected', 'reason': 'Please revise.'}
        response = self.client.post(f'{self.path}{item.pk}/refresh/')
        self.assertEqual(response.data['status'], 'rejected')
        self.assertEqual(response.data['reason'], 'Please revise.')
        self.assertEqual(review.call_args.args[1], 'GET')
        self.assertEqual(self.client.get(self.path)['Cache-Control'], 'private, no-store')

    @patch('core.question_review.review_request', return_value={'status': 'pending', 'reason': ''})
    def test_proposals_are_private_and_no_group_is_required(self, review):
        response = self.client.post(self.path, self.payload, format='json')
        item_id = response.data['id']
        self.client.force_authenticate(self.other)
        self.assertEqual(self.client.get(self.path).data, [])
        self.assertEqual(self.client.post(f'{self.path}{item_id}/refresh/').status_code, 404)
        self.client.force_authenticate(None)
        self.assertIn(self.client.get(self.path).status_code, (401, 403))
