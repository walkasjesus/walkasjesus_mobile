import io
import threading
import unicodedata
from pathlib import Path

from django.contrib.auth import get_user_model
from django.db import transaction
from django.db.models import Exists, F, OuterRef, Q, Subquery
from django.db.models.functions import Coalesce
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas
from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.views import APIView

from core import models
from core.conversations import accessible_conversations
from core.group_step_media import group_media_identity
from core.history import membership_periods
from core.media_interactions import media_identities, no_store, treatment_visibility, visible_messages, visible_periods
from core.private_conversations import conversations_for
from core.terms import AcceptedTerms


MAX_EXPORT_BYTES = 32_000_000
MAX_PDF_CHARACTERS = 250_000
FONT_DIR = Path(__file__).parent / 'export_fonts'
PDF_LOCK = threading.Lock()
COPY = {
    'en': {
        'title': 'Personal export', 'account': 'Account', 'name': 'Name', 'email': 'Email', 'phone': 'Phone',
        'joined': 'Registered', 'group': 'Group', 'private': 'Private conversation', 'conversation': 'Conversation',
        'step': 'Step', 'selected': 'Selected', 'completed': 'Completed', 'preparation': 'Personal preparation',
        'prepared': 'Prepared', 'yes': 'Yes', 'no': 'No', 'questions': 'Questions and comments',
        'member': 'Member', 'photo': 'Photo', 'media': 'Group media', 'preferences': 'Preferences',
        'private_setting': 'Private messages from non-members', 'songs': 'Preferred music service',
        'notifications': 'Notifications', 'submissions': 'My submitted questions',
        'font_notice': 'PDF fonts: Kalam, Copyright 2014 Indian Type Foundry; Noto Emoji, Copyright 2013 Google LLC. SIL Open Font License 1.1: https://openfontlicense.org/open-font-license-official-text/',
        'question': 'Question', 'comment': 'Comment', 'maybe': 'Maybe', 'poll_answers': 'My date poll answers',
    },
    'nl': {
        'title': 'Persoonlijke export', 'account': 'Account', 'name': 'Naam', 'email': 'E-mailadres', 'phone': 'Telefoon',
        'joined': 'Geregistreerd', 'group': 'Groep', 'private': 'Privégesprek', 'conversation': 'Gesprek',
        'step': 'Stap', 'selected': 'Geselecteerd', 'completed': 'Afgerond', 'preparation': 'Persoonlijke voorbereiding',
        'prepared': 'Voorbereid', 'yes': 'Ja', 'no': 'Nee', 'questions': 'Vragen en reacties',
        'member': 'Lid', 'photo': 'Foto', 'media': 'Groepsmedia', 'preferences': 'Instellingen',
        'private_setting': 'Privéberichten van niet-groepsleden', 'songs': 'Voorkeursdienst voor muziek',
        'notifications': 'Meldingen', 'submissions': 'Mijn ingestuurde vragen',
        'font_notice': 'PDF-lettertypen: Kalam, Copyright 2014 Indian Type Foundry; Noto Emoji, Copyright 2013 Google LLC. SIL Open Font License 1.1: https://openfontlicense.org/open-font-license-official-text/',
        'question': 'Vraag', 'comment': 'Reactie', 'maybe': 'Misschien', 'poll_answers': 'Mijn antwoorden op datumprikkers',
    },
}


class ExportTooLarge(Exception):
    pass


class UnsupportedExportText(Exception):
    pass


class UnicodeTTFont(TTFont):
    def addObjects(self, doc):
        state = self.state.get(doc)
        subsets = [list(subset) for subset in state.subsets] if state else []
        names = [self.getSubsetInternalName(index, doc)[1:] for index in range(len(subsets))]
        super().addObjects(doc)
        # ReportLab's ToUnicode maps supplementary code points as invalid five-digit hex values.
        for name, subset in zip(names, subsets):
            font = doc.idToObject[name]
            cmap = doc.idToObject[font.ToUnicode.name]
            for index, codepoint in enumerate(subset):
                if codepoint > 0xFFFF:
                    old = f'<{index:02X}> <{codepoint:04X}>'
                    if old not in cmap.content:
                        raise RuntimeError('Unexpected ReportLab Unicode mapping')
                    utf16 = chr(codepoint).encode('utf-16-be').hex().upper()
                    cmap.content = cmap.content.replace(old, f'<{index:02X}> <{utf16}>')


class ExportDocument:
    def __init__(self, language, include_images):
        self.copy = COPY[language]
        self.include_images = include_images
        self.items = []
        self.size = 0
        self.characters = 0

    def text(self, value):
        value = str(value)
        self.size += len(value.encode('utf-8')) + 1
        self.characters += len(value) + 1
        self._check_size()
        self.items.append(('text', value))

    def image(self, value):
        if self.include_images and value:
            data = bytes(value)
            self.size += len(data)
            self._check_size()
            self.items.append(('image', data))

    def _check_size(self):
        if self.size > MAX_EXPORT_BYTES or (self.include_images and self.characters > MAX_PDF_CHARACTERS):
            raise ExportTooLarge


def _image(document, obj):
    if document.include_images:
        image = getattr(obj, 'image', None)
        if image is not None:
            document.image(image.data)


def _message_lines(document, messages, *, group_names=None, media_labels=None):
    t = document.copy
    for message in messages.iterator(chunk_size=1):
        if media_labels is not None:
            label = media_labels[(message.step_id, message.media_id, message.group_media)]
            document.text(f"{t['step']} {message.step_id} / {label} / {t[message.kind]}")
        name = message.user.first_name if group_names is None or message.user_id in group_names else ''
        name = name or f"{t['member']} {message.user_id}"
        document.text(f'{message.created_at.isoformat()}  {name}: {message.visible_text}')
        _image(document, message)


def _with_visible_text(query, edit_model, periods=None):
    edits = edit_model.objects.filter(message_id=OuterRef('pk'))
    if periods is not None:
        edits = edits.filter(visible_periods(periods))
    edits = edits.order_by('-created_at', '-id').values('text')[:1]
    return query.annotate(visible_text=Coalesce(Subquery(edits), F('text'))).select_related('user').order_by('created_at', 'id')


def collect_export(user, language, include_images):
    document = ExportDocument(language, include_images)
    t = document.copy
    document.text(t['title'])
    document.text(f"\n{t['account']}")
    document.text(f"{t['name']}: {user.first_name}")
    document.text(f"{t['email']}: {user.email}")
    document.text(f"{t['joined']}: {user.date_joined.isoformat()}")
    contact = models.AccountContact.objects.filter(user=user).first()
    document.text(f"{t['phone']}: {contact.phone if contact else ''}")
    appearance = models.AccountAppearance.objects.filter(user=user).first()
    if appearance:
        document.text(f"Avatar: {appearance.color}")
        if appearance.image:
            document.image(appearance.image)
    privacy = models.AccountPrivacy.objects.filter(user=user).first()
    media_preferences = models.AccountMediaPreferences.objects.filter(user=user).first()
    document.text(f"\n{t['preferences']}")
    document.text(f"{t['private_setting']}: {t['yes'] if privacy and privacy.allow_private_from_non_group else t['no']}")
    document.text(f"{t['songs']}: {media_preferences.song_provider if media_preferences else 'youtube'}")
    notifications = models.NotificationPreferences.objects.filter(user=user).first()
    if notifications:
        for field in ('group_messages', 'private_messages', 'group_media', 'questions', 'reactions',
                      'membership_requests', 'invitations', 'group_steps', 'calendar'):
            document.text(f"{t['notifications']} / {field}: {t['yes'] if getattr(notifications, field) else t['no']}")
    questions = models.QuestionSubmission.objects.filter(user=user).order_by('created_at', 'id')
    if questions.exists():
        document.text(f"\n{t['submissions']}")
        for question in questions.iterator():
            document.text(f"{t['step']} {question.step_id} ({question.language}, {question.status}): {question.text}")

    group_ids = models.Membership.objects.filter(user=user).values_list('group_id', flat=True).distinct()
    groups = models.StudyGroup.objects.filter(pk__in=group_ids).order_by('id').select_for_update()
    votes_by_group = {}
    votes = models.CalendarVote.objects.filter(
        user=user, option__entry__group_id__in=models.Membership.objects.filter(
            user=user, ended_at__isnull=True,
        ).values('group_id'),
    ).select_related('option__entry').order_by('option__starts_at', 'pk')
    for vote in votes:
        votes_by_group.setdefault(vote.option.entry.group_id, []).append(vote)
    for group in groups:
        periods = membership_periods(group.pk, user)
        if not periods:
            continue
        active = any(period.ended_at is None for period in periods)
        active_names = set(models.Membership.objects.filter(
            group=group, ended_at__isnull=True,
        ).values_list('user_id', flat=True)) if active else set()
        document.text(f"\n{t['group']}: {group.name}")
        if active and votes_by_group.get(group.pk):
            document.text(f"\n{t['poll_answers']}")
            for vote in votes_by_group[group.pk]:
                document.text(f"{vote.option.entry.title} · {vote.option.starts_at.isoformat()}: {t[vote.answer]}")
                if vote.comment:
                    document.text(f"{t['comment']}: {vote.comment}")
        treatments = list(models.GroupTreatment.objects.filter(
            treatment_visibility(periods), group=group,
        ).select_related('version').order_by('selected_at', 'id'))
        preparations = {item.treatment_id: item for item in models.PersonalPreparation.objects.filter(
            user=user, treatment__in=treatments,
        )}
        allowed_media = {}
        for treatment in treatments:
            step = treatment.version.step_id
            title = treatment.version.content.get('translations', {}).get(language, {}).get('title', '')
            document.text(f"\n{t['step']} {step}: {title}")
            document.text(f"{t['selected']}: {treatment.selected_at.isoformat()}")
            if active and treatment.completed_at:
                document.text(f"{t['completed']}: {treatment.completed_at.isoformat()}")
            preparation = preparations.get(treatment.pk)
            if preparation:
                document.text(f"{t['prepared']}: {t['yes'] if preparation.prepared else t['no']}")
                document.text(f"{t['preparation']}: {preparation.notes}")
            allowed_media[(step, None, False)] = t['questions']
            for item in media_identities(treatment):
                if item['id'] is not None:
                    media = treatment.version.content['media'][item['index']]
                    allowed_media[(step, item['id'], False)] = media.get('title') or t['media']
        step_ids = {treatment.version.step_id for treatment in treatments}
        group_media = models.GroupStepMedia.objects.filter(
            visible_periods(periods), group=group, step_id__in=step_ids,
        ).order_by('created_at', 'id')
        if include_images:
            group_media = group_media.annotate(image_visible=Exists(models.GroupMediaImage.objects.filter(
                visible_periods(periods), media_id=OuterRef('pk'),
            ))).select_related('image')
        for item in group_media.iterator(chunk_size=1):
            allowed_media[(item.step_id, str(group_media_identity(item)), True)] = item.title
            document.text(f"\n{t['media']} · {t['step']} {item.step_id}: {item.title}")
            document.text(item.url)
            if include_images and item.image_visible:
                _image(document, item)

        conversations = accessible_conversations(group, periods, active).order_by('id')
        if include_images:
            conversations = conversations.annotate(image_visible=Exists(models.GroupConversationImage.objects.filter(
                visible_periods(periods), conversation_id=OuterRef('pk'),
            ))).select_related('image')
        for conversation in conversations.iterator(chunk_size=1):
            title = conversation.visible_name or f"{t['step']} {conversation.step_id}"
            document.text(f"\n{t['conversation']}: {title}")
            if include_images and conversation.image_visible:
                _image(document, conversation)
            messages = _with_visible_text(models.ConversationMessage.objects.filter(
                visible_messages(periods), conversation=conversation, deleted_at__isnull=True,
            ), models.ConversationMessageEdit, periods)
            if include_images:
                messages = messages.select_related('image')
            _message_lines(document, messages, group_names=active_names)

        media_filter = Q(pk__in=[])
        for step, media_id, group_media_flag in allowed_media:
            media_filter |= Q(step_id=step, media_id=media_id, group_media=group_media_flag)
        messages = _with_visible_text(models.MediaMessage.objects.filter(
            visible_messages(periods), media_filter, group=group, deleted_at__isnull=True,
        ), models.MediaMessageEdit, periods)
        if include_images:
            messages = messages.select_related('image')
        if messages.exists():
            document.text(f"\n{t['questions']}")
            _message_lines(document, messages, group_names=active_names, media_labels=allowed_media)

    conversations = conversations_for(user).order_by('id').select_for_update()
    for conversation in conversations:
        other = conversation.participant_b if conversation.participant_a_id == user.pk else conversation.participant_a
        document.text(f"\n{t['private']}: {other.first_name or t['member']}")
        messages = _with_visible_text(models.PrivateMessage.objects.filter(
            conversation=conversation, deleted_at__isnull=True,
        ), models.PrivateMessageEdit)
        if include_images:
            messages = messages.select_related('image')
        _message_lines(document, messages)
    return document


def as_text(document):
    return ('\n'.join(value for kind, value in document.items if kind == 'text') + '\n').encode('utf-8')


def as_pdf(document):
    with PDF_LOCK:
        fonts = (('ExportKalam', 'Kalam-Regular.ttf'), ('ExportEmoji', 'NotoEmoji.ttf'))
        for name, filename in fonts:
            if name not in pdfmetrics.getRegisteredFontNames():
                pdfmetrics.registerFont(UnicodeTTFont(name, str(FONT_DIR / filename)))
        faces = [(name, pdfmetrics.getFont(name).face.charWidths) for name, _ in fonts]
        output = io.BytesIO()
        pdf = canvas.Canvas(output, pagesize=(595, 842), pageCompression=1)
        pdf.setTitle(document.copy['title'])
        x, y = 44, 800

        def line():
            nonlocal x, y
            x = 44
            y -= 16
            if y < 44:
                pdf.showPage()
                y = 800

        for kind, value in document.items:
            if kind == 'image':
                if x != 44:
                    line()
                image = ImageReader(io.BytesIO(value))
                width, height = image.getSize()
                scale = min(300 / width, 220 / height, 1)
                width, height = width * scale, height * scale
                if y - height < 44:
                    pdf.showPage()
                    y = 800
                pdf.drawImage(image, x, y - height, width, height, preserveAspectRatio=True)
                y -= height + 8
                continue
            for char in value:
                if char == '\n':
                    line()
                    continue
                if char == '\t':
                    char = ' '
                category = unicodedata.category(char)
                if (char != '\ufe0f' and category in ('Mn', 'Mc', 'Me', 'Cf')) or (
                    category.startswith('L') and ord(char) >= 128 and 'LATIN' not in unicodedata.name(char, '')
                ) or 0x1F1E6 <= ord(char) <= 0x1F1FF or 0x1F3FB <= ord(char) <= 0x1F3FF:
                    raise UnsupportedExportText
                font = next((name for name, widths in faces if ord(char) in widths), None)
                if font is None:
                    raise UnsupportedExportText
                width = pdfmetrics.stringWidth(char, font, 10)
                if x + width > 550:
                    line()
                pdf.setFont(font, 10)
                pdf.drawString(x, y, char)
                x += width
            line()
        pdf.save()
        if output.tell() > MAX_EXPORT_BYTES:
            raise ExportTooLarge
        return output.getvalue()


class PersonalExportView(APIView):
    permission_classes = [AcceptedTerms]

    @transaction.atomic
    def get(self, request):
        format_name = serializers.ChoiceField(choices=('txt', 'pdf')).run_validation(request.query_params.get('type'))
        language = serializers.ChoiceField(choices=('en', 'nl')).run_validation(request.query_params.get('language'))
        user = get_object_or_404(get_user_model().objects.select_for_update(), pk=request.user.pk, is_active=True)
        try:
            document = collect_export(user, language, format_name == 'pdf')
            if format_name == 'pdf':
                document.text(f"\n{document.copy['font_notice']}")
                data = as_pdf(document)
            else:
                data = as_text(document)
        except ExportTooLarge:
            return no_store(Response({'code': 'export_too_large'}, status=413))
        except UnsupportedExportText:
            return no_store(Response({'code': 'unsupported_pdf_text'}, status=422))
        response = HttpResponse(data, content_type='application/pdf' if format_name == 'pdf' else 'text/plain; charset=utf-8')
        response['Cache-Control'] = 'private, no-store'
        response['Content-Disposition'] = f'attachment; filename="walk-as-jesus-export.{format_name}"'
        response['X-Content-Type-Options'] = 'nosniff'
        return response
