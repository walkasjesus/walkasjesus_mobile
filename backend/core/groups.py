from django.contrib.auth import get_user_model
from django.db import transaction
from django.db.models import Count, Exists, Max, OuterRef, Prefetch, Q
from django.http import Http404
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers, status
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import AllowAny
from core.terms import AcceptedTerms
from rest_framework.response import Response
from rest_framework.views import APIView

from core.media_interactions import no_store, treatment_visibility
from core.history import membership_periods
from core.rich_notes import notes_text, validate_notes_document
from core.group_places import decode_place
from core.models import ActiveCatalog, GroupNavigation, GroupStepNotice, GroupStepProposal, GroupTreatment, GroupWelcome, Invitation, JoinRequest, Membership, PersonalPreparation, StepVersion, StudyGroup


class GroupSerializer(serializers.ModelSerializer):
    favorite_step = serializers.IntegerField(min_value=1, max_value=77, allow_null=True, required=False)
    meeting_frequency = serializers.IntegerField(min_value=1, max_value=6, allow_null=True, required=False)
    meeting_day = serializers.IntegerField(min_value=0, max_value=6, allow_null=True, required=False)
    max_participants = serializers.IntegerField(min_value=1, max_value=100000, allow_null=True, required=False)
    active_member_count = serializers.SerializerMethodField()
    map_place = serializers.CharField(max_length=2048, allow_null=True, required=False, write_only=True)

    def get_active_member_count(self, obj):
        if hasattr(obj, 'active_member_count'):
            return obj.active_member_count
        return obj.memberships.filter(ended_at__isnull=True).values('user_id').distinct().count()

    class Meta:
        model = StudyGroup
        fields = (
            'id', 'name', 'city', 'language', 'description', 'meeting_time',
            'audience', 'participant_count', 'goal', 'favorite_step',
            'max_participants', 'active_member_count', 'map_latitude', 'map_longitude', 'map_label', 'map_place',
            'meeting_frequency', 'meeting_day', 'meeting_period',
            'discoverable', 'open_for_members', 'created_at',
        )
        read_only_fields = ('id', 'created_at', 'map_latitude', 'map_longitude', 'map_label')

    def validate(self, attrs):
        instance = self.instance
        if 'map_place' in attrs:
            token = attrs.pop('map_place')
            if token is None:
                attrs.update(map_latitude=None, map_longitude=None, map_label='')
            else:
                place = decode_place(token)
                if place['city'] != attrs.get('city', getattr(instance, 'city', '')):
                    raise serializers.ValidationError({'map_place': 'Select the map city again after changing the city.'})
                attrs.update(map_latitude=place['latitude'], map_longitude=place['longitude'], map_label=place['label'])
        elif instance and attrs.get('city', instance.city) != instance.city:
            attrs.update(map_latitude=None, map_longitude=None, map_label='')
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
    language = serializers.CharField(max_length=20, required=False)
    audience = serializers.CharField(max_length=150, required=False)
    city = serializers.CharField(max_length=150, required=False)
    max_participants = serializers.IntegerField(min_value=1, max_value=100000, required=False)
    max_members = serializers.IntegerField(min_value=1, max_value=100000, required=False)


def groups_with_member_counts():
    return StudyGroup.objects.annotate(active_member_count=Count(
        'memberships__user_id', filter=Q(memberships__ended_at__isnull=True), distinct=True,
    ))


def discoverable_groups(params):
    filters = GroupFilterSerializer(data=params)
    filters.is_valid(raise_exception=True)
    lookups = {'language': 'language__iexact', 'audience': 'audience__icontains', 'city': 'city__icontains',
               'max_participants': 'max_participants__lte', 'max_members': 'active_member_count__lte'}
    return groups_with_member_counts().filter(
        discoverable=True, **{lookups.get(name, name): value for name, value in filters.validated_data.items()},
    ).order_by('name', 'id')


class TreatmentSerializer(serializers.ModelSerializer):
    step_id = serializers.IntegerField(source='version.step_id', read_only=True)
    catalog_revision = serializers.CharField(source='version.catalog_revision', read_only=True)
    content = serializers.JSONField(source='version.content', read_only=True)

    class Meta:
        model = GroupTreatment
        fields = ('id', 'step_id', 'catalog_revision', 'content', 'selected_at', 'completed_at')


class StepSelectionSerializer(serializers.Serializer):
    step_id = serializers.IntegerField(min_value=1, max_value=77)


class StepNoticeReadSerializer(serializers.Serializer):
    group_id = serializers.IntegerField(min_value=1, max_value=9223372036854775807)
    through = serializers.IntegerField(min_value=1, max_value=9223372036854775807)
    step_id = serializers.IntegerField(min_value=1, max_value=77, required=False)


def create_step_notices(group, actor, step_id, kind):
    recipients = group.memberships.filter(ended_at__isnull=True).exclude(user=actor).values_list('user_id', flat=True).distinct()
    GroupStepNotice.objects.bulk_create([
        GroupStepNotice(group=group, recipient_id=user_id, actor=actor, step_id=step_id, kind=kind)
        for user_id in recipients
    ])


def propose_group_step(group, actor, step_id):
    _, created = GroupStepProposal.objects.get_or_create(group=group, user=actor, step_id=step_id)
    if created:
        create_step_notices(group, actor, step_id, 'proposed')
    return created


class GroupStepNoticeView(APIView):
    permission_classes = [AcceptedTerms]

    def get(self, request):
        membership = Membership.objects.filter(group_id=OuterRef('group_id'), user=request.user, ended_at__isnull=True)
        notices = GroupStepNotice.objects.filter(recipient=request.user, read_at__isnull=True).annotate(
            active=Exists(membership),
        ).filter(active=True).values('group_id', 'step_id').annotate(count=Count('id'), through=Max('id')).order_by('group_id', 'step_id')
        groups = {}
        for notice in notices:
            group = groups.setdefault(notice['group_id'], {'id': notice['group_id'], 'unread': 0, 'through': 0, 'steps': []})
            group['unread'] += notice['count']
            group['through'] = max(group['through'], notice['through'])
            group['steps'].append({'id': notice['step_id'], 'unread': notice['count']})
        last_group_id = GroupNavigation.objects.filter(
            user=request.user, last_group__memberships__user=request.user,
            last_group__memberships__ended_at__isnull=True,
        ).values_list('last_group_id', flat=True).first()
        return no_store(Response({'last_group_id': last_group_id, 'groups': list(groups.values())}))

    @transaction.atomic
    def post(self, request):
        serializer = StepNoticeReadSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        group = get_object_or_404(StudyGroup.objects.select_for_update(), pk=data['group_id'])
        active_membership(group, request.user)
        notices = GroupStepNotice.objects.filter(
            group=group, recipient=request.user, read_at__isnull=True, id__lte=data['through'],
        )
        if 'step_id' in data:
            notices = notices.filter(step_id=data['step_id'])
        notices.update(read_at=timezone.now())
        return no_store(Response(status=204))


class ProposalSelectionSerializer(serializers.Serializer):
    step_ids = serializers.ListField(child=serializers.IntegerField(min_value=1, max_value=77), min_length=1, max_length=77)

    def validate_step_ids(self, value):
        if len(set(value)) != len(value):
            raise serializers.ValidationError('Each step must be selected only once.')
        return value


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
        return [AllowAny()] if self.request.method == 'GET' else [AcceptedTerms()]

    def get(self, request):
        public = discoverable_groups(request.query_params)
        mine = StudyGroup.objects.none()
        if request.user.is_authenticated:
            mine = groups_with_member_counts().filter(
                memberships__user=request.user, memberships__ended_at__isnull=True,
            ).distinct().order_by('name', 'id')
        pending = set()
        if request.user.is_authenticated:
            pending = set(JoinRequest.objects.filter(
                user=request.user, resolved_at__isnull=True,
            ).values_list('group_id', flat=True))
        return no_store(Response({
            'discoverable': GroupSerializer(public, many=True).data,
            'mine': GroupSerializer(mine, many=True).data,
            'requested_group_ids': sorted(pending),
        }))

    @transaction.atomic
    def post(self, request):
        serializer = GroupSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        group = serializer.save()
        Membership.objects.create(group=group, user=request.user, leader=True)
        return Response(GroupSerializer(group).data, status=status.HTTP_201_CREATED)


class ArchivedGroupListView(APIView):
    permission_classes = [AcceptedTerms]

    def get(self, request):
        periods = Membership.objects.filter(user=request.user)
        active = periods.filter(ended_at__isnull=True).values('group_id')
        groups = StudyGroup.objects.filter(
            memberships__user=request.user, memberships__ended_at__isnull=False,
        ).exclude(pk__in=active).distinct().order_by('name', 'id')
        return no_store(Response(list(groups.values('id', 'name'))))


class ArchivedTreatmentListView(APIView):
    permission_classes = [AcceptedTerms]

    def get(self, request, group_id):
        periods = membership_periods(group_id, request.user)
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
    permission_classes = [AcceptedTerms]

    def get(self, request):
        last_group_id = GroupNavigation.objects.filter(
            user=request.user, last_group__memberships__user=request.user,
            last_group__memberships__ended_at__isnull=True,
        ).values_list('last_group_id', flat=True).first()
        pending_groups = list(JoinRequest.objects.filter(
            resolved_at__isnull=True, group__memberships__user=request.user,
            group__memberships__leader=True, group__memberships__ended_at__isnull=True,
        ).values('group_id', 'group__name').annotate(count=Count('id', distinct=True)).order_by('group__name', 'group_id'))
        invitation_groups = list(Invitation.objects.filter(
            revoked_at__isnull=True, group__memberships__user=request.user,
            group__memberships__leader=True, group__memberships__ended_at__isnull=True,
        ).values('group_id').annotate(count=Count('id', distinct=True)).order_by('group_id'))
        welcomes = GroupWelcome.objects.filter(
            membership__user=request.user, membership__ended_at__isnull=True, read_at__isnull=True,
        ).select_related('membership').prefetch_related(Prefetch(
            'membership__group', queryset=groups_with_member_counts(),
        )).order_by('id')
        response = Response({
            'last_group_id': last_group_id,
            'pending_count': sum(group['count'] for group in pending_groups),
            'pending_groups': [
                {'id': group['group_id'], 'name': group['group__name'], 'count': group['count']}
                for group in pending_groups
            ],
            'invitation_groups': [{'id': item['group_id'], 'count': item['count']} for item in invitation_groups],
            'welcomes': [
                {'id': welcome.id, 'first_group': welcome.first_group, 'group': GroupSerializer(welcome.membership.group).data}
                for welcome in welcomes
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


class GroupWelcomeReadView(APIView):
    permission_classes = [AcceptedTerms]

    @transaction.atomic
    def post(self, request, welcome_id):
        welcome = get_object_or_404(
            GroupWelcome.objects.select_for_update(), pk=welcome_id, membership__user=request.user,
            membership__ended_at__isnull=True,
        )
        if welcome.read_at is None:
            welcome.read_at = timezone.now()
            welcome.save(update_fields=['read_at'])
        return no_store(Response(status=204))


class GroupStepStatusView(APIView):
    permission_classes = [AcceptedTerms]

    def get(self, request):
        group = GroupNavigation.objects.filter(
            user=request.user, last_group__memberships__user=request.user,
            last_group__memberships__ended_at__isnull=True,
        ).values('last_group_id', 'last_group__name').first()
        if not group or group['last_group_id'] is None:
            return no_store(Response({'group': None, 'steps': []}))
        treatments = GroupTreatment.objects.filter(group_id=group['last_group_id']).values('version__step_id').annotate(
            active_count=Count('id', filter=Q(completed_at__isnull=True)),
        ).order_by('version__step_id')
        return no_store(Response({
            'group': {'id': group['last_group_id'], 'name': group['last_group__name']},
            'steps': [
                {'id': treatment['version__step_id'], 'status': 'active' if treatment['active_count'] else 'completed'}
                for treatment in treatments
            ],
        }))


class GroupDetailView(APIView):
    permission_classes = [AcceptedTerms]

    def get(self, request, group_id):
        group = get_object_or_404(StudyGroup, pk=group_id)
        membership = active_membership(group, request.user)
        return no_store(Response({
            'group': GroupSerializer(group).data,
            'leader': membership.leader,
            'members': [
                {
                    'id': member.user_id,
                    'leader': member.leader,
                    'name': member.user.first_name,
                    'email': member.user.email,
                    'phone': member.user.contact.phone if hasattr(member.user, 'contact') else '',
                }
                for member in group.memberships.filter(ended_at__isnull=True).select_related('user', 'user__contact').order_by('id')
            ],
        }))

    @transaction.atomic
    def patch(self, request, group_id):
        group = get_object_or_404(StudyGroup.objects.select_for_update(), pk=group_id)
        active_membership(group, request.user, leader=True)
        serializer = GroupSerializer(group, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)


class JoinRequestView(APIView):
    permission_classes = [AcceptedTerms]

    @transaction.atomic
    def post(self, request, group_id):
        group = get_object_or_404(StudyGroup.objects.select_for_update(), pk=group_id, discoverable=True)
        return submit_join_request(group, request.user)

    def get(self, request, group_id):
        group = get_object_or_404(StudyGroup, pk=group_id)
        active_membership(group, request.user, leader=True)
        requests = list(group.join_requests.filter(resolved_at__isnull=True).select_related('user').order_by('id'))
        previous_members = set(Membership.objects.filter(
            group=group, user_id__in=[item.user_id for item in requests],
        ).values_list('user_id', flat=True))
        return Response([
            {'id': item.id, 'user_id': item.user_id, 'email': item.user.email, 'created_at': item.created_at,
             'returning': item.user_id in previous_members}
            for item in requests
        ])


class ResolveJoinRequestView(APIView):
    permission_classes = [AcceptedTerms]

    @transaction.atomic
    def post(self, request, group_id, request_id):
        group = get_object_or_404(StudyGroup.objects.select_for_update(), pk=group_id)
        active_membership(group, request.user, leader=True)
        join_request = get_object_or_404(JoinRequest, pk=request_id, group=group, resolved_at__isnull=True)
        approved = request.data.get('approved')
        if not isinstance(approved, bool):
            return Response({'detail': 'approved must be a boolean.'}, status=400)
        include_history = request.data.get('include_history', False)
        if not isinstance(include_history, bool) or (include_history and not approved):
            return Response({'detail': 'include_history requires approval and must be a boolean.'}, status=400)
        if include_history and Membership.objects.filter(group=group, user=join_request.user).exists():
            return Response({'detail': 'A returning member cannot receive missing history here.'}, status=400)
        if approved and not Membership.objects.filter(
            group=group, user=join_request.user, ended_at__isnull=True,
        ).exists():
            get_user_model().objects.select_for_update().get(pk=join_request.user_id)
            first_group = not Membership.objects.filter(user=join_request.user, ended_at__isnull=True).exists()
            membership = Membership.objects.create(
                group=group, user=join_request.user, history_start=group.created_at if include_history else None,
            )
            GroupWelcome.objects.create(membership=membership, first_group=first_group)
            if first_group:
                GroupNavigation.objects.update_or_create(user=join_request.user, defaults={'last_group': group})
        join_request.approved = approved
        join_request.resolved_at = timezone.now()
        join_request.save(update_fields=['approved', 'resolved_at'])
        return Response(status=204)


class InvitationListView(APIView):
    permission_classes = [AcceptedTerms]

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
    permission_classes = [AcceptedTerms]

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
    permission_classes = [AcceptedTerms]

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
    permission_classes = [AcceptedTerms]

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

    def delete(self, request, group_id, user_id):
        from core.privacy import privacy_transaction
        from core.privacy_actions import account_identity, privacy_event

        with privacy_transaction() as journal:
            group = get_object_or_404(StudyGroup.objects.select_for_update(), pk=group_id)
            actor = active_membership(group, request.user)
            if actor.user_id != user_id:
                active_membership(group, request.user, leader=True)
            membership = get_object_or_404(Membership, group=group, user_id=user_id, ended_at__isnull=True)
            if membership.leader and group.memberships.filter(leader=True, ended_at__isnull=True).count() == 1:
                return Response({'detail': 'The group must retain a leader.'}, status=400)
            journal.append(privacy_event(
                'membership_end', group_id=str(group.storage_id),
                account_id=str(account_identity(membership.user).storage_id),
                actor=str(account_identity(request.user).storage_id),
            ))
            journal.apply_pending()
        return Response(status=204)


class TreatmentListView(APIView):
    permission_classes = [AcceptedTerms]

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
        create_step_notices(group, request.user, step_id, 'selected')
        GroupStepProposal.objects.filter(group=group, step_id=step_id).delete()
        return Response(TreatmentSerializer(treatment).data, status=201)


class StepProposalListView(APIView):
    permission_classes = [AcceptedTerms]

    def get(self, request, group_id):
        group = get_object_or_404(StudyGroup, pk=group_id)
        active_membership(group, request.user)
        grouped = {}
        for proposal in group.step_proposals.select_related('user').order_by('step_id', 'created_at', 'id'):
            item = grouped.setdefault(proposal.step_id, {'step_id': proposal.step_id, 'proposers': [], 'mine': False})
            item['proposers'].append({'id': proposal.user_id, 'name': proposal.user.first_name})
            if proposal.user_id == request.user.pk:
                item['mine'] = True
        return no_store(Response(list(grouped.values())))

    @transaction.atomic
    def post(self, request, group_id):
        group = get_object_or_404(StudyGroup.objects.select_for_update(), pk=group_id)
        active_membership(group, request.user)
        serializer = StepSelectionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        step_id = serializer.validated_data['step_id']
        catalog = ActiveCatalog.objects.filter(pk=1).first()
        if catalog is None:
            return Response({'detail': 'No catalog has been imported.'}, status=503)
        if not any(item['id'] == step_id for item in catalog.document['steps']):
            return Response({'detail': 'Step not found in the active catalog.'}, status=400)
        created = propose_group_step(group, request.user, step_id)
        return Response({'created': created}, status=201 if created else 200)

    @transaction.atomic
    def delete(self, request, group_id):
        group = get_object_or_404(StudyGroup.objects.select_for_update(), pk=group_id)
        active_membership(group, request.user)
        serializer = StepSelectionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        proposal = get_object_or_404(group.step_proposals, user=request.user, step_id=serializer.validated_data['step_id'])
        proposal.delete()
        return Response(status=204)


class SelectStepProposalsView(APIView):
    permission_classes = [AcceptedTerms]

    @transaction.atomic
    def post(self, request, group_id):
        group = get_object_or_404(StudyGroup.objects.select_for_update(), pk=group_id)
        active_membership(group, request.user, leader=True)
        serializer = ProposalSelectionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        step_ids = serializer.validated_data['step_ids']
        proposed = set(group.step_proposals.filter(step_id__in=step_ids).values_list('step_id', flat=True))
        if proposed != set(step_ids):
            return Response({'detail': 'One or more proposals are no longer available.'}, status=409)
        catalog = ActiveCatalog.objects.filter(pk=1).first()
        if catalog is None:
            return Response({'detail': 'No catalog has been imported.'}, status=503)
        steps = {item['id']: item for item in catalog.document['steps'] if item['id'] in proposed}
        if set(steps) != proposed:
            return Response({'detail': 'One or more steps are missing from the active catalog.'}, status=503)
        treatments = []
        for step_id in step_ids:
            version = StepVersion.objects.create(step_id=step_id, catalog_revision=catalog.revision, content=steps[step_id])
            treatments.append(GroupTreatment.objects.create(group=group, version=version))
            create_step_notices(group, request.user, step_id, 'selected')
        group.step_proposals.filter(step_id__in=step_ids).delete()
        return Response(TreatmentSerializer(treatments, many=True).data, status=201)


class CompleteTreatmentView(APIView):
    permission_classes = [AcceptedTerms]

    @transaction.atomic
    def post(self, request, group_id, treatment_id):
        group = get_object_or_404(StudyGroup.objects.select_for_update(), pk=group_id)
        active_membership(group, request.user, leader=True)
        treatment = get_object_or_404(GroupTreatment, pk=treatment_id, group=group)
        if treatment.completed_at is None:
            treatment.completed_at = timezone.now()
            treatment.save(update_fields=['completed_at'])
            create_step_notices(group, request.user, treatment.version.step_id, 'completed')
        return Response(TreatmentSerializer(treatment).data)


class PersonalPreparationSerializer(serializers.Serializer):
    notes = serializers.CharField(allow_blank=True, max_length=20000, trim_whitespace=False)
    prepared = serializers.BooleanField()
    notes_document = serializers.JSONField(required=False, allow_null=True, validators=[validate_notes_document])

    def validate(self, attrs):
        document = attrs.get('notes_document')
        attrs['notes_document'] = document
        if document is not None:
            attrs['notes'] = notes_text(document)
        return attrs


class PersonalPreparationView(APIView):
    permission_classes = [AcceptedTerms]

    def get_treatment(self, request, group_id, treatment_id):
        periods = membership_periods(group_id, request.user)
        if not periods:
            raise Http404
        return get_object_or_404(GroupTreatment.objects.filter(treatment_visibility(periods)), pk=treatment_id, group_id=group_id)

    @transaction.atomic
    def get(self, request, group_id, treatment_id):
        treatment = self.get_treatment(request, group_id, treatment_id)
        preparation = PersonalPreparation.objects.filter(treatment=treatment, user=request.user).first()
        response = Response(PersonalPreparationSerializer(preparation).data if preparation else {'notes': '', 'prepared': False, 'notes_document': None})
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
