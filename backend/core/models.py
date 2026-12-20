from django.db import models


class ActiveCatalog(models.Model):
    revision = models.CharField(max_length=128)
    document = models.JSONField()
    updated_at = models.DateTimeField(auto_now=True)
