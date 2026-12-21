from django.db import transaction
from django.db.models import Count
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers, status
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from core.media_interactions import no_store, treatment_visibility
from core.models import ActiveCatalog, GroupNavigation, GroupTreatment, Invitation, JoinRequest, Membership, PersonalPreparation, StepVersion, StudyGroup


class GroupSerializer(serializers.ModelSerializer):
    favorite_step = serializers.IntegerField(min_value=1, max_value=77, allow_null=True, required=False)
    meeting_frequency = serializers.IntegerField(min_value=1, max_value=6, allow_null=True, required=False)
    meeting_day = serializers.IntegerField(min_value=0, max_value=6, allow_null=True, required=False)

    class Meta:
        model = StudyGroup
        fields = (
            'id', 'name', 'city', 'language', 'description', 'meeting_time',
            'audience', 'participant_count', 'goal', 'favorite_step',
            'meeting_frequency', 'meeting_day', 'meeting_period',
            'discoverable', 'open_for_members', 'created_at',
        )
        read_only_fields = ('id', 'created_at')

    def validate(self, attrs):
        instance = self.instance
        schedule_fields = ('meeting_frequency', 'meeting_day', 'meeting_period')
        if instance and 'meeting_time' in attrs and attrs['meeting_time'] != instance.meeting_time and not any(
            name in attrs for name in schedule_fields
        ):
            attrs.update(meeting_frequency=None, meeting_day=None, meeting_period='')

        def get_value(name, default):
            return attrs.get(name, getattr(instance, name, default))

        frequency = get_value('meeting_frequency', None)
        day = get_value('meeting_day', None)
        period = get_value('meeting_period', '')
        other = get_value('meeting_time', '')
        structured = (frequency is not None, day is not None, bool(period))
        if any(structured) and not all(structured):
            raise serializers.ValidationError('Frequency, day and period must be selected together.')
        if all(structured) and other:
            raise serializers.ValidationError('Choose a structured meeting time or an alternative, not both.')
        return attrs


class GroupFilterSerializer(serializers.Serializer):
    meeting_frequency = serializers.IntegerField(min_value=1, max_value=6, required=False)
    meeting_day = serializers.IntegerField(min_value=0, max_value=6, required=False)
    meeting_period = serializers.ChoiceField(choices=('morning', 'afternoon', 'evening'), required=False)


class TreatmentSerializer(serializers.ModelSerializer):
    step_id = serializers.IntegerField(source='version.step_id', read_only=True)
    catalog_revision = serializers.CharField(source='version.catalog_revision', read_only=True)
    content = serializers.JSONField(source='version.content', read_only=True)

    class Meta:
        model = GroupTreatment
        fields = ('id', 'step_id', 'catalog_revision', 'content', 'selected_at', 'completed_at')


class StepSelectionSerializer(serializers.Serializer):
    step_id = serializers.IntegerField(min_value=1, max_value=77)


class InvitationTokenSerializer(serializers.Serializer):
    token = serializers.UUIDField()


def active_membership(group, user, *, leader=False):
    membership = get_object_or_404(
        Membership, group=group, user=user, ended_at__isnull=True,
    )
    if leader and not membership.leader:
        raise PermissionDenied('A group leader is required.')
    return membership


def submit_join_request(group, user):
    if not group.open_for_members:
        return Response({'detail': 'This group is not accepting requests.'}, status=400)
    if Membership.objects.filter(group=group, user=user, ended_at__isnull=True).exists():
        return Response({'detail': 'Already a member.'}, status=400)
    join_request, created = JoinRequest.objects.get_or_create(
        group=group, user=user, resolved_at__isnull=True,
        defaults={'resolved_at': None},
    )
    return Response({'id': join_request.id}, status=201 if created else 200)


class GroupListView(APIView):
    def get_permissions(self):
        return [AllowAny()] if self.request.method == 'GET' else [IsAuthenticated()]

    def get(self, request):
        filters = GroupFilterSerializer(data=request.query_params)
        filters.is_valid(raise_exception=True)
        public = StudyGroup.objects.filter(discoverable=True, **filters.validated_data).order_by('name', 'id')
        mine = StudyGroup.objects.none()
        if request.user.is_authenticated:
            mine = StudyGroup.objects.filter(
                memberships__user=request.user, memberships__ended_at__isnull=True,
            ).distinct().order_by('name', 'id')
        return Response({
            'discoverable': GroupSerializer(public, many=True).data,
            'mine': GroupSerializer(mine, many=True).data,
        })

    @transaction.atomic
    def post(self, request):
        serializer = GroupSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        group = serializer.save()
        Membership.objects.create(group=group, user=request.user, leader=True)
        return Response(GroupSerializer(group).data, status=status.HTTP_201_CREATED)


class ArchivedGroupListView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        periods = Membership.objects.filter(user=request.user)
        active = periods.filter(ended_at__isnull=True).values('group_id')
        groups = StudyGroup.objects.filter(
            memberships__user=request.user, memberships__ended_at__isnull=False,
        ).exclude(pk__in=active).distinct().order_by('name', 'id')
        return no_store(Response(list(groups.values('id', 'name'))))


class ArchivedTreatmentListView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, group_id):
        periods = list(Membership.objects.filter(group_id=group_id, user=request.user))
        if not periods or any(period.ended_at is None for period in periods):
            raise PermissionDenied('A former group membership is required.')
        treatments = GroupTreatment.objects.filter(
            treatment_visibility(periods), group_id=group_id,
        ).select_related('version').order_by('id')
        data = TreatmentSerializer(treatments, many=True).data
        for treatment in data:
            treatment['completed_at'] = None
        return no_store(Response(data))


class GroupNavigationView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        last_group_id = GroupNavigation.objects.filter(
            user=request.user, last_group__memberships__user=request.user,
            last_group__memberships__ended_at__isnull=True,
        ).values_list('last_group_id', flat=True).first()
        pending_groups = list(JoinRequest.objects.filter(
            resolved_at__isnull=True, group__memberships__user=request.user,
            group__memberships__leader=True, group__memberships__ended_at__isnull=True,
        ).values('group_id', 'group__name').annotate(count=Count('id', distinct=True)).order_by('group__name', 'group_id'))
        response = Response({
            'last_group_id': last_group_id,
            'pending_count': sum(group['count'] for group in pending_groups),
            'pending_groups': [
                {'id': group['group_id'], 'name': group['group__name'], 'count': group['count']}
                for group in pending_groups
            ],
        })
        response['Cache-Control'] = 'private, no-store'
        return response

    @transaction.atomic
    def put(self, request):
        group_id = request.data.get('group_id')
        if not isinstance(group_id, int) or isinstance(group_id, bool) or group_id < 1:
            return Response({'detail': 'group_id must be a positive integer.'}, status=400)
        group = get_object_or_404(StudyGroup.objects.select_for_update(), pk=group_id)
        active_membership(group, request.user)
        GroupNavigation.objects.update_or_create(user=request.user, defaults={'last_group': group})
        response = Response(status=204)
        response['Cache-Control'] = 'private, no-store'
        return response


class GroupDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, group_id):
        group = get_object_or_404(StudyGroup, pk=group_id)
        membership = active_membership(group, request.user)
        return Response({
            'group': GroupSerializer(group).data,
            'leader': membership.leader,
            'members': [
                {
                    'id': member.user_id,
                    'leader': member.leader,
                    **({'email': member.user.email} if membership.leader or member.user_id == request.user.id else {}),
                }
                for member in group.memberships.filter(ended_at__isnull=True).select_related('user').order_by('id')
            ],
        })

    @transaction.atomic
    def patch(self, request, group_id):
        group = get_object_or_404(StudyGroup.objects.select_for_update(), pk=group_id)
        active_membership(group, request.user, leader=True)
        serializer = GroupSerializer(group, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)


class JoinRequestView(APIView):
    permission_classes = [IsAuthenticated]

    @transaction.atomic
    def post(self, request, group_id):
        group = get_object_or_404(StudyGroup.objects.select_for_update(), pk=group_id, discoverable=True)
        return submit_join_request(group, request.user)

    def get(self, request, group_id):
        group = get_object_or_404(StudyGroup, pk=group_id)
        active_membership(group, request.user, leader=True)
        requests = group.join_requests.filter(resolved_at__isnull=True).select_related('user').order_by('id')
        return Response([
            {'id': item.id, 'user_id': item.user_id, 'email': item.user.email, 'created_at': item.created_at}
            for item in requests
        ])


class ResolveJoinRequestView(APIView):
    permission_classes = [IsAuthenticated]

    @transaction.atomic
    def post(self, request, group_id, request_id):
        group = get_object_or_404(StudyGroup.objects.select_for_update(), pk=group_id)
        active_membership(group, request.user, leader=True)
        join_request = get_object_or_404(JoinRequest, pk=request_id, group=group, resolved_at__isnull=True)
        approved = request.data.get('approved')
        if not isinstance(approved, bool):
            return Response({'detail': 'approved must be a boolean.'}, status=400)
        if approved and not Membership.objects.filter(
            group=group, user=join_request.user, ended_at__isnull=True,
        ).exists():
            Membership.objects.create(group=group, user=join_request.user)
        join_request.approved = approved
        join_request.resolved_at = timezone.now()
        join_request.save(update_fields=['approved', 'resolved_at'])
        return Response(status=204)


class InvitationListView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, group_id):
        group = get_object_or_404(StudyGroup, pk=group_id)
        active_membership(group, request.user, leader=True)
        return Response([
            {'id': item.id, 'token': str(item.token), 'created_at': item.created_at}
            for item in group.invitations.filter(revoked_at__isnull=True).order_by('id')
        ])

    @transaction.atomic
    def post(self, request, group_id):
        group = get_object_or_404(StudyGroup.objects.select_for_update(), pk=group_id)
        active_membership(group, request.user, leader=True)
        if not group.open_for_members:
            return Response({'detail': 'This group is not accepting requests.'}, status=400)
        invitation = Invitation.objects.create(group=group)
        return Response({'id': invitation.id, 'token': str(invitation.token)}, status=201)


class InvitationView(APIView):
    permission_classes = [IsAuthenticated]

    @transaction.atomic
    def post(self, request):
        serializer = InvitationTokenSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        invitation = get_object_or_404(Invitation, token=serializer.validated_data['token'])
        group = get_object_or_404(StudyGroup.objects.select_for_update(), pk=invitation.group_id)
        if not group.invitations.filter(pk=invitation.pk, revoked_at__isnull=True).exists():
            return Response({'detail': 'Invitation not found.'}, status=404)
        return submit_join_request(group, request.user)


class RevokeInvitationView(APIView):
    permission_classes = [IsAuthenticated]

    @transaction.atomic
    def delete(self, request, group_id, invitation_id):
        group = get_object_or_404(StudyGroup.objects.select_for_update(), pk=group_id)
        active_membership(group, request.user, leader=True)
        invitation = get_object_or_404(Invitation, pk=invitation_id, group=group)
        if invitation.revoked_at is None:
            invitation.revoked_at = timezone.now()
            invitation.save(update_fields=['revoked_at'])
        return Response(status=204)


class MembershipView(APIView):
    permission_classes = [IsAuthenticated]

    @transaction.atomic
    def patch(self, request, group_id, user_id):
        group = get_object_or_404(StudyGroup.objects.select_for_update(), pk=group_id)
        active_membership(group, request.user, leader=True)
        membership = get_object_or_404(Membership, group=group, user_id=user_id, ended_at__isnull=True)
        leader = request.data.get('leader')
        if not isinstance(leader, bool):
            return Response({'detail': 'leader must be a boolean.'}, status=400)
        if membership.leader and not leader and group.memberships.filter(
            leader=True, ended_at__isnull=True,
        ).count() == 1:
            return Response({'detail': 'The group must retain a leader.'}, status=400)
        membership.leader = leader
        membership.save(update_fields=['leader'])
        return Response(status=204)

    @transaction.atomic
    def delete(self, request, group_id, user_id):
        group = get_object_or_404(StudyGroup.objects.select_for_update(), pk=group_id)
        actor = active_membership(group, request.user)
        if actor.user_id != user_id:
            active_membership(group, request.user, leader=True)
        membership = get_object_or_404(Membership, group=group, user_id=user_id, ended_at__isnull=True)
        if membership.leader and group.memberships.filter(leader=True, ended_at__isnull=True).count() == 1:
            return Response({'detail': 'The group must retain a leader.'}, status=400)
        membership.ended_at = timezone.now()
        membership.save(update_fields=['ended_at'])
        return Response(status=204)


class TreatmentListView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, group_id):
        group = get_object_or_404(StudyGroup, pk=group_id)
        active_membership(group, request.user)
        treatments = group.treatments.select_related('version').order_by('id')
        if 'step_id' in request.query_params:
            serializer = StepSelectionSerializer(data=request.query_params)
            serializer.is_valid(raise_exception=True)
            treatments = treatments.filter(version__step_id=serializer.validated_data['step_id'])
        return no_store(Response(TreatmentSerializer(treatments, many=True).data))

    @transaction.atomic
    def post(self, request, group_id):
        group = get_object_or_404(StudyGroup.objects.select_for_update(), pk=group_id)
        active_membership(group, request.user, leader=True)
        serializer = StepSelectionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        catalog = ActiveCatalog.objects.filter(pk=1).first()
        if catalog is None:
            return Response({'detail': 'No catalog has been imported.'}, status=503)
        step_id = serializer.validated_data['step_id']
        step = next((item for item in catalog.document['steps'] if item['id'] == step_id), None)
        if step is None:
            return Response({'detail': 'Step not found in the active catalog.'}, status=503)
        version = StepVersion.objects.create(
            step_id=step_id, catalog_revision=catalog.revision, content=step,
        )
        treatment = GroupTreatment.objects.create(group=group, version=version)
        return Response(TreatmentSerializer(treatment).data, status=201)


class CompleteTreatmentView(APIView):
    permission_classes = [IsAuthenticated]

    @transaction.atomic
    def post(self, request, group_id, treatment_id):
        group = get_object_or_404(StudyGroup.objects.select_for_update(), pk=group_id)
        active_membership(group, request.user, leader=True)
        treatment = get_object_or_404(GroupTreatment, pk=treatment_id, group=group)
        if treatment.completed_at is None:
            treatment.completed_at = timezone.now()
            treatment.save(update_fields=['completed_at'])
        return Response(TreatmentSerializer(treatment).data)


class PersonalPreparationSerializer(serializers.Serializer):
    notes = serializers.CharField(allow_blank=True, max_length=20000, trim_whitespace=False)
    prepared = serializers.BooleanField()


class PersonalPreparationView(APIView):
    permission_classes = [IsAuthenticated]

    def get_treatment(self, request, group_id, treatment_id):
        group = get_object_or_404(StudyGroup, pk=group_id)
        active_membership(group, request.user)
        return get_object_or_404(GroupTreatment, pk=treatment_id, group=group)

    def get(self, request, group_id, treatment_id):
        treatment = self.get_treatment(request, group_id, treatment_id)
        preparation = PersonalPreparation.objects.filter(treatment=treatment, user=request.user).first()
        response = Response(PersonalPreparationSerializer(preparation).data if preparation else {'notes': '', 'prepared': False})
        response['Cache-Control'] = 'private, no-store'
        return response

    @transaction.atomic
    def put(self, request, group_id, treatment_id):
        group = get_object_or_404(StudyGroup.objects.select_for_update(), pk=group_id)
        active_membership(group, request.user)
        treatment = get_object_or_404(GroupTreatment, pk=treatment_id, group=group)
        serializer = PersonalPreparationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        preparation, _ = PersonalPreparation.objects.update_or_create(
            treatment=treatment, user=request.user, defaults=serializer.validated_data,
        )
        response = Response(PersonalPreparationSerializer(preparation).data)
        response['Cache-Control'] = 'private, no-store'
        return response
