import uuid

from django.conf import settings
from django.db import models
from django.utils import timezone


class ActiveCatalog(models.Model):
    revision = models.CharField(max_length=128)
    document = models.JSONField()
    updated_at = models.DateTimeField(auto_now=True)


class AccountEmail(models.Model):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='account_email')
    normalized_email = models.EmailField(max_length=254, unique=True)
    onboarding_pending = models.BooleanField(default=False)
    confirmation_deadline = models.DateTimeField(null=True, blank=True, db_index=True)


class RegistrationChallenge(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    answer = models.PositiveSmallIntegerField()
    expires_at = models.DateTimeField(db_index=True)


class AccountContact(models.Model):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='contact')
    phone = models.CharField(max_length=32, blank=True)


class AccountMediaPreferences(models.Model):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='media_preferences')
    song_provider = models.CharField(max_length=7, default='youtube', choices=[
        ('youtube', 'YouTube'), ('spotify', 'Spotify'),
    ])


class AccountLifecycle(models.Model):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='lifecycle')
    storage_id = models.UUIDField(default=uuid.uuid4, unique=True, editable=False)
    erased_at = models.DateTimeField(null=True, blank=True)
    erasure_mode = models.CharField(max_length=10, blank=True)
    last_activity_at = models.DateTimeField(default=timezone.now)
    inactivity_warning_at = models.DateTimeField(null=True, blank=True)


class SyncState(models.Model):
    instance = models.UUIDField(default=uuid.uuid4, editable=False)
    revision = models.PositiveBigIntegerField(default=0)
    journal_id = models.UUIDField(null=True, editable=False)
    journal_position = models.PositiveBigIntegerField(default=0)


class UserBlock(models.Model):
    blocker = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='blocked_accounts')
    blocked = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='blocked_by_accounts')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=('blocker', 'blocked'), name='unique_account_block'),
            models.CheckConstraint(condition=~models.Q(blocker=models.F('blocked')), name='no_self_block'),
        ]


class ContentReport(models.Model):
    source_kind = models.CharField(max_length=12, choices=[
        ('channel', 'Channel message'), ('private', 'Private message'),
        ('media', 'Media comment or question'), ('group_media', 'Group media'),
    ])
    source_id = models.UUIDField()
    reporter = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name='content_reports')
    author = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name='reported_content')
    reason = models.CharField(max_length=16)
    explanation = models.CharField(max_length=1000, blank=True)
    text = models.TextField()
    image = models.BinaryField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    status = models.CharField(max_length=8, default='pending', choices=[
        ('pending', 'Pending'), ('resolved', 'Resolved'), ('removed', 'Removed'),
    ])
    resolved_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name='+')
    resolved_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        indexes = [models.Index(fields=('status', 'id'), name='report_pending_order')]


class WebsiteErasureJob(models.Model):
    submission_id = models.UUIDField(unique=True)
    completed_at = models.DateTimeField(null=True, blank=True)
    attempts = models.PositiveIntegerField(default=0)
    last_error = models.CharField(max_length=64, blank=True)


class TermsAcceptance(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='terms_acceptances')
    version = models.CharField(max_length=64)
    language = models.CharField(max_length=16)
    accepted_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=('user', 'version'), name='unique_account_terms_version')]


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
    calendar = models.BooleanField(default=True)


class AccountPrivacy(models.Model):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='account_privacy')
    allow_private_from_non_group = models.BooleanField(default=False)


class AccountAppearance(models.Model):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='appearance')
    color = models.CharField(max_length=7, default='#705938')
    image = models.BinaryField(null=True, blank=True)
    photo_agreed_at = models.DateTimeField(null=True, blank=True)


class StudyGroup(models.Model):
    storage_id = models.UUIDField(default=uuid.uuid4, unique=True, editable=False)
    name = models.CharField(max_length=150)
    city = models.CharField(max_length=150, blank=True)
    language = models.CharField(max_length=20)
    description = models.TextField(blank=True)
    audience = models.CharField(max_length=150, blank=True)
    participant_count = models.CharField(max_length=150, blank=True)
    max_participants = models.PositiveIntegerField(null=True, blank=True)
    map_latitude = models.FloatField(null=True, blank=True)
    map_longitude = models.FloatField(null=True, blank=True)
    map_label = models.CharField(max_length=300, blank=True)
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
    closed_at = models.DateTimeField(null=True, blank=True)


class Membership(models.Model):
    group = models.ForeignKey(StudyGroup, on_delete=models.CASCADE, related_name='memberships')
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='memberships')
    leader = models.BooleanField(default=False)
    started_at = models.DateTimeField(auto_now_add=True)
    ended_at = models.DateTimeField(null=True, blank=True)
    history_start = models.DateTimeField(null=True, blank=True)


class PlaceSearchGate(models.Model):
    next_request_at = models.DateTimeField()


class GroupWelcome(models.Model):
    membership = models.OneToOneField(Membership, on_delete=models.CASCADE, related_name='welcome')
    first_group = models.BooleanField(default=False)
    read_at = models.DateTimeField(null=True, blank=True)


class HistoryGrant(models.Model):
    group = models.ForeignKey(StudyGroup, on_delete=models.CASCADE, related_name='history_grants')
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='history_grants')
    started_at = models.DateTimeField()
    ended_at = models.DateTimeField()
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name='+')
    created_at = models.DateTimeField(auto_now_add=True)
    revoked_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name='+')
    revoked_at = models.DateTimeField(null=True, blank=True)

    @property
    def history_start(self):
        return None

    @property
    def leader(self):
        return False

    class Meta:
        constraints = [
            models.CheckConstraint(condition=models.Q(ended_at__gt=models.F('started_at')), name='valid_history_grant_interval'),
            models.UniqueConstraint(fields=('group', 'user', 'started_at', 'ended_at'), name='unique_history_grant_interval'),
        ]


class GroupNavigation(models.Model):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='group_navigation')
    last_group = models.ForeignKey(StudyGroup, null=True, blank=True, on_delete=models.SET_NULL)


class CalendarEntry(models.Model):
    group = models.ForeignKey(StudyGroup, on_delete=models.CASCADE, related_name='calendar_entries')
    creator = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True)
    title = models.CharField(max_length=150)
    location = models.CharField(max_length=300)
    timezone = models.CharField(max_length=64)
    step_id = models.PositiveSmallIntegerField(null=True, blank=True)
    step = models.JSONField()
    kind = models.CharField(max_length=8, choices=[('event', 'Event'), ('poll', 'Poll')])
    starts_at = models.DateTimeField(null=True)
    ends_at = models.DateTimeField(null=True)
    cancelled = models.BooleanField(default=False)
    confirmed_option = models.ForeignKey('CalendarOption', null=True, on_delete=models.SET_NULL, related_name='+')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    request_key = models.CharField(max_length=80, null=True, blank=True)
    series_index = models.PositiveSmallIntegerField(default=0)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=('group', 'creator', 'request_key', 'series_index'), name='unique_calendar_planning'),
        ]


class CalendarOption(models.Model):
    entry = models.ForeignKey(CalendarEntry, on_delete=models.CASCADE, related_name='options')
    starts_at = models.DateTimeField()
    ends_at = models.DateTimeField()


class CalendarVote(models.Model):
    option = models.ForeignKey(CalendarOption, on_delete=models.CASCADE, related_name='votes')
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    answer = models.CharField(max_length=5, choices=[('yes', 'Yes'), ('maybe', 'Maybe'), ('no', 'No')])
    comment = models.CharField(max_length=250, blank=True, default='')

    class Meta:
        constraints = [models.UniqueConstraint(fields=('option', 'user'), name='unique_calendar_vote')]


class CalendarAttendance(models.Model):
    entry = models.ForeignKey(CalendarEntry, on_delete=models.CASCADE, related_name='attendance')
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    answer = models.CharField(max_length=5, choices=[('yes', 'Yes'), ('maybe', 'Maybe'), ('no', 'No')])

    class Meta:
        constraints = [models.UniqueConstraint(fields=('entry', 'user'), name='unique_calendar_attendance')]


class CalendarNotice(models.Model):
    entry = models.ForeignKey(CalendarEntry, on_delete=models.CASCADE, related_name='notices')
    recipient = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    read_at = models.DateTimeField(null=True)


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
    notes_document = models.JSONField(null=True, blank=True)
    prepared = models.BooleanField(default=False)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=('treatment', 'user'), name='unique_personal_preparation'),
        ]


class StepMediaLink(models.Model):
    version = models.ForeignKey(StepVersion, on_delete=models.CASCADE, related_name='media_links')
    index = models.PositiveIntegerField()
    media_id = models.CharField(max_length=10)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=('version', 'index'), name='unique_step_media_index'),
        ]


class GroupStepMedia(models.Model):
    storage_id = models.UUIDField(default=uuid.uuid4, unique=True, editable=False)
    group = models.ForeignKey(StudyGroup, on_delete=models.CASCADE, related_name='step_media')
    step_id = models.PositiveSmallIntegerField()
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='group_step_media')
    title = models.CharField(max_length=128)
    author = models.CharField(max_length=64, blank=True, default='')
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
    storage_id = models.UUIDField(default=uuid.uuid4, unique=True, editable=False)
    group = models.ForeignKey(StudyGroup, on_delete=models.CASCADE, related_name='media_messages')
    step_id = models.PositiveSmallIntegerField()
    media_id = models.CharField(max_length=36, null=True, blank=True)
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
    media_id = models.CharField(max_length=36)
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
    is_pinned = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=('group', 'step_id'), name='unique_group_step_conversation'),
        ]


class GroupConversationVersion(models.Model):
    conversation = models.ForeignKey(GroupConversation, on_delete=models.CASCADE, related_name='versions')
    name = models.CharField(max_length=100)
    icon = models.CharField(max_length=16)
    effective_at = models.DateTimeField()


class GroupConversationImage(models.Model):
    conversation = models.OneToOneField(GroupConversation, on_delete=models.CASCADE, related_name='image')
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='conversation_images')
    data = models.BinaryField()
    created_at = models.DateTimeField()


class ConversationMessage(models.Model):
    storage_id = models.UUIDField(default=uuid.uuid4, unique=True, editable=False)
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
    storage_id = models.UUIDField(default=uuid.uuid4, unique=True, editable=False)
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
