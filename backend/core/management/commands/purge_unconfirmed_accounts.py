from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone

from core.models import AccountEmail, RegistrationChallenge


class Command(BaseCommand):
    help = 'Delete expired, unconfirmed registrations with an explicit confirmation deadline.'

    def handle(self, *args, **options):
        now = timezone.now()
        user_ids = AccountEmail.objects.filter(confirmation_deadline__lte=now).values_list('user_id', flat=True)
        deleted = 0
        for user_id in user_ids.iterator():
            with transaction.atomic():
                user = get_user_model().objects.select_for_update().filter(
                    pk=user_id, is_active=False, is_staff=False, is_superuser=False,
                ).first()
                if user is None:
                    continue
                pending = AccountEmail.objects.select_for_update().filter(
                    user=user, confirmation_deadline__lte=now,
                ).exists()
                if pending:
                    user.delete()
                    deleted += 1
        challenges, _ = RegistrationChallenge.objects.filter(expires_at__lte=now).delete()
        self.stdout.write(f'Deleted {deleted} expired unconfirmed accounts and {challenges} expired challenges.')
