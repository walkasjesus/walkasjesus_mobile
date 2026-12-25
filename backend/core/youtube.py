import json
import logging
import re
from urllib.error import HTTPError, URLError
from urllib.parse import parse_qs, urlencode, urlsplit
from urllib.request import urlopen

from django.conf import settings
from django.core.cache import cache
from rest_framework.response import Response
from rest_framework.views import APIView

from core.models import ActiveCatalog


logger = logging.getLogger(__name__)
VIDEO_ID = re.compile(r'^[A-Za-z0-9_-]{11}$')
YOUTUBE_HOSTS = {'youtube.com', 'www.youtube.com', 'm.youtube.com',
                 'youtube-nocookie.com', 'www.youtube-nocookie.com'}


def youtube_video_id(value):
    try:
        url = urlsplit(value)
        if url.scheme != 'https' or url.username or url.password or url.port:
            return None
        parts = [part for part in url.path.split('/') if part]
        video_id = None
        if url.hostname == 'youtu.be' and len(parts) == 1:
            video_id = parts[0]
        elif url.hostname in YOUTUBE_HOSTS:
            if url.path == '/watch':
                video_id = parse_qs(url.query).get('v', [None])[0]
            elif len(parts) == 2 and parts[0] in ('embed', 'shorts', 'live'):
                video_id = parts[1]
        return video_id if video_id and VIDEO_ID.fullmatch(video_id) else None
    except (TypeError, ValueError):
        return None


def _is_catalog_video(video_id):
    catalog = ActiveCatalog.objects.filter(pk=1).first()
    return bool(catalog and any(
        youtube_video_id(medium.get('url')) == video_id
        for step in catalog.document['steps']
        for medium in step['media']
    ))


class YouTubePreviewView(APIView):
    authentication_classes = []

    def get(self, request, video_id):
        if not VIDEO_ID.fullmatch(video_id) or not _is_catalog_video(video_id):
            return Response({'detail': 'Video not found in the catalog.'}, status=404)
        return youtube_preview(video_id)


def youtube_preview(video_id):
    key = settings.YOUTUBE_API_KEY
    if not key:
        logger.warning('YouTube preview is not configured: set YOUTUBE_API_KEY in the mobile backend.')
        return Response({'detail': 'YouTube preview is not configured.'}, status=503)
    cache_key = f'youtube-preview:{video_id}'
    preview = cache.get(cache_key)
    if preview is None:
        query = urlencode({
            'part': 'snippet', 'id': video_id, 'key': key,
            'fields': 'items(id,snippet(title,thumbnails))',
        })
        try:
            with urlopen(f'https://www.googleapis.com/youtube/v3/videos?{query}', timeout=10) as response:
                document = json.load(response)
            items = document['items']
            if len(items) != 1 or items[0]['id'] != video_id:
                return Response({'detail': 'YouTube video is unavailable.'}, status=404)
            snippet = items[0]['snippet']
            title = snippet['title']
            thumbnails = snippet['thumbnails']
            thumbnail = next(
                (thumbnails[name]['url'] for name in ('high', 'medium', 'default')
                 if isinstance(thumbnails.get(name), dict) and thumbnails[name].get('url')),
                None,
            )
            parsed = urlsplit(thumbnail)
            if (not isinstance(title, str) or not title.strip() or parsed.scheme != 'https'
                    or parsed.hostname != 'i.ytimg.com' or parsed.username or parsed.password
                    or parsed.port or not parsed.path.startswith(f'/vi/{video_id}/')):
                raise ValueError('Invalid YouTube metadata')
            preview = {'title': title.strip(), 'thumbnail': thumbnail}
        except HTTPError as error:
            logger.warning('YouTube preview request failed with HTTP %s for video %s. Check API enablement, quota and server-IP key restrictions.',
                           error.code, video_id)
            return Response({'detail': 'YouTube preview is unavailable.'}, status=503)
        except (URLError, TimeoutError, OSError, ValueError, KeyError, TypeError) as error:
            # Never log the request URL: it contains the API key.
            logger.warning('YouTube preview request failed for video %s (%s).', video_id, type(error).__name__)
            return Response({'detail': 'YouTube preview is unavailable.'}, status=503)
        cache.set(cache_key, preview, timeout=3600)
    result = Response(preview)
    result['Cache-Control'] = 'private, max-age=3600'
    return result
