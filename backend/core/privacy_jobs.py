import logging

from django.db.models import F
from django.utils import timezone

from core.group_step_media import ReviewUnavailable, review_request
from core.models import WebsiteErasureJob


logger = logging.getLogger(__name__)


def process_website_erasure(job):
    try:
        result = review_request(f'question-review/{job.submission_id}/erase-submitter/', 'POST', {})
        if not isinstance(result, dict) or set(result) != {'submitter_erased'} or result['submitter_erased'] is not True:
            raise ReviewUnavailable('Invalid erasure response.')
    except ReviewUnavailable:
        WebsiteErasureJob.objects.filter(pk=job.pk).update(
            attempts=F('attempts') + 1, last_error='review_unavailable',
        )
        logger.warning('Website submitter erasure is still pending; the privacy worker will retry.')
        return False
    WebsiteErasureJob.objects.filter(pk=job.pk).update(
        attempts=F('attempts') + 1, completed_at=timezone.now(), last_error='',
    )
    return True
