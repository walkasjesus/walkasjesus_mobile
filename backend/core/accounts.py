import base64
import io
import re
import secrets
import uuid
from collections.abc import Mapping
from datetime import timedelta
from urllib.parse import urlencode

from django.contrib.auth import get_user_model, password_validation
from django.contrib.auth.hashers import make_password
from django.contrib.auth.tokens import PasswordResetTokenGenerator, default_token_generator
from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.mail import send_mail
from django.db import IntegrityError, transaction
from django.shortcuts import get_object_or_404, render
from django.urls import reverse
from django.utils.html import escape
from django.views.decorators.http import require_GET
from django.utils.encoding import force_bytes, force_str
from django.utils import timezone
from django.utils.http import urlsafe_base64_decode, urlsafe_base64_encode
from PIL import Image, ImageOps
from rest_framework import serializers
from rest_framework.authtoken.models import Token
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from core.images import GroupMediaImageSerializer
from core.kjv import country_for_request
from core.models import AccountAppearance, AccountEmail, AccountMediaPreferences, AccountPrivacy, NotificationPreferences
from core.models import RegistrationChallenge, TermsAcceptance
from core.models import AccountContact
from core.terms import AcceptedTerms, CURRENT_TERMS, TermsConsentSerializer, terms_language


activation_token_generator = PasswordResetTokenGenerator()
activation_token_generator.key_salt = 'core.accounts.activation'


class EmailSerializer(serializers.Serializer):
    email = serializers.EmailField(max_length=254, trim_whitespace=True)

    def validate_email(self, value):
        return value.casefold()


class CredentialsSerializer(EmailSerializer):
    password = serializers.CharField(trim_whitespace=False, write_only=True, max_length=1024)


class RegistrationSerializer(CredentialsSerializer, TermsConsentSerializer):
    name = serializers.CharField(max_length=150)
    challenge_id = serializers.UUIDField()
    challenge_answer = serializers.IntegerField(min_value=0, max_value=18)


class AccountNameSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=150, required=False)
    phone = serializers.CharField(max_length=32, allow_blank=True, required=False)

    def validate_phone(self, value):
        if value and (not re.fullmatch(r'\+?[0-9 ()-]+', value) or not 7 <= sum(c.isdigit() for c in value) <= 15):
            raise serializers.ValidationError('Enter a valid phone number.')
        return value


class NotificationPreferencesSerializer(serializers.ModelSerializer):
    class Meta:
        model = NotificationPreferences
        fields = (
            'group_messages', 'private_messages', 'group_media', 'questions', 'reactions',
            'membership_requests', 'invitations', 'group_steps', 'calendar',
        )

    def to_internal_value(self, data):
        if isinstance(data, Mapping):
            unknown = set(data) - set(self.fields)
            if unknown:
                raise serializers.ValidationError({key: 'Unknown preference.' for key in unknown})
        return super().to_internal_value(data)


class TokenSerializer(serializers.Serializer):
    uid = serializers.CharField(max_length=128)
    token = serializers.CharField(max_length=256)


class ResetSerializer(TokenSerializer):
    password = serializers.CharField(trim_whitespace=False, write_only=True, max_length=1024)


def validate_password(password, user):
    try:
        password_validation.validate_password(password, user)
    except DjangoValidationError as error:
        raise serializers.ValidationError({'password': error.messages}) from error


def find_token_user(data, generator):
    try:
        uid = force_str(urlsafe_base64_decode(data['uid']))
        user = get_user_model().objects.select_for_update().get(pk=uid)
    except (TypeError, ValueError, UnicodeDecodeError, OverflowError, DjangoValidationError, get_user_model().DoesNotExist):
        return None
    return user if generator.check_token(user, data['token']) else None


def send_account_email(user, action, language, request):
    uid = urlsafe_base64_encode(force_bytes(user.pk))
    generator = activation_token_generator if action == 'verify' else default_token_generator
    token = generator.make_token(user)
    link = f'walkasjesus://{action}?uid={uid}&token={token}'
    if action == 'verify':
        link = request.build_absolute_uri(reverse('account-confirmation-page')) + '#' + urlencode({
            'uid': uid, 'token': token, 'language': language,
        })
    texts = {
        'en': {
            'verify': ('Confirm your account', 'Confirm your Walk as Jesus account:'),
            'reset': ('Reset your password', 'Reset your Walk as Jesus password:'),
        },
        'nl': {
            'verify': ('Bevestig je account', 'Bevestig je Wandel als Jezus-account:'),
            'reset': ('Herstel je wachtwoord', 'Herstel je Wandel als Jezus-wachtwoord:'),
        },
    }
    subject, body = texts[language][action]
    introduction = {
        'en': 'Welcome to Walk as Jesus! Discover the 77 steps, prepare personally and learn, share and walk together in a study group. Confirm your email to get started. This link expires after one hour.',
        'nl': 'Welkom bij Wandel als Jezus! Ontdek de 77 stappen, bereid je persoonlijk voor en leer, deel en wandel samen in een studiegroep. Bevestig je e-mailadres om te beginnen. Deze link verloopt na een uur.',
    }[language] if action == 'verify' else body
    send_mail(subject, f'{introduction}\n\n{body}\n\n{link}\n', None, [user.email],
              html_message=f'<p>{escape(introduction)}</p><p><a href="{escape(link)}">{escape(body)}</a></p>')


@require_GET
def account_confirmation_page(request):
    nonce = secrets.token_urlsafe(24)
    response = render(request, 'core/account_confirmation.html', {
        'nonce': nonce, 'confirm_url': reverse('confirm-email'),
    })
    response['Cache-Control'] = 'private, no-store'
    response['Referrer-Policy'] = 'no-referrer'
    response['Content-Security-Policy'] = (
        f"default-src 'none'; script-src 'nonce-{nonce}'; connect-src 'self'; "
        f"style-src 'nonce-{nonce}'; frame-ancestors 'none'; base-uri 'none'"
    )
    return response


def request_language(request):
    return 'nl' if request.headers.get('Accept-Language', '').lower().startswith('nl') else 'en'


class LanguageDefaultView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def get(self, request):
        response = Response({'language': 'nl' if country_for_request(request) == 'NL' else None})
        response['Cache-Control'] = 'private, no-store'
        return response


class RegistrationChallengeView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def get(self, request):
        left, right = secrets.randbelow(9) + 1, secrets.randbelow(9) + 1
        challenge = RegistrationChallenge.objects.create(
            answer=left + right, expires_at=timezone.now() + timedelta(minutes=10),
        )
        response = Response({'id': str(challenge.pk), 'left': left, 'right': right})
        response['Cache-Control'] = 'private, no-store'
        return response


class RegisterView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):
        serializer = RegistrationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        with transaction.atomic():
            challenge = RegistrationChallenge.objects.select_for_update().filter(
                pk=serializer.validated_data['challenge_id'],
            ).first()
            valid = (challenge is not None and challenge.expires_at > timezone.now()
                     and challenge.answer == serializer.validated_data['challenge_answer'])
            if challenge is not None:
                challenge.delete()
        if not valid:
            return Response({'detail': 'Invalid or expired human verification.'}, status=400)
        email = serializer.validated_data['email']
        password = serializer.validated_data['password']
        user = get_user_model()(
            username=uuid.uuid4().hex, email=email, first_name=serializer.validated_data['name'], is_active=False,
        )
        validate_password(password, user)
        user.set_password(password)
        try:
            with transaction.atomic():
                user.save()
                AccountEmail.objects.create(
                    user=user, normalized_email=email, onboarding_pending=True,
                    confirmation_deadline=timezone.now() + timedelta(hours=1),
                )
                TermsAcceptance.objects.create(user=user, version=CURRENT_TERMS, language=terms_language(request))
                send_account_email(user, 'verify', request_language(request), request)
        except IntegrityError:
            if not AccountEmail.objects.filter(normalized_email=email).exists():
                raise
            return Response({'detail': 'If registration is possible, a confirmation email has been sent.'}, status=202)
        return Response({'detail': 'If registration is possible, a confirmation email has been sent.'}, status=202)


class ConfirmEmailView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    @transaction.atomic
    def post(self, request):
        serializer = TokenSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = find_token_user(serializer.validated_data, activation_token_generator)
        if user is None or user.is_active:
            return Response({'detail': 'Invalid or expired link.'}, status=400)
        account = AccountEmail.objects.select_for_update().filter(user=user).first()
        if account is None or (account.confirmation_deadline and account.confirmation_deadline <= timezone.now()):
            return Response({'detail': 'Invalid or expired link.'}, status=400)
        user.is_active = True
        user.save(update_fields=['is_active'])
        account.confirmation_deadline = None
        account.save(update_fields=['confirmation_deadline'])
        return Response(status=204)


def authenticate_account(email, password):
    account = AccountEmail.objects.select_related('user').filter(normalized_email=email.casefold()).first()
    if account is None:
        make_password(password)
    if account is None or not account.user.check_password(password) or not account.user.is_active:
        return None
    return account.user


class LoginView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):
        serializer = CredentialsSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = authenticate_account(serializer.validated_data['email'], serializer.validated_data['password'])
        if user is None:
            return Response({'detail': 'Invalid credentials or unconfirmed account.'}, status=400)
        token, _ = Token.objects.get_or_create(user=user)
        return Response({'token': token.key, 'email': user.email, 'user_id': user.pk})


class LogoutView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        if isinstance(request.auth, Token):
            request.auth.delete()
        return Response(status=204)


class AccountOnboardingView(APIView):
    permission_classes = [AcceptedTerms]

    def get(self, request):
        account = get_object_or_404(AccountEmail, user=request.user)
        response = Response({'pending': account.onboarding_pending})
        response['Cache-Control'] = 'private, no-store'
        return response

    def post(self, request):
        account = get_object_or_404(AccountEmail, user=request.user)
        account.onboarding_pending = False
        account.save(update_fields=['onboarding_pending'])
        return Response(status=204)


class AccountProfileView(APIView):
    permission_classes = [IsAuthenticated]

    def profile_response(self, user):
        contact = AccountContact.objects.filter(user=user).first()
        response = Response({'name': user.first_name, 'email': user.email, 'phone': contact.phone if contact else ''})
        response['Cache-Control'] = 'private, no-store'
        return response

    def get(self, request):
        return self.profile_response(request.user)

    @transaction.atomic
    def patch(self, request):
        serializer = AccountNameSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = get_object_or_404(get_user_model().objects.select_for_update(), pk=request.user.pk, is_active=True)
        if 'name' in serializer.validated_data:
            user.first_name = serializer.validated_data['name']
            user.save(update_fields=['first_name'])
        if 'phone' in serializer.validated_data:
            AccountContact.objects.update_or_create(user=user, defaults={'phone': serializer.validated_data['phone']})
        return self.profile_response(user)


class MediaPreferencesSerializer(serializers.ModelSerializer):
    class Meta:
        model = AccountMediaPreferences
        fields = ('song_provider',)

    def to_internal_value(self, data):
        if isinstance(data, Mapping) and set(data) - set(self.fields):
            raise serializers.ValidationError({'non_field_errors': ['Unknown media preference.']})
        return super().to_internal_value(data)


class AccountMediaPreferencesView(APIView):
    permission_classes = [AcceptedTerms]

    def result(self, user):
        preferences = AccountMediaPreferences.objects.filter(user=user).first()
        response = Response({'song_provider': preferences.song_provider if preferences else 'youtube',
                             'spotify_embed_allowed': True})
        response['Cache-Control'] = 'private, no-store'
        return response

    def get(self, request):
        return self.result(request.user)

    @transaction.atomic
    def patch(self, request):
        serializer = MediaPreferencesSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = get_object_or_404(get_user_model().objects.select_for_update(), pk=request.user.pk, is_active=True)
        AccountMediaPreferences.objects.update_or_create(user=user, defaults=serializer.validated_data)
        return self.result(user)


def appearance_data(user_id, appearance):
    return {
        'user_id': user_id,
        'color': appearance.color if appearance else '#705938',
        'image': base64.b64encode(appearance.image).decode('ascii') if appearance and appearance.image else None,
    }


class AccountAppearanceView(APIView):
    permission_classes = [AcceptedTerms]

    def get(self, request):
        appearance = AccountAppearance.objects.filter(user=request.user).first()
        data = appearance_data(request.user.pk, appearance)
        data['photo_agreed'] = bool(appearance and appearance.photo_agreed_at)
        response = Response(data)
        response['Cache-Control'] = 'private, no-store'
        return response

    @transaction.atomic
    def patch(self, request):
        if not isinstance(request.data, Mapping) or not request.data or not set(request.data) <= {'color', 'image', 'photo_agreed'}:
            return Response({'detail': 'Invalid appearance fields.'}, status=400)
        color = request.data.get('color')
        if 'color' in request.data and (not isinstance(color, str) or not re.fullmatch(r'#[0-9a-fA-F]{6}', color)):
            return Response({'detail': 'Invalid color.'}, status=400)
        agreed = request.data.get('photo_agreed')
        if 'photo_agreed' in request.data and agreed is not True:
            return Response({'detail': 'The photo agreement must be accepted.'}, status=400)
        image = request.data.get('image')
        if 'image' in request.data and image is not None:
            serializer = GroupMediaImageSerializer(data={'image': image, 'rights_confirmed': True})
            serializer.is_valid(raise_exception=True)
            with Image.open(io.BytesIO(serializer.validated_data['image'])) as original:
                thumbnail = ImageOps.fit(original, (96, 96))
                output = io.BytesIO()
                thumbnail.save(output, format='JPEG', quality=80, optimize=True)
                image = output.getvalue()
        get_object_or_404(get_user_model().objects.select_for_update(), pk=request.user.pk, is_active=True)
        appearance = AccountAppearance.objects.filter(user=request.user).first()
        if appearance is None:
            appearance = AccountAppearance(user=request.user)
        if color is not None:
            appearance.color = color
        if 'image' in request.data:
            appearance.image = image
        if agreed and not appearance.photo_agreed_at:
            appearance.photo_agreed_at = timezone.now()
        appearance.save()
        data = appearance_data(request.user.pk, appearance)
        data['photo_agreed'] = bool(appearance.photo_agreed_at)
        response = Response(data)
        response['Cache-Control'] = 'private, no-store'
        return response


class AccountAvatarsView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        ids = request.data.get('ids') if isinstance(request.data, Mapping) else None
        if not isinstance(ids, list) or len(ids) > 100 or any(type(i) is not int or not 1 <= i <= 9223372036854775807 for i in ids):
            return Response({'detail': 'Invalid account IDs.'}, status=400)
        users = get_user_model().objects.filter(pk__in=set(ids), is_active=True).select_related('appearance')
        result = [appearance_data(user.pk, getattr(user, 'appearance', None)) for user in users]
        response = Response(result)
        response['Cache-Control'] = 'private, no-store'
        return response


class NotificationPreferencesView(APIView):
    permission_classes = [IsAuthenticated]

    def response(self, preferences):
        response = Response(NotificationPreferencesSerializer(preferences).data)
        response['Cache-Control'] = 'private, no-store'
        return response

    def get(self, request):
        preferences = NotificationPreferences.objects.filter(user=request.user).first()
        return self.response(preferences or NotificationPreferences(user=request.user))

    @transaction.atomic
    def patch(self, request):
        get_object_or_404(get_user_model().objects.select_for_update(), pk=request.user.pk, is_active=True)
        preferences, _ = NotificationPreferences.objects.get_or_create(user=request.user)
        serializer = NotificationPreferencesSerializer(preferences, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return self.response(preferences)


class AccountPrivacySerializer(serializers.ModelSerializer):
    class Meta:
        model = AccountPrivacy
        fields = ('allow_private_from_non_group',)


class AccountPrivacyView(APIView):
    permission_classes = [IsAuthenticated]

    def response(self, privacy):
        response = Response(AccountPrivacySerializer(privacy).data)
        response['Cache-Control'] = 'private, no-store'
        return response

    def get(self, request):
        privacy = AccountPrivacy.objects.filter(user=request.user).first()
        return self.response(privacy or AccountPrivacy(user=request.user))

    @transaction.atomic
    def patch(self, request):
        get_object_or_404(get_user_model().objects.select_for_update(), pk=request.user.pk, is_active=True)
        privacy, _ = AccountPrivacy.objects.get_or_create(user=request.user)
        serializer = AccountPrivacySerializer(privacy, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return self.response(privacy)


class SendAccountLinkView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []
    action = None

    def post(self, request):
        serializer = EmailSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        account = AccountEmail.objects.select_related('user').filter(
            normalized_email=serializer.validated_data['email'],
        ).first()
        if (account and account.user.is_active == (self.action == 'reset')
                and (self.action != 'verify' or account.confirmation_deadline is None
                     or account.confirmation_deadline > timezone.now())):
            send_account_email(account.user, self.action, request_language(request), request)
        return Response({'detail': 'If the account is eligible, an email has been sent.'}, status=202)


class ResetPasswordView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    @transaction.atomic
    def post(self, request):
        serializer = ResetSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = find_token_user(serializer.validated_data, default_token_generator)
        if user is None or not user.is_active:
            return Response({'detail': 'Invalid or expired link.'}, status=400)
        validate_password(serializer.validated_data['password'], user)
        user.set_password(serializer.validated_data['password'])
        user.save(update_fields=['password'])
        Token.objects.filter(user=user).delete()
        return Response(status=204)
