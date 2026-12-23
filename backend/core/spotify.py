import ipaddress
import json
import logging
import re
from urllib.error import URLError
from urllib.parse import urlsplit
from urllib.request import Request, build_opener

from django.conf import settings
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from core.group_step_media import NoRedirect


logger = logging.getLogger(__name__)
STATUSES = {'matched', 'no_match', 'ambiguous', 'missing_artist', 'unavailable', 'pending'}


def public_step_songs(step_id):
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
    request = Request(f'{base}/api/mobile/v1/steps/{step_id}/songs/', headers={'Accept': 'application/json'})
    with build_opener(NoRedirect()).open(request, timeout=5) as response:
        raw = response.read(1_000_001)
    if len(raw) > 1_000_000:
        raise ValueError('Song response is too large.')
    value = json.loads(raw)
    if (not isinstance(value, dict) or not isinstance(value.get('songs'), list)
            or type(value.get('pending')) is not bool or type(value.get('sync_error')) is not bool):
        raise ValueError('Invalid public song response.')

    def spotify_url(url, kind):
        return url is None or (isinstance(url, str) and re.fullmatch(
            rf'https://open\.spotify\.com/{kind}/[A-Za-z0-9]{{22}}', url,
        ))

    if not spotify_url(value.get('playlist_url'), 'playlist'):
        raise ValueError('Invalid public playlist URL.')
    songs = []
    for song in value['songs']:
        if (not isinstance(song, dict) or not all(isinstance(song.get(field), str) for field in ('url', 'title', 'author'))
                or not isinstance(song.get('status'), str) or song['status'] not in STATUSES
                or 'spotify_url' not in song or not spotify_url(song.get('spotify_url'), 'track')
                or (song['status'] == 'matched') != (song.get('spotify_url') is not None)):
            raise ValueError('Invalid public song match.')
        songs.append({field: song[field] for field in ('url', 'title', 'author', 'status', 'spotify_url')})
    return {'songs': songs, 'playlist_url': value.get('playlist_url'),
            'pending': value['pending'], 'sync_error': value['sync_error']}


class StepSongsView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    def get(self, request, step_id):
        if not 1 <= step_id <= 77:
            return Response({'detail': 'Step not found.'}, status=404)
        try:
            result = public_step_songs(step_id)
        except (URLError, OSError, ValueError, UnicodeDecodeError):
            logger.warning('Prepared Spotify song links could not be loaded from the website.')
            response = Response({'detail': 'Website song service unavailable.'}, status=503)
        else:
            response = Response(result)
        response['Cache-Control'] = 'private, no-store'
        return response
