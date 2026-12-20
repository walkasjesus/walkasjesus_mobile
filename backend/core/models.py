import uuid

from django.conf import settings
from django.db import models


class ActiveCatalog(models.Model):
    revision = models.CharField(max_length=128)
    document = models.JSONField()
    updated_at = models.DateTimeField(auto_now=True)


class AccountEmail(models.Model):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='account_email')
    normalized_email = models.EmailField(max_length=254, unique=True)


class StudyGroup(models.Model):
    name = models.CharField(max_length=150)
    city = models.CharField(max_length=150, blank=True)
    language = models.CharField(max_length=20)
    description = models.TextField(blank=True)
    audience = models.CharField(max_length=150, blank=True)
    participant_count = models.CharField(max_length=150, blank=True)
    goal = models.TextField(blank=True)
    favorite_step = models.PositiveSmallIntegerField(null=True, blank=True)
    meeting_time = models.CharField(max_length=150, blank=True)
    meeting_frequency = models.PositiveSmallIntegerField(null=True, blank=True)
    meeting_day = models.PositiveSmallIntegerField(null=True, blank=True)
    meeting_period = models.CharField(max_length=10, blank=True, choices=[
        ('morning', 'Morning'), ('afternoon', 'Afternoon'), ('evening', 'Evening'),
    ])
    discoverable = models.BooleanField(default=False)
    open_for_members = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)


class Membership(models.Model):
    group = models.ForeignKey(StudyGroup, on_delete=models.CASCADE, related_name='memberships')
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='memberships')
    leader = models.BooleanField(default=False)
    started_at = models.DateTimeField(auto_now_add=True)
    ended_at = models.DateTimeField(null=True, blank=True)


class JoinRequest(models.Model):
    group = models.ForeignKey(StudyGroup, on_delete=models.CASCADE, related_name='join_requests')
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='join_requests')
    created_at = models.DateTimeField(auto_now_add=True)
    resolved_at = models.DateTimeField(null=True, blank=True)
    approved = models.BooleanField(null=True, blank=True)


class Invitation(models.Model):
    token = models.UUIDField(default=uuid.uuid4, unique=True, editable=False)
    group = models.ForeignKey(StudyGroup, on_delete=models.CASCADE, related_name='invitations')
    created_at = models.DateTimeField(auto_now_add=True)
    revoked_at = models.DateTimeField(null=True, blank=True)


class StepVersion(models.Model):
    step_id = models.PositiveSmallIntegerField()
    catalog_revision = models.CharField(max_length=128)
    content = models.JSONField()
    created_at = models.DateTimeField(auto_now_add=True)


class GroupTreatment(models.Model):
    group = models.ForeignKey(StudyGroup, on_delete=models.CASCADE, related_name='treatments')
    version = models.ForeignKey(StepVersion, on_delete=models.PROTECT, related_name='treatments')
    selected_at = models.DateTimeField(auto_now_add=True)
    completed_at = models.DateTimeField(null=True, blank=True)
