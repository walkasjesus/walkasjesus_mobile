from django.contrib.auth import get_user_model
from django.core.mail import send_mail
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.db.models import F, Q
from django.utils import timezone

from core.inactivity import months_before
from core.models import AccountLifecycle, TermsAcceptance


class Command(BaseCommand):
    help = 'Send a warning to accounts inactive for at least 22 calendar months; never delete accounts.'

    def handle(self, *args, **options):
        now = timezone.now()
        ids = AccountLifecycle.objects.filter(
            user__is_active=True, user__is_staff=False, user__is_superuser=False,
            last_activity_at__lte=months_before(now, 22),
        ).filter(Q(inactivity_warning_at__isnull=True) | Q(inactivity_warning_at__lt=F('last_activity_at'))).values_list('user_id', flat=True)
        sent = 0
        for user_id in ids.iterator():
            with transaction.atomic():
                user = get_user_model().objects.select_for_update().filter(
                    pk=user_id, is_active=True, is_staff=False, is_superuser=False,
                ).first()
                if user is None:
                    continue
                account = AccountLifecycle.objects.select_for_update().get(user=user)
                now = timezone.now()
                if account.last_activity_at > months_before(now, 22) or (
                    account.inactivity_warning_at and account.inactivity_warning_at >= account.last_activity_at
                ):
                    continue
                if not user.email:
                    raise CommandError(f'Cannot warn account {user.pk}: no email address is available.')
                language = TermsAcceptance.objects.filter(user=user).order_by('-accepted_at', '-id').values_list('language', flat=True).first()
                if language == 'nl':
                    subject = 'Je Walk as Jesus-account is al lang niet gebruikt'
                    body = ('Je hebt de ingelogde app 22 maanden niet gebruikt. Na twee jaar zonder gebruik kan de beheerder '
                            'je account afzonderlijk beoordelen voor opschoning. Open de app en log in om de inactiviteit te onderbreken. '
                            'Neem bij vragen contact op met info@walkasjesus.org.')
                else:
                    subject = 'Your Walk as Jesus account has been inactive'
                    body = ('You have not used the signed-in app for 22 months. After two years of inactivity the administrator '
                            'may individually review your account for cleanup. Open the app and sign in to interrupt inactivity. '
                            'For questions contact info@walkasjesus.org.')
                if send_mail(subject, body, None, [user.email], fail_silently=False) != 1:
                    raise CommandError(f'Warning for account {user.pk} was not accepted by the mail backend.')
                account.inactivity_warning_at = now
                account.save(update_fields=['inactivity_warning_at'])
                sent += 1
        self.stdout.write(f'Sent {sent} inactivity warnings; no accounts were deleted.')
