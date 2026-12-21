import uuid

from django.contrib.auth import get_user_model, password_validation
from django.contrib.auth.hashers import make_password
from django.contrib.auth.tokens import PasswordResetTokenGenerator, default_token_generator
from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.mail import send_mail
from django.db import IntegrityError, transaction
from django.utils.encoding import force_bytes, force_str
from django.utils.http import urlsafe_base64_decode, urlsafe_base64_encode
from rest_framework import serializers
from rest_framework.authtoken.models import Token
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from core.models import AccountEmail


activation_token_generator = PasswordResetTokenGenerator()
activation_token_generator.key_salt = 'core.accounts.activation'


class EmailSerializer(serializers.Serializer):
    email = serializers.EmailField(max_length=254, trim_whitespace=True)

    def validate_email(self, value):
        return value.casefold()


class CredentialsSerializer(EmailSerializer):
    password = serializers.CharField(trim_whitespace=False, write_only=True, max_length=1024)


class RegistrationSerializer(CredentialsSerializer):
    name = serializers.CharField(max_length=150)


class AccountNameSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=150)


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


def send_account_email(user, action, language):
    uid = urlsafe_base64_encode(force_bytes(user.pk))
    generator = activation_token_generator if action == 'verify' else default_token_generator
    token = generator.make_token(user)
    link = f'walkasjesus://{action}?uid={uid}&token={token}'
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
    send_mail(subject, f'{body}\n\n{link}\n', None, [user.email])


def request_language(request):
    return 'nl' if request.headers.get('Accept-Language', '').lower().startswith('nl') else 'en'


class RegisterView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):
        serializer = RegistrationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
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
                AccountEmail.objects.create(user=user, normalized_email=email)
                send_account_email(user, 'verify', request_language(request))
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
        user.is_active = True
        user.save(update_fields=['is_active'])
        return Response(status=204)


class LoginView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):
        serializer = CredentialsSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        account = AccountEmail.objects.select_related('user').filter(
            normalized_email=serializer.validated_data['email'],
        ).first()
        if account is None:
            make_password(serializer.validated_data['password'])
        if account is None or not account.user.check_password(serializer.validated_data['password']) or not account.user.is_active:
            return Response({'detail': 'Invalid credentials or unconfirmed account.'}, status=400)
        token, _ = Token.objects.get_or_create(user=account.user)
        return Response({'token': token.key, 'email': account.user.email, 'user_id': account.user_id})


class LogoutView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        if isinstance(request.auth, Token):
            request.auth.delete()
        return Response(status=204)


class AccountProfileView(APIView):
    permission_classes = [IsAuthenticated]

    def profile_response(self, user):
        response = Response({'name': user.first_name, 'email': user.email})
        response['Cache-Control'] = 'private, no-store'
        return response

    def get(self, request):
        return self.profile_response(request.user)

    def patch(self, request):
        serializer = AccountNameSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        request.user.first_name = serializer.validated_data['name']
        request.user.save(update_fields=['first_name'])
        return self.profile_response(request.user)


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
        if account and account.user.is_active == (self.action == 'reset'):
            send_account_email(account.user, self.action, request_language(request))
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
