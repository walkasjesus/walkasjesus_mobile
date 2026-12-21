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


class NotificationPreferences(models.Model):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='notification_preferences')
    group_messages = models.BooleanField(default=True)
    private_messages = models.BooleanField(default=True)
    group_media = models.BooleanField(default=True)
    questions = models.BooleanField(default=True)
    reactions = models.BooleanField(default=True)
    membership_requests = models.BooleanField(default=True)
    invitations = models.BooleanField(default=True)
    group_steps = models.BooleanField(default=True)


class AccountPrivacy(models.Model):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='account_privacy')
    allow_private_from_non_group = models.BooleanField(default=False)


class AccountAppearance(models.Model):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='appearance')
    color = models.CharField(max_length=7, default='#705938')
    image = models.BinaryField(null=True, blank=True)
    photo_agreed_at = models.DateTimeField(null=True, blank=True)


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
    history_start = models.DateTimeField(null=True, blank=True)


class GroupWelcome(models.Model):
    membership = models.OneToOneField(Membership, on_delete=models.CASCADE, related_name='welcome')
    first_group = models.BooleanField(default=False)
    read_at = models.DateTimeField(null=True, blank=True)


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


class GroupStepProposal(models.Model):
    group = models.ForeignKey(StudyGroup, on_delete=models.CASCADE, related_name='step_proposals')
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='step_proposals')
    step_id = models.PositiveSmallIntegerField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=('group', 'user', 'step_id'), name='unique_group_step_proposal'),
        ]


class GroupStepNotice(models.Model):
    group = models.ForeignKey(StudyGroup, on_delete=models.CASCADE, related_name='step_notices')
    recipient = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='group_step_notices')
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name='created_step_notices')
    step_id = models.PositiveSmallIntegerField()
    kind = models.CharField(max_length=16, choices=[('selected', 'Selected'), ('completed', 'Completed'), ('proposed', 'Proposed')])
    created_at = models.DateTimeField(auto_now_add=True)
    read_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        indexes = [models.Index(fields=('recipient', 'group', 'read_at'), name='step_notice_unread_idx')]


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


class GroupStepMedia(models.Model):
    group = models.ForeignKey(StudyGroup, on_delete=models.CASCADE, related_name='step_media')
    step_id = models.PositiveSmallIntegerField()
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='group_step_media')
    title = models.CharField(max_length=128)
    url = models.URLField(max_length=300)
    media_type = models.CharField(max_length=32)
    language = models.CharField(max_length=8)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        indexes = [models.Index(fields=('group', 'step_id', 'created_at'), name='group_step_media_order')]


class GroupMediaImage(models.Model):
    media = models.OneToOneField(GroupStepMedia, on_delete=models.CASCADE, related_name='image')
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='group_media_images')
    data = models.BinaryField()
    created_at = models.DateTimeField()


class GroupMediaSubmission(models.Model):
    submission_id = models.UUIDField(default=uuid.uuid4, unique=True, editable=False)
    media = models.OneToOneField(GroupStepMedia, on_delete=models.CASCADE, related_name='submission')
    submitted_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='media_submissions')
    status = models.CharField(max_length=16, default='unsent', choices=[
        ('unsent', 'Unsent'), ('failed', 'Failed'), ('pending', 'Pending'),
        ('approved', 'Approved'), ('rejected', 'Rejected'),
    ])
    rejection_reason = models.CharField(max_length=64, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)


class QuestionSubmission(models.Model):
    submission_id = models.UUIDField(default=uuid.uuid4, unique=True, editable=False)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='question_submissions')
    step_id = models.PositiveSmallIntegerField()
    text = models.CharField(max_length=256)
    language = models.CharField(max_length=8)
    submitter_name = models.CharField(max_length=150)
    status = models.CharField(max_length=16, default='unsent', choices=[
        ('unsent', 'Unsent'), ('failed', 'Failed'), ('pending', 'Pending'),
        ('approved', 'Approved'), ('rejected', 'Rejected'),
    ])
    reason = models.CharField(max_length=256, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=('user', 'step_id', 'text', 'language'), name='unique_question_submission'),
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
    group_media = models.BooleanField(default=False)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='media_messages')
    kind = models.CharField(max_length=8, choices=[('comment', 'Comment'), ('question', 'Question')])
    text = models.TextField()
    reply_to = models.ForeignKey('self', on_delete=models.SET_NULL, null=True, blank=True, related_name='replies')
    created_at = models.DateTimeField(auto_now_add=True)
    deleted_at = models.DateTimeField(null=True, blank=True)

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


class MediaMessageImage(models.Model):
    message = models.OneToOneField(MediaMessage, on_delete=models.CASCADE, related_name='image')
    data = models.BinaryField()


class MediaMessageReaction(models.Model):
    message = models.ForeignKey(MediaMessage, on_delete=models.CASCADE, related_name='reactions')
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    emoji = models.CharField(max_length=16, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)


class MediaReaction(models.Model):
    group = models.ForeignKey(StudyGroup, on_delete=models.CASCADE, related_name='media_reactions')
    step_id = models.PositiveSmallIntegerField()
    media_id = models.UUIDField()
    group_media = models.BooleanField(default=False)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='media_reactions')
    emoji = models.CharField(max_length=16, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        indexes = [models.Index(fields=('group', 'step_id', 'media_id', 'created_at'), name='media_reaction_history')]


class GroupConversation(models.Model):
    group = models.ForeignKey(StudyGroup, on_delete=models.CASCADE, related_name='conversations')
    step_id = models.PositiveSmallIntegerField(null=True, blank=True)
    name = models.CharField(max_length=100, blank=True)
    icon = models.CharField(max_length=16, default='chat')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=('group', 'step_id'), name='unique_group_step_conversation'),
        ]


class GroupConversationImage(models.Model):
    conversation = models.OneToOneField(GroupConversation, on_delete=models.CASCADE, related_name='image')
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='conversation_images')
    data = models.BinaryField()
    created_at = models.DateTimeField()


class ConversationMessage(models.Model):
    conversation = models.ForeignKey(GroupConversation, on_delete=models.CASCADE, related_name='messages')
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='conversation_messages')
    text = models.TextField()
    reply_to = models.ForeignKey('self', on_delete=models.SET_NULL, null=True, blank=True, related_name='replies')
    created_at = models.DateTimeField(auto_now_add=True)
    deleted_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        indexes = [models.Index(fields=('conversation', 'id'), name='conversation_message_order')]


class ConversationMessageImage(models.Model):
    message = models.OneToOneField(ConversationMessage, on_delete=models.CASCADE, related_name='image')
    data = models.BinaryField()


class ConversationMessageEdit(models.Model):
    message = models.ForeignKey(ConversationMessage, on_delete=models.CASCADE, related_name='edits')
    text = models.TextField()
    created_at = models.DateTimeField(auto_now_add=True)


class ConversationMessageRead(models.Model):
    message = models.ForeignKey(ConversationMessage, on_delete=models.CASCADE, related_name='read_by')
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='conversation_message_reads')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=('message', 'user'), name='unique_conversation_message_read'),
        ]


class ConversationReaction(models.Model):
    message = models.ForeignKey(ConversationMessage, on_delete=models.CASCADE, related_name='reactions')
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='conversation_reactions')
    emoji = models.CharField(max_length=16, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)


class PrivateConversation(models.Model):
    participant_a = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='private_conversations_a')
    participant_b = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='private_conversations_b')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=('participant_a', 'participant_b'), name='unique_private_conversation_pair'),
            models.CheckConstraint(condition=models.Q(participant_a__lt=models.F('participant_b')), name='ordered_private_conversation_pair'),
        ]


class PrivateMessage(models.Model):
    conversation = models.ForeignKey(PrivateConversation, on_delete=models.CASCADE, related_name='messages')
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='private_messages')
    text = models.TextField()
    reply_to = models.ForeignKey('self', on_delete=models.SET_NULL, null=True, blank=True, related_name='replies')
    created_at = models.DateTimeField(auto_now_add=True)
    deleted_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        indexes = [models.Index(fields=('conversation', 'id'), name='private_message_order')]


class PrivateMessageImage(models.Model):
    message = models.OneToOneField(PrivateMessage, on_delete=models.CASCADE, related_name='image')
    data = models.BinaryField()


class PrivateMessageEdit(models.Model):
    message = models.ForeignKey(PrivateMessage, on_delete=models.CASCADE, related_name='edits')
    text = models.TextField()
    created_at = models.DateTimeField(auto_now_add=True)


class PrivateMessageRead(models.Model):
    message = models.ForeignKey(PrivateMessage, on_delete=models.CASCADE, related_name='read_by')
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='private_message_reads')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=('message', 'user'), name='unique_private_message_read')]


class PrivateMessageReaction(models.Model):
    message = models.ForeignKey(PrivateMessage, on_delete=models.CASCADE, related_name='reactions')
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='private_message_reactions')
    emoji = models.CharField(max_length=16)

    class Meta:
        constraints = [models.UniqueConstraint(fields=('message', 'user'), name='unique_private_message_reaction')]
