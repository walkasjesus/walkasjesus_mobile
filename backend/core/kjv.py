import ipaddress
import json
import logging
import time
from functools import lru_cache
from pathlib import Path

import geoip2.database
import geoip2.errors
import maxminddb
from django.conf import settings
from rest_framework.response import Response
from rest_framework.views import APIView

from core.models import ActiveCatalog


logger = logging.getLogger(__name__)
MAX_DATABASE_AGE = 30 * 24 * 60 * 60
ISO_COUNTRIES = frozenset('''
AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO
BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE
DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM
GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO
JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF
MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR
NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE
SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR
TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW
'''.split())


def _client_ip(request):
    try:
        peer = ipaddress.ip_address(request.META.get('REMOTE_ADDR', ''))
        trusted = {ipaddress.ip_address(value) for value in settings.KJV_TRUSTED_PROXIES}
        if peer in trusted:
            forwarded = request.META.get('HTTP_X_FORWARDED_FOR', '')
            if not forwarded:
                return None
            chain = [ipaddress.ip_address(value.strip()) for value in forwarded.split(',')] + [peer]
            while chain and chain[-1] in trusted:
                chain.pop()
            if not chain:
                return None
            peer = chain[-1]
        return str(peer) if peer.is_global else None
    except ValueError:
        logger.warning('Invalid KJV client address or trusted proxy configuration.')
        return None


def country_for_request(request):
    if not settings.KJV_GEOIP_DATABASE:
        return None
    address = _client_ip(request)
    if not address:
        return None
    try:
        with geoip2.database.Reader(settings.KJV_GEOIP_DATABASE) as database:
            built = database.metadata().build_epoch
            age = time.time() - built
            if age < 0 or age > MAX_DATABASE_AGE:
                logger.warning('KJV GeoIP database is outdated or has an invalid date.')
                return None
            country = database.country(address).country.iso_code
        return country if isinstance(country, str) and country in ISO_COUNTRIES else None
    except (OSError, ValueError, geoip2.errors.GeoIP2Error, maxminddb.InvalidDatabaseError):
        logger.warning('KJV country lookup or source validation failed.')
        return None


def _available(request):
    if not settings.KJV_BIBLE_PATH:
        return False
    country = country_for_request(request)
    if country is None or country == 'GB':
        return False
    try:
        _bible_index()
        return True
    except (OSError, ValueError, KeyError, TypeError):
        logger.warning('KJV source validation failed.')
        return False


@lru_cache(maxsize=2)
def _load_kjv(path, modified, size):
    with open(path, encoding='utf-8') as file:
        document = json.load(file)
    if not isinstance(document, dict) or not isinstance(document.get('verses'), list):
        raise ValueError('Invalid KJV dataset.')
    books = {number: {} for number in range(1, 67)}
    for item in document['verses']:
        if not isinstance(item, dict):
            raise ValueError('Invalid KJV verse.')
        book, chapter, verse, text = (item.get(key) for key in ('book', 'chapter', 'verse', 'text'))
        if (type(book) is not int or book not in books or type(chapter) is not int or chapter < 1
                or type(verse) is not int or verse < 1 or not isinstance(text, str)):
            raise ValueError('Invalid KJV verse.')
        key = (chapter, verse)
        if key in books[book]:
            raise ValueError('Duplicate KJV verse.')
        books[book][key] = text.strip()
    if any(not verses for verses in books.values()):
        raise ValueError('Incomplete KJV dataset.')
    return books


def _bible_index():
    path = Path(settings.KJV_BIBLE_PATH)
    stat = path.stat()
    return _load_kjv(str(path), stat.st_mtime_ns, stat.st_size)


def _passages(step):
    books = _bible_index()
    results = []
    for reference in step['references']:
        source = reference.get('source')
        if not isinstance(source, dict) or type(source.get('book_number')) is not int:
            results.append(None)
            continue
        verses = books[source['book_number']]
        start = (source['start_chapter'], source['start_verse'])
        end = (source['end_chapter'], source['end_verse'])
        positions = sorted(position for position in verses if start <= position <= end)
        consecutive = all(
            (chapter == previous_chapter and verse == previous_verse + 1)
            or (chapter == previous_chapter + 1 and verse == 1)
            for (previous_chapter, previous_verse), (chapter, verse) in zip(positions, positions[1:])
        )
        if (start not in verses or end not in verses or not consecutive
                or not all(verses[position] for position in positions)):
            results.append(None)
            continue
        results.append('\n'.join(f'{c}:{v} {verses[(c, v)]}' for c, v in positions))
    return results


def _response(data, status=200):
    response = Response(data, status=status)
    response['Cache-Control'] = 'private, no-store, max-age=0'
    response['Pragma'] = 'no-cache'
    return response


class KJVAvailabilityView(APIView):
    authentication_classes = []

    def get(self, request):
        return _response({'available': _available(request)})


class KJVStepView(APIView):
    authentication_classes = []

    def get(self, request, step_id):
        if not _available(request):
            return _response({'detail': 'KJV is unavailable in your location.'}, status=403)
        catalog = ActiveCatalog.objects.filter(pk=1).first()
        if catalog is None:
            return _response({'detail': 'No catalog has been imported.'}, status=503)
        step = next((item for item in catalog.document['steps'] if item['id'] == step_id), None)
        if step is None:
            return _response({'detail': 'Step not found.'}, status=404)
        try:
            return _response({'passages': _passages(step)})
        except (OSError, ValueError, KeyError, TypeError):
            logger.exception('Could not load KJV passages.')
            return _response({'detail': 'KJV passages are unavailable.'}, status=503)
