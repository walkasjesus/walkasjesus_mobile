from django import forms
from django.conf import settings
from django.http import Http404
from django.shortcuts import render
from django.utils import translation
from django.utils.translation import gettext as _, gettext_lazy
from django.views.decorators.http import require_http_methods
from rest_framework.exceptions import APIException

from core.accounts import authenticate_account
from core.privacy import last_led_groups, perform_account_erasure
from core.privacy_actions import account_identity


class CredentialsForm(forms.Form):
    email = forms.EmailField(label=gettext_lazy('Email address'), max_length=254,
                             widget=forms.EmailInput(attrs={'autocomplete': 'username'}))
    password = forms.CharField(label=gettext_lazy('Current password'), strip=False, max_length=1024,
                               widget=forms.PasswordInput(attrs={'autocomplete': 'current-password'}))

    def clean(self):
        data = super().clean()
        self.user = None
        if 'email' in data and 'password' in data:
            self.user = authenticate_account(data['email'], data['password'])
            if self.user is None:
                raise forms.ValidationError(gettext_lazy('The email address or password is incorrect.'))
        return data


class DeletionForm(CredentialsForm):
    email = forms.EmailField(widget=forms.HiddenInput, max_length=254)
    account_id = forms.UUIDField(widget=forms.HiddenInput)
    mode = forms.ChoiceField(label=gettext_lazy('Contributions'), initial='wipe', widget=forms.RadioSelect, choices=[
        ('wipe', gettext_lazy('Erase my app contributions')),
        ('retain', gettext_lazy('Keep contributions without my account name')),
    ])
    confirmed = forms.BooleanField(label=gettext_lazy('I understand that account deletion cannot be undone.'))
    close_last_groups = forms.BooleanField(
        required=False, label=gettext_lazy('Close groups where I am the last leader. Their permitted history remains read-only.'),
    )

    def clean(self):
        data = super().clean()
        if self.user is not None and data.get('account_id') != account_identity(self.user).storage_id:
            raise forms.ValidationError(gettext_lazy('The account changed. Start again.'))
        return data


@require_http_methods(['GET', 'POST'])
def account_deletion_page(request):
    requested = request.GET.get('language')
    language = requested if requested in dict(settings.LANGUAGES) else translation.get_language_from_request(request)
    with translation.override(language):
        stage = 'preview'
        done = False
        pending = 0
        groups = []
        status = 200
        form = CredentialsForm()
        if request.method == 'POST':
            stage = 'erase' if request.POST.get('stage') == 'erase' else 'preview'
            form = DeletionForm(request.POST) if stage == 'erase' else CredentialsForm(request.POST)
            if form.is_valid():
                if stage == 'preview':
                    groups = last_led_groups(form.user)
                    form = DeletionForm(initial={
                        'email': form.cleaned_data['email'], 'account_id': account_identity(form.user).storage_id,
                    })
                    stage = 'erase'
                else:
                    try:
                        result = perform_account_erasure(form.user, {
                            key: form.cleaned_data[key] for key in ('password', 'mode', 'confirmed', 'close_last_groups')
                        })
                    except (APIException, Http404):
                        form.add_error(None, _('Deletion could not be completed. Your account may have changed, or recovery storage needs attention.'))
                        status = 503
                    else:
                        status = result.status_code
                        if status in (200, 202):
                            done = True
                            pending = result.data['pending_website_erasures']
                        else:
                            groups = last_led_groups(form.user)
                            form.add_error(None, _('Check your password and explicitly confirm closing any groups where you are the last leader.'))
            else:
                status = 400
        response = render(request, 'core/account_deletion.html', {
            'form': form, 'stage': stage, 'done': done, 'pending': pending, 'groups': groups, 'language': language,
            'languages': settings.LANGUAGES,
        }, status=status)
        response['Cache-Control'] = 'private, no-store'
        response['Referrer-Policy'] = 'no-referrer'
        response['Content-Security-Policy'] = "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"
        return response
