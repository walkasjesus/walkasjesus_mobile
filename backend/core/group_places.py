import hashlib
import json
import logging
import math
from datetime import timedelta
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import HTTPRedirectHandler, Request, build_opener

from django.conf import settings
from django.core import signing
from django.core.cache import cache
from django.utils import timezone
from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.views import APIView

from core.media_interactions import no_store
from core.models import PlaceSearchGate
from core.terms import AcceptedTerms


logger = logging.getLogger(__name__)
PLACE_SALT = 'group-town-location'


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


class PlaceQuerySerializer(serializers.Serializer):
    city = serializers.CharField(max_length=150)
    country = serializers.CharField(max_length=100, required=False, allow_blank=True, default='')


def decode_place(value):
    try:
        place = signing.loads(value, salt=PLACE_SALT, max_age=30 * 24 * 3600)
    except signing.BadSignature as error:
        raise serializers.ValidationError('Search for and select the city again.') from error
    return place


class PlaceSearchView(APIView):
    permission_classes = [AcceptedTerms]

    def post(self, request):
        query = PlaceQuerySerializer(data=request.data)
        query.is_valid(raise_exception=True)
        city, country = query.validated_data['city'], query.validated_data['country']
        identity = json.dumps([city.casefold(), country.casefold()])
        cache_key = 'group-places:' + hashlib.sha256(identity.encode()).hexdigest()
        places = cache.get(cache_key)
        if places is None:
            now = timezone.now()
            gate, _ = PlaceSearchGate.objects.get_or_create(pk=1, defaults={'next_request_at': now})
            reservation = now + timedelta(seconds=30)
            # A conditional database update also serializes requests across server processes.
            if not PlaceSearchGate.objects.filter(pk=gate.pk, next_request_at__lte=now).update(next_request_at=reservation):
                result = no_store(Response({'detail': 'Place search is busy. Please try again shortly.'}, status=429))
                result['Retry-After'] = '2'
                return result
            try:
                params = {'city': city, 'format': 'jsonv2', 'limit': 5, 'featureType': 'settlement',
                          'accept-language': 'en'}
                if country:
                    params['country'] = country
                url = settings.GROUP_PLACE_SEARCH_URL + '?' + urlencode(params)
                remote = Request(url, headers={'User-Agent': 'WalkAsJesusDevelopment/1.0 (group town search)',
                                               'Accept': 'application/json'})
                with build_opener(NoRedirect()).open(remote, timeout=5) as response:
                    body = response.read(65537)
                if len(body) > 65536:
                    raise ValueError('Place search response too large.')
                data = json.loads(body)
                if not isinstance(data, list) or len(data) > 5:
                    raise ValueError('Invalid place search response.')
                places = []
                for item in data:
                    if not isinstance(item, dict):
                        raise ValueError('Invalid place result.')
                    if item.get('addresstype') not in ('city', 'town', 'village', 'hamlet', 'municipality', 'borough'):
                        continue
                    latitude, longitude = float(item['lat']), float(item['lon'])
                    label = item['display_name']
                    if (not math.isfinite(latitude) or not -90 <= latitude <= 90 or
                            not math.isfinite(longitude) or not -180 <= longitude <= 180 or
                            not isinstance(label, str) or not label.strip() or len(label) > 300):
                        raise ValueError('Invalid place coordinates or label.')
                    places.append({'label': label, 'latitude': round(latitude, 3), 'longitude': round(longitude, 3)})
                cache.set(cache_key, places, timeout=7 * 24 * 3600)
            except (HTTPError, URLError, TimeoutError, OSError, ValueError, KeyError, TypeError):
                logger.warning('Group place search is unavailable.')
                return no_store(Response({'detail': 'Place search is unavailable. Please try again.'}, status=503))
            finally:
                PlaceSearchGate.objects.filter(pk=gate.pk, next_request_at=reservation).update(
                    next_request_at=timezone.now() + timedelta(seconds=1),
                )
        unique = {}
        for place in places:
            unique.setdefault(place['label'].strip().casefold(), place)
        return no_store(Response({'places': [
            {**place, 'token': signing.dumps({**place, 'city': city}, salt=PLACE_SALT, compress=True)}
            for place in unique.values()
        ]}))
