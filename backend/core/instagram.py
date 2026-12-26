import json
import logging
import re
from time import time
from html import escape
from html.parser import HTMLParser
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

from django.conf import settings
from django.core.cache import cache
from rest_framework.response import Response
from rest_framework.views import APIView

from core.models import ActiveCatalog

logger = logging.getLogger(__name__)


def instagram_reel_url(value):
    try:
        url = urlsplit(value or '')
        if (url.scheme != 'https' or url.hostname not in ('instagram.com', 'www.instagram.com')
                or url.username or url.password or url.port):
            return ''
        match = re.fullmatch(r'/reels?/([A-Za-z0-9_-]{1,64})/?', url.path)
        return f'https://www.instagram.com/reel/{match[1]}/' if match else ''
    except (TypeError, ValueError):
        return ''


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


class InstagramBlockquote(HTMLParser):
    def __init__(self):
        super().__init__()
        self.permalink = ''

    def handle_starttag(self, tag, attrs):
        attributes = dict(attrs)
        if tag == 'blockquote' and 'instagram-media' in (attributes.get('class') or '').split():
            self.permalink = instagram_reel_url(attributes.get('data-instgrm-permalink'))


def instagram_embed(url):
    canonical = instagram_reel_url(url)
    version = settings.INSTAGRAM_GRAPH_VERSION
    if not canonical or not re.fullmatch(r'v[0-9]+\.[0-9]+', version):
        logger.warning('Instagram oEmbed version or Reel URL is invalid.')
        return Response({'detail': 'Instagram player is unavailable.'}, status=503)
    cache_key = f'instagram-render:v2:{version}:{canonical}'
    cached = cache.get(cache_key)
    if cached is not None:
        result = Response({'html': cached})
        result['Cache-Control'] = 'no-store'
        return result
    # Sixteen requests per minute stay below 1,000 in any rolling hour.
    minute = int(time()) // 60
    if not any(cache.add(f'instagram-budget:{minute}:{slot}', True, timeout=120) for slot in range(16)):
        logger.warning('Instagram oEmbed request budget exhausted; retry next minute.')
        return Response({'detail': 'Instagram player is temporarily rate limited.'}, status=503)
    query = urlencode({'url': canonical, 'omitscript': 'true', 'fields': 'html'})
    try:
        with build_opener(NoRedirect()).open(
                Request(f'https://graph.facebook.com/{version}/instagram_oembed?{query}'), timeout=8) as upstream:
            body = upstream.read(131073)
        if len(body) > 131072:
            raise ValueError('Oversized oEmbed response')
        html = json.loads(body).get('html')
        if not isinstance(html, str):
            raise ValueError('Missing embed HTML')
        blockquote = InstagramBlockquote()
        blockquote.feed(html)
        if blockquote.permalink != canonical:
            raise ValueError('Mismatched embed')
    except (HTTPError, URLError, OSError, ValueError, TypeError, AttributeError) as error:
        logger.warning('Instagram oEmbed failed (%s, HTTP %s).', type(error).__name__, getattr(error, 'code', 'n/a'))
        return Response({'detail': 'Instagram player is unavailable.'}, status=503)
    # Opaque sandbox origins need fixed sizing instead of provider parent-window resizing.
    html = (
        '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">'
        '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; '
        'script-src https://www.instagram.com/embed.js; frame-src https://www.instagram.com; '
        'style-src \'unsafe-inline\'; img-src https://*.cdninstagram.com https://*.fbcdn.net; '
        'connect-src https://www.instagram.com; base-uri \'none\'; form-action \'none\'">'
        '<style>body{margin:0;overflow:hidden} .instagram-media{min-width:0!important;width:100%!important;margin:0!important}'
        'body>iframe{position:static!important;width:100%!important;min-width:0!important;height:100vh!important;box-sizing:border-box}'
        '.instagram-media-registered{display:none}</style>'
        '</head><body><blockquote class="instagram-media" data-instgrm-version="14" '
        f'data-instgrm-permalink="{escape(canonical, quote=True)}">'
        f'<a href="{escape(canonical, quote=True)}" target="_blank" rel="noopener noreferrer">Instagram</a>'
        '</blockquote><script async src="https://www.instagram.com/embed.js"></script></body></html>'
    )
    cache.set(cache_key, html, timeout=3600)
    response = Response({'html': html})
    response['Cache-Control'] = 'no-store'
    return response


class InstagramEmbedView(APIView):
    authentication_classes = []

    def get(self, request, shortcode):
        url = instagram_reel_url(f'https://www.instagram.com/reel/{shortcode}/')
        catalog = ActiveCatalog.objects.filter(pk=1).first()
        if not url or not catalog or not any(
            medium.get('type') == 'shorts' and instagram_reel_url(medium.get('url')) == url
            for step in catalog.document['steps'] for medium in step['media']
        ):
            return Response({'detail': 'Public Reel not found.'}, status=404)
        return instagram_embed(url)
