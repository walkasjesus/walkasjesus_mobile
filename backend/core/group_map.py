import secrets
from urllib.parse import urlsplit

from django.conf import settings
from django.shortcuts import render
from django.utils.decorators import method_decorator
from django.views.decorators.clickjacking import xframe_options_exempt
from rest_framework.permissions import AllowAny
from rest_framework.views import APIView

from core.groups import discoverable_groups
from core.media_interactions import no_store


COPY = {
    'en': {'title': 'Find groups on the map', 'open': 'Show group details', 'zoom_in': 'Zoom in',
           'zoom_out': 'Zoom out', 'close': 'Close popup', 'error': 'The map could not be loaded. The group list remains available.',
           'empty': 'No matching groups have a confirmed city location yet.',
           'cluster': '{count} groups, zoom in or expand'},
    'nl': {'title': 'Zoek groepen op de kaart', 'open': 'Toon groepsinformatie', 'zoom_in': 'Inzoomen',
           'zoom_out': 'Uitzoomen', 'close': 'Sluit popup', 'error': 'De kaart kon niet worden geladen. De groepenlijst blijft beschikbaar.',
           'empty': 'Nog geen passende groepen met een bevestigde plaatslocatie.',
           'cluster': '{count} groepen, zoom in of klap uit'},
}


@method_decorator(xframe_options_exempt, name='dispatch')
class GroupMapView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    def get(self, request):
        language = request.query_params.get('locale', 'en')
        if language not in COPY:
            language = 'en'
        groups = list(discoverable_groups(request.query_params).filter(
            map_latitude__isnull=False, map_longitude__isnull=False,
        ).values('id', 'name', 'city', 'map_label', 'map_latitude', 'map_longitude'))
        nonce = secrets.token_urlsafe(24)
        response = no_store(render(request, 'core/group_map.html', {
            'groups': groups, 'copy': COPY[language], 'language': language,
            'tile_url': settings.GROUP_MAP_TILE_URL, 'nonce': nonce,
        }))
        response['Referrer-Policy'] = 'strict-origin-when-cross-origin'
        tile_origin = urlsplit(settings.GROUP_MAP_TILE_URL)
        response['Content-Security-Policy'] = (
            f"default-src 'none'; script-src 'nonce-{nonce}' https://cdn.jsdelivr.net; "
            f"style-src 'unsafe-inline' https://cdn.jsdelivr.net; "
            f"img-src {tile_origin.scheme}://{tile_origin.netloc} data:; "
            f"frame-ancestors 'self' {' '.join(settings.DEV_WEB_ORIGINS)}; base-uri 'none'; form-action 'none'"
        )
        return response
