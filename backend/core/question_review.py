import logging
import re

from django.contrib.auth import get_user_model
from django.db import transaction
from django.shortcuts import get_object_or_404
from rest_framework import serializers
from core.terms import AcceptedTerms
from rest_framework.response import Response
from rest_framework.views import APIView

from core.group_step_media import ReviewUnavailable, review_request
from core.media_interactions import no_store
from core.models import ActiveCatalog, QuestionSubmission


logger = logging.getLogger(__name__)


class ProposalSerializer(serializers.Serializer):
    text = serializers.CharField(max_length=256)
    language = serializers.RegexField(re.compile(r'^[a-z]{2,3}(?:-[a-z0-9]{2,4})?$'), max_length=8)
    confirmed = serializers.BooleanField()

    def validate_confirmed(self, value):
        if not value:
            raise serializers.ValidationError('Confirmation is required.')
        return value


def representation(item):
    return {'id': item.pk, 'text': item.text, 'language': item.language, 'status': item.status,
            'reason': item.reason, 'created_at': item.created_at.isoformat()}


def send_or_refresh(item):
    method = 'POST' if item.status in ('unsent', 'failed') else 'GET'
    payload = {'step_id': item.step_id, 'text': item.text, 'language': item.language,
               'submitter_name': item.submitter_name}
    try:
        result = review_request(f'question-review/{item.submission_id}/', method, payload)
        if (not isinstance(result, dict) or result.get('status') not in ('pending', 'approved', 'rejected') or
                not isinstance(result.get('reason'), str) or len(result['reason']) > 256):
            raise ReviewUnavailable('Invalid review response.')
    except ReviewUnavailable:
        logger.warning('Website question review request failed.')
        if method == 'POST':
            QuestionSubmission.objects.filter(pk=item.pk, status__in=('unsent', 'failed')).update(status='failed')
        return False
    changed = QuestionSubmission.objects.filter(pk=item.pk, status=item.status, reason=item.reason).update(
        status=result['status'], reason=result['reason'],
    )
    if not changed:
        logger.info('Concurrent website question review update; retry required.')
        return False
    try:
        item.refresh_from_db()
    except QuestionSubmission.DoesNotExist:
        logger.info('The question proposal was erased during website review.')
        return False
    return True


class QuestionSubmissionListView(APIView):
    permission_classes = [AcceptedTerms]

    def get(self, request, step_id):
        items = QuestionSubmission.objects.filter(user=request.user, step_id=step_id).order_by('-created_at', '-id')
        return no_store(Response([representation(item) for item in items[:100]]))

    def post(self, request, step_id):
        if request.data.get('confirmed') is not True:
            return no_store(Response({'detail': 'Confirmation is required.'}, status=400))
        serializer = ProposalSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        catalog = ActiveCatalog.objects.filter(pk=1).first()
        if not catalog or not any(step['id'] == step_id for step in catalog.document['steps']):
            return no_store(Response({'detail': 'Step not available.'}, status=400))
        values = serializer.validated_data
        with transaction.atomic():
            user = get_object_or_404(get_user_model().objects.select_for_update(), pk=request.user.pk, is_active=True)
            name = user.first_name.strip()
            if not name:
                return no_store(Response({'detail': 'A profile name is required.'}, status=400))
            item, _ = QuestionSubmission.objects.get_or_create(
                user=user, step_id=step_id, text=values['text'], language=values['language'],
                defaults={'submitter_name': name},
            )
        if not send_or_refresh(item):
            return no_store(Response({'detail': 'Review request failed. It can be retried.'}, status=503))
        return no_store(Response(representation(item)))


class QuestionSubmissionRefreshView(APIView):
    permission_classes = [AcceptedTerms]

    def post(self, request, step_id, submission_id):
        item = get_object_or_404(QuestionSubmission, user=request.user, step_id=step_id, pk=submission_id)
        if not send_or_refresh(item):
            return no_store(Response({'detail': 'Review request failed. It can be retried.'}, status=503))
        return no_store(Response(representation(item)))
