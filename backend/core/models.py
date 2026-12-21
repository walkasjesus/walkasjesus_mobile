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


class GroupNavigation(models.Model):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='group_navigation')
    last_group = models.ForeignKey(StudyGroup, null=True, blank=True, on_delete=models.SET_NULL)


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


class PersonalPreparation(models.Model):
    treatment = models.ForeignKey(GroupTreatment, on_delete=models.CASCADE, related_name='preparations')
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='preparations')
    notes = models.TextField(blank=True)
    prepared = models.BooleanField(default=False)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=('treatment', 'user'), name='unique_personal_preparation'),
        ]


class StepMediaLink(models.Model):
    version = models.ForeignKey(StepVersion, on_delete=models.CASCADE, related_name='media_links')
    index = models.PositiveIntegerField()
    media_id = models.UUIDField()

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=('version', 'index'), name='unique_step_media_index'),
        ]


class TreatmentProgress(models.Model):
    treatment = models.ForeignKey(GroupTreatment, on_delete=models.CASCADE, related_name='media_progress')
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='media_progress')
    key = models.CharField(max_length=42)
    status = models.CharField(max_length=8, choices=[('viewed', 'Viewed'), ('skipped', 'Skipped')], default='viewed')

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=('treatment', 'user', 'key'), name='unique_treatment_progress'),
        ]


class MediaMessage(models.Model):
    group = models.ForeignKey(StudyGroup, on_delete=models.CASCADE, related_name='media_messages')
    step_id = models.PositiveSmallIntegerField()
    media_id = models.UUIDField(null=True, blank=True)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='media_messages')
    kind = models.CharField(max_length=8, choices=[('comment', 'Comment'), ('question', 'Question')])
    text = models.TextField()
    reply_to = models.ForeignKey('self', on_delete=models.SET_NULL, null=True, blank=True, related_name='replies')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        indexes = [models.Index(fields=('group', 'step_id', 'media_id', 'created_at'), name='media_message_history')]


class MediaMessageRead(models.Model):
    message = models.ForeignKey(MediaMessage, on_delete=models.CASCADE, related_name='read_by')
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='read_media_messages')

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=('message', 'user'), name='unique_media_message_read'),
        ]


class MediaMessageEdit(models.Model):
    message = models.ForeignKey(MediaMessage, on_delete=models.CASCADE, related_name='edits')
    text = models.TextField()
    created_at = models.DateTimeField(auto_now_add=True)


class MediaReaction(models.Model):
    group = models.ForeignKey(StudyGroup, on_delete=models.CASCADE, related_name='media_reactions')
    step_id = models.PositiveSmallIntegerField()
    media_id = models.UUIDField()
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='media_reactions')
    emoji = models.CharField(max_length=16, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        indexes = [models.Index(fields=('group', 'step_id', 'media_id', 'created_at'), name='media_reaction_history')]
