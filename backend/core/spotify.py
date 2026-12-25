import ipaddress
import json
import logging
import re
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, urlsplit
from urllib.request import Request, build_opener

from django.conf import settings
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from core.group_step_media import NoRedirect


logger = logging.getLogger(__name__)
STATUSES = {'matched', 'no_match', 'ambiguous', 'missing_artist', 'unavailable', 'pending'}


def public_step_songs(step_id, language='en'):
    base = settings.MOBILE_REVIEW_WEBSITE_URL.rstrip('/')
    parsed = urlsplit(base)
    try:
        local = parsed.hostname == 'localhost' or ipaddress.ip_address(parsed.hostname or '').is_loopback
    except ValueError:
        local = False
    if (not parsed.hostname or parsed.username or parsed.password or parsed.query or parsed.fragment
            or parsed.path not in ('', '/')
            or not (parsed.scheme == 'https' or (settings.DEBUG and parsed.scheme == 'http' and local))):
        raise ValueError('Configure MOBILE_REVIEW_WEBSITE_URL with the website origin.')
    request = Request(f'{base}/api/mobile/v1/steps/{step_id}/songs/?' + urlencode({'language': language}),
                      headers={'Accept': 'application/json'})
    with build_opener(NoRedirect()).open(request, timeout=5) as response:
        raw = response.read(1_000_001)
    if len(raw) > 1_000_000:
        raise ValueError('Song response is too large.')
    value = json.loads(raw)
    if (not isinstance(value, dict) or value.get('language') != language or not isinstance(value.get('songs'), list)
            or type(value.get('pending')) is not bool or type(value.get('sync_error')) is not bool):
        raise ValueError('Invalid public song response.')

    def spotify_url(url, kind):
        return url is None or (isinstance(url, str) and re.fullmatch(
            rf'https://open\.spotify\.com/{kind}/[A-Za-z0-9]{{22}}', url,
        ))

    if not spotify_url(value.get('playlist_url'), 'playlist'):
        raise ValueError('Invalid public playlist URL.')
    def matches(name, kind):
        items = value.get(name, [])
        if not isinstance(items, list):
            raise ValueError('Invalid public media collection.')
        result = []
        for item in items:
            if (not isinstance(item, dict) or not all(isinstance(item.get(field), str) for field in ('url', 'title', 'author'))
                    or not isinstance(item.get('status'), str) or item['status'] not in STATUSES
                    or 'spotify_url' not in item or not spotify_url(item.get('spotify_url'), kind)
                    or (item['status'] == 'matched') != (item.get('spotify_url') is not None)):
                raise ValueError('Invalid public media match.')
            result.append({field: item[field] for field in ('url', 'title', 'author', 'status', 'spotify_url')})
        return result
    return {'language': language, 'songs': matches('songs', 'track'), 'podcasts': matches('podcasts', 'episode'),
            'playlist_url': value.get('playlist_url'),
            'pending': value['pending'], 'sync_error': value['sync_error']}


class StepSongsView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    def get(self, request, step_id):
        if not 1 <= step_id <= 77:
            return Response({'detail': 'Step not found.'}, status=404)
        language = request.query_params.get('language', 'en')
        if language not in dict(settings.LANGUAGES):
            return Response({'detail': 'Unsupported media language.'}, status=400)
        try:
            result = public_step_songs(step_id, language)
        except HTTPError as error:
            logger.warning('Prepared Spotify song links could not be loaded from the website (HTTP %s). Check MOBILE_REVIEW_WEBSITE_URL and the public website songs endpoint.',
                           error.code)
            response = Response({'detail': 'Website song service unavailable.'}, status=503)
        except (URLError, OSError, ValueError, UnicodeDecodeError) as error:
            logger.warning('Prepared Spotify song links could not be loaded from the website (%s). Check MOBILE_REVIEW_WEBSITE_URL, TLS and the website response contract.',
                           type(error).__name__)
            response = Response({'detail': 'Website song service unavailable.'}, status=503)
        else:
            response = Response(result)
        response['Cache-Control'] = 'private, no-store'
        return response
