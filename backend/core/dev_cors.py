from django.conf import settings
from django.http import HttpResponse
from django.utils.cache import patch_vary_headers


class DevelopmentCorsMiddleware:
    """Allow only explicitly configured development browser origins."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        origin = request.headers.get('Origin')
        api_request = request.path.startswith('/api/v1/')
        allowed = api_request and origin in settings.DEV_WEB_ORIGINS
        if allowed and request.method == 'OPTIONS' and request.headers.get('Access-Control-Request-Method'):
            response = HttpResponse(status=204)
            response['Access-Control-Allow-Methods'] = 'GET, POST, PUT, PATCH, DELETE, OPTIONS'
            response['Access-Control-Allow-Headers'] = 'Authorization, Content-Type'
        else:
            response = self.get_response(request)
        if api_request:
            patch_vary_headers(response, ('Origin',))
        if allowed:
            response['Access-Control-Allow-Origin'] = origin
        return response
