import base64
import re
import ipaddress
import json
import logging
import uuid
from urllib.error import HTTPError, URLError
from urllib.request import HTTPRedirectHandler, Request, build_opener
from urllib.parse import urlsplit

from django.conf import settings
from django.db import transaction
from django.db.models import OuterRef, Subquery
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied
from core.terms import AcceptedTerms
from rest_framework.response import Response
from rest_framework.views import APIView

from core.media_interactions import (
    MediaDiscussionView, MediaMessageImageView, MediaReadView, context, media_summaries, no_store, visible_periods,
)
from core.images import GroupMediaImageSerializer
from core.models import GroupMediaImage, GroupMediaSubmission, GroupStepMedia, TreatmentProgress
from core.privacy import privacy_transaction
from core.privacy_actions import account_identity, privacy_event
from core.shorts_urls import is_short_video_url
from core.youtube import youtube_preview, youtube_video_id
from core.instagram import instagram_embed, instagram_reel_url


MEDIA_TYPES = ('song', 'movie', 'shortmovie', 'shorts', 'wajvideo', 'sermon', 'podcast', 'testimony', 'blog', 'book')
logger = logging.getLogger(__name__)


class ReviewUnavailable(Exception):
    pass


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def review_request(path, method, payload):
    base = settings.MOBILE_REVIEW_WEBSITE_URL.rstrip('/')
    key = settings.MOBILE_REVIEW_SERVICE_KEY
    try:
        parsed = urlsplit(base)
        try:
            local = parsed.hostname == 'localhost' or ipaddress.ip_address(parsed.hostname or '').is_loopback
        except ValueError:
            local = False
        if (not key or not parsed.hostname or parsed.username or parsed.password or parsed.query or parsed.fragment or
                not (parsed.scheme == 'https' or (settings.DEBUG and parsed.scheme == 'http' and local))):
            raise ReviewUnavailable('Review service is not configured securely.')
        request = Request(
            f'{base}/api/mobile/v1/{path}',
            data=json.dumps(payload).encode('utf-8') if method != 'GET' else None,
            headers={'Authorization': f'Bearer {key}', 'Content-Type': 'application/json'},
            method=method,
        )
        with build_opener(NoRedirect()).open(request, timeout=5) as response:
            body = response.read(16385)
        if len(body) > 16384:
            raise ReviewUnavailable('Review response is too large.')
        return json.loads(body)
    except (HTTPError, URLError, TimeoutError, ValueError, UnicodeDecodeError) as error:
        raise ReviewUnavailable('Review service request failed.') from error


def website_review(submission, method):
    media = submission.media
    payload = {'step_id': media.step_id, 'title': media.title, 'url': media.url,
               'media_type': media.media_type, 'language': media.language}
    if media.author:
        payload['author'] = media.author
    data = review_request(
        f'media-review/{submission.submission_id}/', method, payload,
    )
    if (not isinstance(data, dict) or data.get('status') not in ('pending', 'approved', 'rejected') or
            not isinstance(data.get('rejection_reason'), str) or len(data['rejection_reason']) > 64 or
            not isinstance(data.get('applicant_feedback'), str) or len(data['applicant_feedback']) > 1000 or
            not (data.get('published_step_id') is None or
                 (type(data['published_step_id']) is int and 1 <= data['published_step_id'] <= 77)) or
            not isinstance(data.get('removal_requested'), bool) or not isinstance(data.get('is_public'), bool)):
        raise ReviewUnavailable('Invalid review response.')
    return data


def submit_or_refresh(submission, method):
    try:
        result = website_review(submission, method)
    except ReviewUnavailable:
        logger.warning('Website media review request failed.')
        if method == 'POST' and submission.status in ('unsent', 'failed'):
            GroupMediaSubmission.objects.filter(pk=submission.pk, status__in=('unsent', 'failed')).update(status='failed')
        return None
    updated = GroupMediaSubmission.objects.filter(
        pk=submission.pk, status=submission.status, rejection_reason=submission.rejection_reason,
    ).update(status=result['status'], rejection_reason=result['rejection_reason'])
    if not updated:
        logger.info('Concurrent website media review update; retry required.')
        return None
    return result


class GroupStepMediaSerializer(serializers.ModelSerializer):
    media_type = serializers.ChoiceField(choices=MEDIA_TYPES)
    language = serializers.CharField(max_length=8)

    class Meta:
        model = GroupStepMedia
        fields = ('id', 'title', 'author', 'url', 'media_type', 'language', 'created_at')
        read_only_fields = ('id', 'created_at')

    def validate_url(self, value):
        parsed = urlsplit(value)
        if parsed.scheme not in ('http', 'https') or not parsed.hostname or parsed.username or parsed.password:
            raise serializers.ValidationError('Use an HTTP or HTTPS link without credentials.')
        return value

    def validate_language(self, value):
        if value != 'any' and not re.fullmatch(r'[a-z]{2,3}(?:-[a-z0-9]{2,4})?', value):
            raise serializers.ValidationError('Use a valid language code.')
        return value

    def validate(self, attrs):
        if attrs.get('media_type') == 'shorts' and not is_short_video_url(attrs.get('url')):
            raise serializers.ValidationError({'url': 'Use a valid short-video link.'})
        return attrs


class GroupStepMediaView(APIView):
    permission_classes = [AcceptedTerms]

    @transaction.atomic
    def get(self, request, group_id, treatment_id):
        group, treatment, periods, active = context(request, group_id, treatment_id)
        leader = any(period.ended_at is None and period.leader for period in periods)
        media = list(GroupStepMedia.objects.filter(
            visible_periods(periods), group=group, step_id=treatment.version.step_id,
        ).annotate(image_updated_at=Subquery(GroupMediaImage.objects.filter(
            visible_periods(periods), media_id=OuterRef('pk'),
        ).values('created_at')[:1])).order_by('created_at', 'id'))
        identities = [str(group_media_identity(item)) for item in media]
        summaries = media_summaries(group.pk, treatment.version.step_id, identities, periods, request.user, group_media=True)
        statuses = dict(TreatmentProgress.objects.filter(
            treatment=treatment, user=request.user, key__in=[f'group:{item.pk}' for item in media],
        ).values_list('key', 'status'))
        result = GroupStepMediaSerializer(media, many=True).data
        for item, data in zip(media, result):
            data['summary'] = summaries[str(group_media_identity(item))]
            data['status'] = statuses.get(f'group:{item.pk}')
            data['image_updated_at'] = item.image_updated_at.isoformat() if item.image_updated_at else None
            data['can_delete'] = active and (leader or item.user_id == request.user.pk)
            data['youtube_short_player'] = item.media_type == 'shorts' and youtube_video_id(item.url) is not None
            data['youtube_identified_player'] = data['youtube_short_player']
        return no_store(Response(result))

    @transaction.atomic
    def post(self, request, group_id, treatment_id):
        group, treatment, _, _ = context(request, group_id, treatment_id, write=True)
        serializer = GroupStepMediaSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        media = serializer.save(group=group, step_id=treatment.version.step_id, user=request.user)
        TreatmentProgress.objects.create(
            treatment=treatment, user=request.user, key=f'group:{media.pk}', status='viewed',
        )
        return no_store(Response(GroupStepMediaSerializer(media).data, status=201))

    @transaction.atomic
    def put(self, request, group_id, treatment_id):
        group, treatment, periods, _ = context(request, group_id, treatment_id, write=True)
        serializer = GroupMediaBulkProgressSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        ids = set(serializer.validated_data['ids'])
        visible_ids = set(GroupStepMedia.objects.filter(
            visible_periods(periods), group=group, step_id=treatment.version.step_id, pk__in=ids,
        ).values_list('pk', flat=True))
        if ids != visible_ids:
            return no_store(Response({'detail': 'Unknown or unavailable group media.'}, status=400))
        status = serializer.validated_data['status']
        keys = {f'group:{media_id}' for media_id in ids}
        progress = TreatmentProgress.objects.filter(treatment=treatment, user=request.user, key__in=keys)
        if status == 'pending':
            progress.delete()
        else:
            existing = set(progress.values_list('key', flat=True))
            progress.update(status=status)
            TreatmentProgress.objects.bulk_create([
                TreatmentProgress(treatment=treatment, user=request.user, key=key, status=status)
                for key in keys - existing
            ])
        return no_store(Response({'statuses': {str(media_id): None if status == 'pending' else status for media_id in ids}}))


def group_media_identity(media):
    return uuid.uuid5(uuid.NAMESPACE_URL, f'walkasjesus:group-media:{media.group_id}:{media.step_id}:{media.pk}')


def group_media_context(request, group_id, treatment_id, media_id, *, write=True):
    group, treatment, periods, active = context(request, group_id, treatment_id, write=write)
    media = get_object_or_404(
        GroupStepMedia.objects.filter(visible_periods(periods)),
        group=group, step_id=treatment.version.step_id, pk=media_id,
    )
    return group, treatment, periods, active, media


class GroupMediaContextMixin:
    group_media = True

    def get_context(self, request, group_id, treatment_id, index, *, write=False):
        group, treatment, periods, active, media = group_media_context(request, group_id, treatment_id, index, write=write)
        return group, treatment, periods, active, str(group_media_identity(media))


class GroupMediaYouTubePreviewView(APIView):
    permission_classes = [AcceptedTerms]

    def get(self, request, group_id, treatment_id, media_id):
        _, _, _, _, media = group_media_context(request, group_id, treatment_id, media_id, write=False)
        video_id = youtube_video_id(media.url)
        if not video_id:
            return no_store(Response({'detail': 'This link is not a YouTube video.'}, status=404))
        return no_store(youtube_preview(video_id))


class GroupMediaInstagramEmbedView(APIView):
    permission_classes = [AcceptedTerms]

    def get(self, request, group_id, treatment_id, media_id):
        _, _, _, _, media = group_media_context(request, group_id, treatment_id, media_id, write=False)
        if media.media_type != 'shorts' or not instagram_reel_url(media.url):
            return no_store(Response({'detail': 'This link is not an Instagram Reel.'}, status=404))
        return no_store(instagram_embed(media.url))


class GroupMediaDeleteView(APIView):
    permission_classes = [AcceptedTerms]

    def delete(self, request, group_id, treatment_id, media_id):
        if request.data != {'confirmed': True}:
            return no_store(Response({'detail': 'Explicit confirmation is required.'}, status=400))
        with privacy_transaction() as journal:
            _, _, periods, _, media = group_media_context(request, group_id, treatment_id, media_id)
            leader = any(period.ended_at is None and period.leader for period in periods)
            if not leader and media.user_id != request.user.pk:
                raise PermissionDenied('Only the contributor or a group leader can delete this media.')
            journal.append(privacy_event(
                'content', source_kind='group_media', source_id=str(media.storage_id),
                actor=str(account_identity(request.user).storage_id),
            ))
            journal.apply_pending()
        return no_store(Response(status=204))


class GroupMediaDiscussionView(GroupMediaContextMixin, MediaDiscussionView):
    pass


class GroupMediaMessageImageView(GroupMediaContextMixin, MediaMessageImageView):
    pass


class GroupMediaReadView(GroupMediaContextMixin, MediaReadView):
    pass


class GroupMediaProgressView(APIView):
    permission_classes = [AcceptedTerms]

    @transaction.atomic
    def put(self, request, group_id, treatment_id, media_id):
        _, treatment, _, _, media = group_media_context(request, group_id, treatment_id, media_id)
        serializer = GroupMediaProgressSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        status = serializer.validated_data['status']
        progress = TreatmentProgress.objects.filter(treatment=treatment, user=request.user, key=f'group:{media.pk}')
        if status == 'pending':
            progress.delete()
        else:
            TreatmentProgress.objects.update_or_create(
                treatment=treatment, user=request.user, key=f'group:{media.pk}', defaults={'status': status},
            )
        return no_store(Response({'status': None if status == 'pending' else status}))


class GroupMediaProgressSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=('viewed', 'skipped', 'pending'))


class GroupMediaBulkProgressSerializer(GroupMediaProgressSerializer):
    ids = serializers.ListField(
        child=serializers.IntegerField(min_value=1, max_value=9223372036854775807),
        allow_empty=False, max_length=500,
    )


class GroupMediaImageView(APIView):
    permission_classes = [AcceptedTerms]

    @transaction.atomic
    def get(self, request, group_id, treatment_id, media_id):
        _, _, periods, _, media = group_media_context(request, group_id, treatment_id, media_id, write=False)
        image = get_object_or_404(GroupMediaImage.objects.filter(visible_periods(periods)), media=media)
        return no_store(Response({'image': base64.b64encode(image.data).decode('ascii')}))

    @transaction.atomic
    def put(self, request, group_id, treatment_id, media_id):
        _, _, _, _, media = group_media_context(request, group_id, treatment_id, media_id)
        serializer = GroupMediaImageSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        GroupMediaImage.objects.update_or_create(media=media, defaults={
            'user': request.user, 'data': serializer.validated_data['image'], 'created_at': timezone.now(),
        })
        return no_store(Response(status=204))

    @transaction.atomic
    def delete(self, request, group_id, treatment_id, media_id):
        _, _, periods, _, media = group_media_context(request, group_id, treatment_id, media_id)
        get_object_or_404(GroupMediaImage.objects.filter(visible_periods(periods)), media=media).delete()
        return no_store(Response(status=204))


class MediaSubmissionView(APIView):
    permission_classes = [AcceptedTerms]

    def get_media(self, request, group_id, treatment_id, media_id):
        return group_media_context(request, group_id, treatment_id, media_id)[-1]

    def response_data(self, request, submission, result):
        can_read_feedback = submission.submitted_by_id == request.user.pk or submission.media.group.memberships.filter(
            user=request.user, leader=True, ended_at__isnull=True,
        ).exists()
        return {
            **result,
            'can_request_removal': False,
            'applicant_feedback': result.get('applicant_feedback') if can_read_feedback else None,
            'published_step_id': result.get('published_step_id') if can_read_feedback else None,
        }

    def get(self, request, group_id, treatment_id, media_id):
        with transaction.atomic():
            media = self.get_media(request, group_id, treatment_id, media_id)
            submission = GroupMediaSubmission.objects.filter(media=media).first()
        if submission is None:
            return no_store(Response({'status': 'not_submitted', 'rejection_reason': '',
                                      'removal_requested': False, 'can_request_removal': False, 'is_public': False,
                                      'applicant_feedback': None, 'published_step_id': None}))
        if submission.status in ('unsent', 'failed'):
            return no_store(Response({'status': submission.status, 'rejection_reason': '',
                                      'removal_requested': False, 'can_request_removal': False, 'is_public': False,
                                      'applicant_feedback': None, 'published_step_id': None}))
        result = submit_or_refresh(submission, 'GET')
        if result is None:
            return no_store(Response({'detail': 'Review status unavailable.'}, status=503))
        return no_store(Response(self.response_data(request, submission, result)))

    def post(self, request, group_id, treatment_id, media_id):
        if request.data != {'rights_confirmed': True}:
            return no_store(Response({'detail': 'Rights confirmation is required.'}, status=400))
        with transaction.atomic():
            media = self.get_media(request, group_id, treatment_id, media_id)
            submission, _ = GroupMediaSubmission.objects.get_or_create(
                media=media, defaults={'submitted_by': request.user},
            )
        if submission.status not in ('unsent', 'failed'):
            result = submit_or_refresh(submission, 'GET')
            if result is None:
                return no_store(Response({'detail': 'Review status unavailable.'}, status=503))
            return no_store(Response(self.response_data(request, submission, result)))
        result = submit_or_refresh(submission, 'POST')
        if result is None:
            return no_store(Response({'detail': 'Submission failed. It can be retried.'}, status=503))
        return no_store(Response(self.response_data(request, submission, result)))
