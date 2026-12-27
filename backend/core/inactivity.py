import calendar
from django.contrib.auth import get_user_model
from django.db import transaction
from django.db.models import F
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from core import models
from core.media_interactions import no_store
from core.privacy import last_led_groups, privacy_transaction
from core.privacy_actions import account_identity, privacy_event


def months_before(value, count):
    month = value.year * 12 + value.month - 1 - count
    year, month = divmod(month, 12)
    month += 1
    last_day = calendar.monthrange(year, month)[1]
    day = last_day if value.day == calendar.monthrange(value.year, value.month)[1] else min(value.day, last_day)
    return value.replace(year=year, month=month, day=day)


class AccountActivityView(APIView):
    permission_classes = [IsAuthenticated]

    @transaction.atomic
    def post(self, request):
        user = get_object_or_404(get_user_model().objects.select_for_update(), pk=request.user.pk, is_active=True)
        lifecycle = account_identity(user)
        models.AccountLifecycle.objects.filter(pk=lifecycle.pk).update(
            last_activity_at=timezone.now(), inactivity_warning_at=None,
        )
        return no_store(Response(status=204))


def require_admin(request):
    if not get_user_model().objects.filter(pk=request.user.pk, is_active=True, is_superuser=True).exists():
        raise PermissionDenied('Only the app administrator can review inactive accounts.')


def eligible_accounts(now):
    return models.AccountLifecycle.objects.filter(
        user__is_active=True, user__is_staff=False, user__is_superuser=False,
        last_activity_at__lte=months_before(now, 24),
        inactivity_warning_at__gte=F('last_activity_at'),
        inactivity_warning_at__lte=months_before(now, 2),
    )


class InactivityAdministrationView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        require_admin(request)
        accounts = eligible_accounts(timezone.now()).select_related('user').order_by('id')
        after = request.query_params.get('after')
        if after is not None:
            accounts = accounts.filter(pk__gt=serializers.IntegerField(min_value=1).run_validation(after))
        page = list(accounts[:51])
        return no_store(Response({
            'accounts': [{'id': item.user_id, 'name': item.user.first_name, 'email': item.user.email,
                          'last_activity_at': item.last_activity_at, 'warning_at': item.inactivity_warning_at}
                         for item in page[:50]],
            'next_after': page[49].pk if len(page) > 50 else None,
        }))

    def post(self, request, user_id):
        require_admin(request)
        if request.data.get('confirmed') is not True:
            return no_store(Response({'detail': 'Explicit confirmation is required.'}, status=400))
        expected = serializers.DateTimeField().run_validation(request.data.get('last_activity_at'))
        mode = serializers.ChoiceField(choices=('wipe', 'retain')).run_validation(request.data.get('mode'))
        with privacy_transaction() as journal:
            require_admin(request)
            user = get_object_or_404(get_user_model().objects.select_for_update(), pk=user_id, is_active=True)
            identity = get_object_or_404(eligible_accounts(timezone.now()).select_for_update(), user=user)
            if identity.last_activity_at != expected:
                return no_store(Response({'detail': 'Activity changed; review the account again.'}, status=409))
            if last_led_groups(user, lock=True):
                return no_store(Response({'detail': 'The account is the last leader of a group; appoint a successor first.'}, status=409))
            submissions = list(models.QuestionSubmission.objects.filter(user=user).values_list('submission_id', flat=True))
            journal.append(privacy_event(
                'account', account_id=str(identity.storage_id), mode=mode, close_groups=[],
                submissions=[str(value) for value in submissions],
            ))
            journal.apply_pending()
        return no_store(Response(status=204))
