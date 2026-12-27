"""
URL configuration for config project.

The `urlpatterns` list routes URLs to views. For more information please see:
    https://docs.djangoproject.com/en/6.1/topics/http/urls/
Examples:
Function views
    1. Add an import:  from my_app import views
    2. Add a URL to urlpatterns:  path('', views.home, name='home')
Class-based views
    1. Add an import:  from other_app.views import Home
    2. Add a URL to urlpatterns:  path('', Home.as_view(), name='home')
Including another URLconf
    1. Import the include() function: from django.urls import include, path
    2. Add a URL to urlpatterns:  path('blog/', include('blog.urls'))
"""
from django.contrib import admin
from django.urls import path

from core.views import CatalogView
from core.terms import TermsView
from core.history import HistoryGrantView
from core.sync import SyncStateView
from core.privacy import AccountBlockView, AccountErasureView, GroupClosureView, PrivacyJobAdministrationView
from core.web_deletion import account_deletion_page
from core.calendar import CalendarAnswerView, CalendarEntryView, CalendarView, GroupCalendarView
from core.youtube import YouTubePreviewView
from core.instagram import InstagramEmbedView
from core.spotify import StepSongsView
from core.accounts import AccountMediaPreferencesView, LanguageDefaultView, account_confirmation_page
from core.group_places import PlaceSearchView
from core.group_map import GroupMapView
from core.kjv import KJVAvailabilityView, KJVStepView
from core.media_interactions import GroupQuestionShareView, MediaDiscussionView, MediaMessageImageView, MediaReadView, TreatmentProgressView
from core.moderation import ContentReportView, ReportAdministrationView
from core.inactivity import AccountActivityView, InactivityAdministrationView
from core.personal_export import PersonalExportView
from core.group_step_media import (
    GroupMediaDeleteView, GroupMediaDiscussionView, GroupMediaImageView, GroupMediaMessageImageView, GroupMediaProgressView, GroupMediaReadView,
    GroupMediaYouTubePreviewView, GroupMediaInstagramEmbedView, GroupStepMediaView, MediaSubmissionView,
)
from core.conversations import ConversationImageView, ConversationMessageImageView, ConversationMessagesView, ConversationReadView, ConversationSearchView, GroupConversationListView, GroupConversationUpdateView, StepConversationView
from core.accounts import AccountAppearanceView, AccountAvatarsView, AccountOnboardingView, AccountPrivacyView, AccountProfileView, ConfirmEmailView, LoginView, LogoutView, NotificationPreferencesView, RegisterView, RegistrationChallengeView, ResetPasswordView, SendAccountLinkView
from core.private_conversations import PrivateConversationListView, PrivateMessageImageView, PrivateMessagesView, PrivateReadView, PrivateRecipientsView, PrivateSearchView
from core.question_review import QuestionSubmissionListView, QuestionSubmissionRefreshView
from core.groups import (
    ArchivedGroupListView, ArchivedTreatmentListView, CompleteTreatmentView, GroupDetailView, GroupListView, GroupNavigationView, GroupStepNoticeView, GroupStepStatusView, GroupWelcomeReadView, InvitationListView,
    InvitationView, JoinRequestView, MembershipView, PersonalPreparationView, ResolveJoinRequestView, RevokeInvitationView, SelectStepProposalsView, StepProposalListView, TreatmentListView,
)

urlpatterns = [
    path('groups/map/', GroupMapView.as_view(), name='group-map'),
    path('account/delete/', account_deletion_page, name='account-deletion-page'),
    path('account/confirm/', account_confirmation_page, name='account-confirmation-page'),
    path('api/v1/sync/', SyncStateView.as_view(), name='sync'),
    path('api/v1/accounts/activity/', AccountActivityView.as_view(), name='account-activity'),
    path('api/v1/accounts/export/', PersonalExportView.as_view(), name='personal-export'),
    path('api/v1/admin/inactive/', InactivityAdministrationView.as_view(), name='inactive-accounts'),
    path('api/v1/admin/inactive/<int:user_id>/', InactivityAdministrationView.as_view(), name='inactive-account'),
    path('api/v1/reports/', ContentReportView.as_view(), name='content-reports'),
    path('api/v1/admin/reports/', ReportAdministrationView.as_view(), name='report-administration'),
    path('api/v1/admin/reports/<int:report_id>/', ReportAdministrationView.as_view(), name='report-detail'),
    path('api/v1/accounts/deletion/', AccountErasureView.as_view(), name='account-deletion'),
    path('api/v1/accounts/blocks/', AccountBlockView.as_view(http_method_names=['get', 'post', 'head', 'options']), name='account-blocks'),
    path('api/v1/accounts/blocks/<int:user_id>/', AccountBlockView.as_view(http_method_names=['delete', 'options']), name='account-block'),
    path('api/v1/groups/<int:group_id>/close/', GroupClosureView.as_view(), name='group-close'),
    path('api/v1/admin/privacy-jobs/', PrivacyJobAdministrationView.as_view(), name='privacy-jobs'),
    path('api/v1/admin/history-grants/', HistoryGrantView.as_view(http_method_names=['get', 'post', 'head', 'options']), name='history-grants'),
    path('api/v1/admin/history-grants/<int:grant_id>/', HistoryGrantView.as_view(http_method_names=['delete', 'options']), name='history-grant'),
    path('api/v1/accounts/terms/', TermsView.as_view(), name='account-terms'),
    path('admin/', admin.site.urls),
    path('api/v1/catalog/', CatalogView.as_view(), name='catalog'),
    path('api/v1/calendar/', CalendarView.as_view(), name='calendar'),
    path('api/v1/groups/<int:group_id>/calendar/', GroupCalendarView.as_view(), name='group-calendar'),
    path('api/v1/groups/<int:group_id>/calendar/<int:entry_id>/', CalendarEntryView.as_view(), name='calendar-entry'),
    path('api/v1/groups/<int:group_id>/calendar/<int:entry_id>/answer/', CalendarAnswerView.as_view(), name='calendar-answer'),
    path('api/v1/media/youtube/<str:video_id>/', YouTubePreviewView.as_view(), name='youtube-preview'),
    path('api/v1/media/instagram/<str:shortcode>/', InstagramEmbedView.as_view(), name='instagram-embed'),
    path('api/v1/groups/<int:group_id>/treatments/<int:treatment_id>/group-media/<int:media_id>/instagram/',
         GroupMediaInstagramEmbedView.as_view(), name='group-media-instagram-embed'),
    path('api/v1/steps/<int:step_id>/songs/', StepSongsView.as_view(), name='step-songs'),
    path('api/v1/bible/kjv/availability/', KJVAvailabilityView.as_view(), name='kjv-availability'),
    path('api/v1/bible/kjv/steps/<int:step_id>/', KJVStepView.as_view(), name='kjv-step'),
    path('api/v1/steps/<int:step_id>/question-proposals/', QuestionSubmissionListView.as_view(), name='question-proposals'),
    path('api/v1/steps/<int:step_id>/question-proposals/<int:submission_id>/refresh/', QuestionSubmissionRefreshView.as_view(), name='question-proposal-refresh'),
    path('api/v1/accounts/register/', RegisterView.as_view(), name='register'),
    path('api/v1/accounts/language/', LanguageDefaultView.as_view(), name='language-default'),
    path('api/v1/accounts/registration-challenge/', RegistrationChallengeView.as_view(), name='registration-challenge'),
    path('api/v1/accounts/confirm/', ConfirmEmailView.as_view(), name='confirm-email'),
    path('api/v1/accounts/login/', LoginView.as_view(), name='login'),
    path('api/v1/accounts/logout/', LogoutView.as_view(), name='logout'),
    path('api/v1/accounts/onboarding/', AccountOnboardingView.as_view(), name='account-onboarding'),
    path('api/v1/accounts/profile/', AccountProfileView.as_view(), name='account-profile'),
    path('api/v1/accounts/media-preferences/', AccountMediaPreferencesView.as_view(), name='account-media-preferences'),
    path('api/v1/accounts/appearance/', AccountAppearanceView.as_view(), name='account-appearance'),
    path('api/v1/accounts/avatars/', AccountAvatarsView.as_view(), name='account-avatars'),
    path('api/v1/accounts/notification-preferences/', NotificationPreferencesView.as_view(), name='notification-preferences'),
    path('api/v1/accounts/privacy/', AccountPrivacyView.as_view(), name='account-privacy'),
    path('api/v1/accounts/resend-confirmation/', SendAccountLinkView.as_view(action='verify'), name='resend-confirmation'),
    path('api/v1/accounts/forgot-password/', SendAccountLinkView.as_view(action='reset'), name='forgot-password'),
    path('api/v1/accounts/reset-password/', ResetPasswordView.as_view(), name='reset-password'),
    path('api/v1/groups/', GroupListView.as_view(), name='groups'),
    path('api/v1/groups/places/', PlaceSearchView.as_view(), name='group-places'),
    path('api/v1/groups/archive/', ArchivedGroupListView.as_view(), name='archived-groups'),
    path('api/v1/groups/archive/<int:group_id>/treatments/', ArchivedTreatmentListView.as_view(), name='archived-treatments'),
    path('api/v1/groups/navigation/', GroupNavigationView.as_view(), name='group-navigation'),
    path('api/v1/groups/welcomes/<int:welcome_id>/read/', GroupWelcomeReadView.as_view(), name='group-welcome-read'),
    path('api/v1/groups/step-status/', GroupStepStatusView.as_view(), name='group-step-status'),
    path('api/v1/groups/step-notifications/', GroupStepNoticeView.as_view(), name='group-step-notifications'),
    path('api/v1/groups/<int:group_id>/', GroupDetailView.as_view(), name='group'),
    path('api/v1/groups/<int:group_id>/requests/', JoinRequestView.as_view(), name='join-requests'),
    path('api/v1/groups/<int:group_id>/requests/<int:request_id>/', ResolveJoinRequestView.as_view(), name='resolve-request'),
    path('api/v1/groups/<int:group_id>/invitations/', InvitationListView.as_view(), name='invitations'),
    path('api/v1/groups/<int:group_id>/invitations/<int:invitation_id>/', RevokeInvitationView.as_view(), name='revoke-invitation'),
    path('api/v1/invitations/redeem/', InvitationView.as_view(), name='invitation'),
    path('api/v1/groups/<int:group_id>/members/<int:user_id>/', MembershipView.as_view(), name='membership'),
    path('api/v1/groups/<int:group_id>/treatments/', TreatmentListView.as_view(), name='treatments'),
    path('api/v1/groups/<int:group_id>/step-proposals/', StepProposalListView.as_view(), name='step-proposals'),
    path('api/v1/groups/<int:group_id>/step-proposals/select/', SelectStepProposalsView.as_view(), name='select-step-proposals'),
    path('api/v1/groups/<int:group_id>/conversations/', GroupConversationListView.as_view(), name='group-conversations'),
    path('api/v1/groups/<int:group_id>/conversations/<int:conversation_id>/', GroupConversationUpdateView.as_view(), name='group-conversation-update'),
    path('api/v1/groups/<int:group_id>/private-recipients/', PrivateRecipientsView.as_view(), name='private-recipients'),
    path('api/v1/private-conversations/', PrivateConversationListView.as_view(), name='private-conversations'),
    path('api/v1/private-conversations/<int:conversation_id>/messages/', PrivateMessagesView.as_view(), name='private-messages'),
    path('api/v1/private-conversations/<int:conversation_id>/messages/<int:message_id>/image/', PrivateMessageImageView.as_view(), name='private-message-image'),
    path('api/v1/private-conversations/<int:conversation_id>/messages/read/', PrivateReadView.as_view(), name='private-messages-read'),
    path('api/v1/private-conversations/<int:conversation_id>/messages/search/', PrivateSearchView.as_view(), name='private-messages-search'),
    path('api/v1/groups/<int:group_id>/steps/<int:step_id>/conversation/', StepConversationView.as_view(), name='step-conversation'),
    path('api/v1/groups/<int:group_id>/conversations/<int:conversation_id>/messages/', ConversationMessagesView.as_view(), name='conversation-messages'),
    path('api/v1/groups/<int:group_id>/conversations/<int:conversation_id>/messages/<int:message_id>/image/', ConversationMessageImageView.as_view(), name='conversation-message-image'),
    path('api/v1/groups/<int:group_id>/conversations/<int:conversation_id>/messages/search/', ConversationSearchView.as_view(), name='conversation-search'),
    path('api/v1/groups/<int:group_id>/conversations/<int:conversation_id>/messages/read/', ConversationReadView.as_view(), name='conversation-read'),
    path('api/v1/groups/<int:group_id>/conversations/<int:conversation_id>/image/', ConversationImageView.as_view(), name='conversation-image'),
    path('api/v1/groups/<int:group_id>/treatments/<int:treatment_id>/complete/', CompleteTreatmentView.as_view(), name='complete-treatment'),
    path('api/v1/groups/<int:group_id>/treatments/<int:treatment_id>/preparation/', PersonalPreparationView.as_view(), name='personal-preparation'),
    path('api/v1/groups/<int:group_id>/treatments/<int:treatment_id>/progress/', TreatmentProgressView.as_view(), name='treatment-progress'),
    path('api/v1/groups/<int:group_id>/treatments/<int:treatment_id>/media/<int:index>/discussion/', MediaDiscussionView.as_view(), name='media-discussion'),
    path('api/v1/groups/<int:group_id>/treatments/<int:treatment_id>/media/<int:index>/discussion/<int:message_id>/image/', MediaMessageImageView.as_view(), name='media-message-image'),
    path('api/v1/groups/<int:group_id>/treatments/<int:treatment_id>/media/<int:index>/read/', MediaReadView.as_view(), name='media-read'),
    path('api/v1/groups/<int:group_id>/treatments/<int:treatment_id>/questions/', MediaDiscussionView.as_view(), name='step-questions'),
    path('api/v1/groups/<int:group_id>/treatments/<int:treatment_id>/questions/share/', GroupQuestionShareView.as_view(), name='share-group-question'),
    path('api/v1/groups/<int:group_id>/treatments/<int:treatment_id>/questions/<int:message_id>/image/', MediaMessageImageView.as_view(), name='question-message-image'),
    path('api/v1/groups/<int:group_id>/treatments/<int:treatment_id>/questions/read/', MediaReadView.as_view(), name='step-questions-read'),
    path('api/v1/groups/<int:group_id>/treatments/<int:treatment_id>/group-media/', GroupStepMediaView.as_view(), name='group-step-media'),
    path('api/v1/groups/<int:group_id>/treatments/<int:treatment_id>/group-media/<int:media_id>/', GroupMediaDeleteView.as_view(), name='group-media-delete'),
    path('api/v1/groups/<int:group_id>/treatments/<int:treatment_id>/group-media/<int:index>/discussion/', GroupMediaDiscussionView.as_view(), name='group-media-discussion'),
    path('api/v1/groups/<int:group_id>/treatments/<int:treatment_id>/group-media/<int:index>/discussion/<int:message_id>/image/', GroupMediaMessageImageView.as_view(), name='group-media-message-image'),
    path('api/v1/groups/<int:group_id>/treatments/<int:treatment_id>/group-media/<int:index>/read/', GroupMediaReadView.as_view(), name='group-media-read'),
    path('api/v1/groups/<int:group_id>/treatments/<int:treatment_id>/group-media/<int:media_id>/progress/', GroupMediaProgressView.as_view(), name='group-media-progress'),
    path('api/v1/groups/<int:group_id>/treatments/<int:treatment_id>/group-media/<int:media_id>/image/', GroupMediaImageView.as_view(), name='group-media-image'),
    path('api/v1/groups/<int:group_id>/treatments/<int:treatment_id>/group-media/<int:media_id>/youtube/', GroupMediaYouTubePreviewView.as_view(), name='group-media-youtube'),
    path('api/v1/groups/<int:group_id>/treatments/<int:treatment_id>/group-media/<int:media_id>/review/', MediaSubmissionView.as_view(), name='group-media-review'),
]
