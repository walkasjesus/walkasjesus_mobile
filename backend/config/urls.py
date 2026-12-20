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
from core.youtube import YouTubePreviewView
from core.kjv import KJVAvailabilityView, KJVStepView
from core.accounts import ConfirmEmailView, LoginView, LogoutView, RegisterView, ResetPasswordView, SendAccountLinkView
from core.groups import (
    CompleteTreatmentView, GroupDetailView, GroupListView, InvitationListView,
    InvitationView, JoinRequestView, MembershipView, ResolveJoinRequestView, RevokeInvitationView, TreatmentListView,
)

urlpatterns = [
    path('admin/', admin.site.urls),
    path('api/v1/catalog/', CatalogView.as_view(), name='catalog'),
    path('api/v1/media/youtube/<str:video_id>/', YouTubePreviewView.as_view(), name='youtube-preview'),
    path('api/v1/bible/kjv/availability/', KJVAvailabilityView.as_view(), name='kjv-availability'),
    path('api/v1/bible/kjv/steps/<int:step_id>/', KJVStepView.as_view(), name='kjv-step'),
    path('api/v1/accounts/register/', RegisterView.as_view(), name='register'),
    path('api/v1/accounts/confirm/', ConfirmEmailView.as_view(), name='confirm-email'),
    path('api/v1/accounts/login/', LoginView.as_view(), name='login'),
    path('api/v1/accounts/logout/', LogoutView.as_view(), name='logout'),
    path('api/v1/accounts/resend-confirmation/', SendAccountLinkView.as_view(action='verify'), name='resend-confirmation'),
    path('api/v1/accounts/forgot-password/', SendAccountLinkView.as_view(action='reset'), name='forgot-password'),
    path('api/v1/accounts/reset-password/', ResetPasswordView.as_view(), name='reset-password'),
    path('api/v1/groups/', GroupListView.as_view(), name='groups'),
    path('api/v1/groups/<int:group_id>/', GroupDetailView.as_view(), name='group'),
    path('api/v1/groups/<int:group_id>/requests/', JoinRequestView.as_view(), name='join-requests'),
    path('api/v1/groups/<int:group_id>/requests/<int:request_id>/', ResolveJoinRequestView.as_view(), name='resolve-request'),
    path('api/v1/groups/<int:group_id>/invitations/', InvitationListView.as_view(), name='invitations'),
    path('api/v1/groups/<int:group_id>/invitations/<int:invitation_id>/', RevokeInvitationView.as_view(), name='revoke-invitation'),
    path('api/v1/invitations/redeem/', InvitationView.as_view(), name='invitation'),
    path('api/v1/groups/<int:group_id>/members/<int:user_id>/', MembershipView.as_view(), name='membership'),
    path('api/v1/groups/<int:group_id>/treatments/', TreatmentListView.as_view(), name='treatments'),
    path('api/v1/groups/<int:group_id>/treatments/<int:treatment_id>/complete/', CompleteTreatmentView.as_view(), name='complete-treatment'),
]
