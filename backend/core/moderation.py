import base64

from django.contrib.auth import get_user_model
from django.db import transaction
from django.http import Http404
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response
from rest_framework.views import APIView

from core import models
from core.conversations import accessible_conversations, group_context
from core.group_step_media import group_media_identity
from core.media_interactions import media_identities, no_store, treatment_visibility, visible_messages, visible_periods
from core.privacy import privacy_transaction
from core.privacy_actions import CONTENT_MODELS, account_identity, privacy_event
from core.terms import AcceptedTerms


class ReportSerializer(serializers.Serializer):
    kind = serializers.ChoiceField(choices=('channel', 'private', 'media'))
    id = serializers.IntegerField(min_value=1, max_value=9223372036854775807)
    reason = serializers.ChoiceField(choices=('harassment', 'privacy', 'rights', 'spam', 'other'))
    explanation = serializers.CharField(max_length=1000, allow_blank=True, default='')
    expected_text = serializers.CharField(max_length=5000, allow_blank=True, trim_whitespace=False)
    expected_image = serializers.BooleanField()
    confirmed = serializers.BooleanField()

    def validate_confirmed(self, value):
        if not value:
            raise serializers.ValidationError('Confirm sharing only this contribution with the app administrator.')
        return value


def selected_contribution(request, kind, pk):
    source = get_object_or_404(CONTENT_MODELS[kind], pk=pk)
    periods = None
    if kind == 'private':
        conversation = get_object_or_404(models.PrivateConversation.objects.select_for_update(), pk=source.conversation_id)
        source = get_object_or_404(CONTENT_MODELS[kind].objects.select_for_update(), pk=pk)
        if request.user.pk not in (conversation.participant_a_id, conversation.participant_b_id) or source.deleted_at is not None:
            raise Http404
    else:
        group_id = source.conversation.group_id if kind == 'channel' else source.group_id
        group, periods, active = group_context(request, group_id)
        if kind == 'channel':
            if not accessible_conversations(group, periods, active).filter(pk=source.conversation_id).exists():
                raise Http404
        else:
            treatments = models.GroupTreatment.objects.filter(
                treatment_visibility(periods), group=group, version__step_id=source.step_id,
            ).select_related('version')
            if not treatments.exists():
                raise Http404
            if source.media_id is not None:
                if source.group_media:
                    allowed = any(
                        group_media_identity(item) == source.media_id for item in models.GroupStepMedia.objects.filter(
                            visible_periods(periods), group=group, step_id=source.step_id,
                        )
                    )
                else:
                    allowed = any(
                        str(item['id']) == str(source.media_id)
                        for treatment in treatments for item in media_identities(treatment)
                    )
                if not allowed:
                    raise Http404
        if not CONTENT_MODELS[kind].objects.filter(visible_messages(periods), pk=pk).exists():
            raise Http404
    source = get_object_or_404(CONTENT_MODELS[kind].objects.select_for_update(), pk=pk)
    edits = source.edits.all()
    if periods is not None:
        edits = edits.filter(visible_periods(periods))
    latest = edits.order_by('-created_at', '-id').first()
    image = getattr(source, 'image', None)
    return source, latest.text if latest is not None else source.text, image.data if image is not None else None


class ContentReportView(APIView):
    permission_classes = [AcceptedTerms]

    @transaction.atomic
    def post(self, request):
        serializer = ReportSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        source, text, image = selected_contribution(request, data['kind'], data['id'])
        if text != data['expected_text'] or (image is not None) != data['expected_image']:
            return no_store(Response({'detail': 'The contribution has changed. Reload it before reporting.'}, status=409))
        report, created = models.ContentReport.objects.get_or_create(
            source_kind=data['kind'], source_id=source.storage_id, reporter=request.user, status='pending',
            defaults={'author_id': source.user_id, 'text': text, 'image': image,
                      'reason': data['reason'], 'explanation': data['explanation']},
        )
        return no_store(Response({'id': report.pk, 'status': report.status}, status=201 if created else 200))


def require_administrator(request):
    if not get_user_model().objects.filter(pk=request.user.pk, is_active=True, is_superuser=True).exists():
        raise PermissionDenied('Only the app administrator can handle content reports.')


class ReportAdministrationView(APIView):
    permission_classes = [AcceptedTerms]

    def get(self, request, report_id=None):
        require_administrator(request)
        if report_id is not None:
            report = get_object_or_404(models.ContentReport, pk=report_id)
            return no_store(Response({
                'id': report.pk, 'kind': report.source_kind, 'reason': report.reason, 'explanation': report.explanation,
                'text': report.text, 'image': base64.b64encode(report.image).decode('ascii') if report.image else None,
                'status': report.status, 'created_at': report.created_at,
            }))
        reports = models.ContentReport.objects.filter(status='pending').order_by('id')
        after = request.query_params.get('after')
        if after is not None:
            reports = reports.filter(pk__gt=serializers.IntegerField(
                min_value=1, max_value=9223372036854775807,
            ).run_validation(after))
        page = list(reports[:51])
        return no_store(Response({
            'reports': [{'id': item.pk, 'kind': item.source_kind, 'reason': item.reason, 'created_at': item.created_at}
                        for item in page[:50]],
            'next_after': page[49].pk if len(page) > 50 else None,
        }))

    def post(self, request, report_id):
        require_administrator(request)
        action = serializers.ChoiceField(choices=('dismiss', 'erase')).run_validation(request.data.get('action'))
        if request.data.get('confirmed') is not True:
            return no_store(Response({'detail': 'Explicit confirmation is required.'}, status=400))
        with privacy_transaction() as journal:
            require_administrator(request)
            report = get_object_or_404(models.ContentReport.objects.select_for_update(), pk=report_id)
            if report.status == 'removed' or (report.status == 'resolved' and action == 'dismiss'):
                return no_store(Response(status=204))
            if action == 'erase':
                journal.append(privacy_event(
                    'content', source_kind=report.source_kind, source_id=str(report.source_id),
                    actor=str(account_identity(request.user).storage_id),
                ))
                journal.apply_pending()
            else:
                report.status = 'resolved'
                report.resolved_at = timezone.now()
                report.resolved_by = request.user
                report.save(update_fields=['status', 'resolved_at', 'resolved_by'])
        return no_store(Response(status=204))
