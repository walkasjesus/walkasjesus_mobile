from rest_framework.response import Response
from rest_framework.views import APIView

from core.models import ActiveCatalog


class CatalogView(APIView):
    def get(self, request):
        catalog = ActiveCatalog.objects.filter(pk=1).first()
        if catalog is None:
            return Response({'detail': 'No catalog has been imported.'}, status=503)
        return Response(catalog.document)
