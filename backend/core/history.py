from django.contrib.auth import get_user_model
from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response
from rest_framework.views import APIView

from core.models import HistoryGrant, Membership, StudyGroup
from core.terms import AcceptedTerms


def membership_periods(group_id, user):
    periods = list(Membership.objects.filter(group_id=group_id, user=user).order_by('started_at', 'id'))
    if len(periods) > 1:
        periods.extend(HistoryGrant.objects.filter(group_id=group_id, user=user, revoked_at__isnull=True))
    return periods


class HistoryGrantSerializer(serializers.Serializer):
    group_id = serializers.IntegerField(min_value=1, max_value=9223372036854775807)
    user_id = serializers.IntegerField(min_value=1, max_value=9223372036854775807)
    started_at = serializers.DateTimeField()
    ended_at = serializers.DateTimeField()
    confirmed = serializers.BooleanField()

    def validate(self, attrs):
        if not attrs['confirmed']:
            raise serializers.ValidationError('Explicit confirmation is required.')
        periods = list(Membership.objects.filter(
            group_id=attrs['group_id'], user_id=attrs['user_id'],
        ).order_by('started_at', 'id'))
        if not periods or periods[-1].ended_at is not None or len(periods) < 2:
            raise serializers.ValidationError('A returned active group member is required.')
        start, end = attrs['started_at'], attrs['ended_at']
        if start >= end or end > timezone.now():
            raise serializers.ValidationError('Choose a bounded historical interval.')
        if not any(
            previous.ended_at is not None and previous.ended_at <= start < end <= current.started_at
            for previous, current in zip(periods, periods[1:])
        ):
            raise serializers.ValidationError('The interval must fit inside one missing membership period.')
        return attrs


def grant_data(grant):
    return {'id': grant.pk, 'group_id': grant.group_id, 'user_id': grant.user_id,
            'started_at': grant.started_at, 'ended_at': grant.ended_at,
            'created_by': grant.created_by_id, 'created_at': grant.created_at,
            'revoked_by': grant.revoked_by_id, 'revoked_at': grant.revoked_at}


class HistoryGrantView(APIView):
    permission_classes = [AcceptedTerms]

    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        self.require_administrator(request)

    @staticmethod
    def require_administrator(request):
        if not get_user_model().objects.filter(pk=request.user.pk, is_active=True, is_superuser=True).exists():
            raise PermissionDenied('Only the app administrator can manage history grants.')

    def get(self, request):
        before = request.query_params.get('before')
        grants = HistoryGrant.objects.order_by('-id')
        if before is not None:
            grants = grants.filter(pk__lt=serializers.IntegerField(
                min_value=1, max_value=9223372036854775807,
            ).run_validation(before))
        page = list(grants[:101])
        return self.response({'grants': [grant_data(grant) for grant in page[:100]],
                              'next_before': page[99].pk if len(page) > 100 else None})

    @transaction.atomic
    def post(self, request):
        group_id = serializers.IntegerField(min_value=1, max_value=9223372036854775807).run_validation(request.data.get('group_id'))
        get_object_or_404(StudyGroup.objects.select_for_update(), pk=group_id)
        serializer = HistoryGrantSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        values = {key: value for key, value in serializer.validated_data.items() if key != 'confirmed'}
        get_object_or_404(get_user_model(), pk=values['user_id'], is_active=True)
        grant, created = HistoryGrant.objects.get_or_create(**values, defaults={'created_by': request.user})
        if grant.revoked_at is not None:
            return self.response({'detail': 'This grant was revoked; use a different explicit interval.'}, status=409)
        return self.response(grant_data(grant), status=201 if created else 200)

    def delete(self, request, grant_id):
        from core.privacy import privacy_transaction
        from core.privacy_actions import account_identity, privacy_event

        with privacy_transaction() as journal:
            self.require_administrator(request)
            grant = get_object_or_404(HistoryGrant, pk=grant_id)
            get_object_or_404(StudyGroup.objects.select_for_update(), pk=grant.group_id)
            grant = get_object_or_404(HistoryGrant.objects.select_for_update(), pk=grant_id)
            if grant.revoked_at is None:
                journal.append(privacy_event(
                    'history_revoke', group_id=str(grant.group.storage_id),
                    account_id=str(account_identity(grant.user).storage_id),
                    started_at=grant.started_at.isoformat(), ended_at=grant.ended_at.isoformat(),
                    actor=str(account_identity(request.user).storage_id),
                ))
                journal.apply_pending()
        return self.response(status=204)

    @staticmethod
    def response(data=None, *, status=200):
        response = Response(data, status=status)
        response['Cache-Control'] = 'private, no-store'
        return response
