import { useEffect, useRef, useState } from 'react';
import { Image, Pressable, Share, StyleSheet, View } from 'react-native';
import type { Language, Step } from './catalog';
import { searchSteps } from './catalog';
import {
  GroupRequestError, groupFilterQuery, groupRequest, invitationToken, parseGroupDetail, parseGroups,
  parseArchivedGroups, parseInvitations, parseRequests, parseTreatments,
} from './groups';
import type { ArchivedGroup, Group, GroupDetail, GroupFilters, GroupNavigation, Invitation, JoinRequest, Treatment } from './groups';
import { Text, TextInput } from './ReadableText';
import { theme } from './theme';
import PreparationPanel from './PreparationPanel';
import FeedbackDialog from './FeedbackDialog';

type Props = {
  language: Language;
  token: string | null;
  userId: number | null;
  steps: Step[];
  incomingInvitation: string | null;
  onInvitationHandled: () => void;
  onOpenSnapshot: (step: Record<Language, Step>, context: { token: string; groupId: number; treatmentId: number }) => void;
  onGroupDrawingChange: (url: string | null) => void;
  active: boolean;
  navigation: GroupNavigation | null;
  onRequireLogin: () => void;
  onNavigationChanged: () => void;
  requestJump: number;
};

const copy = {
  en: {
    groups: 'Groups', show: 'Show groups', hide: 'Hide groups', loading: 'Loading groups…',
    retry: 'Try again', error: 'Could not load or update groups. Please try again.',
    unauthorized: 'Your session has expired. Sign out and sign in again.',
    forbidden: 'You no longer have permission for this action.',
    rejected: 'The request could not be completed. Check the group settings and try again.',
    invalidInvite: 'Enter a valid invitation link or code.',
    scheduleError: 'Select a frequency, day and time of day together, or leave them all empty.',
    shareError: 'The share dialog could not be opened. You can select and copy the link below.',
    lastLeader: 'The group must keep at least one leader. Assign another leader first.',
    mine: 'My groups', discover: 'Discover groups', empty: 'No groups yet.',
    archive: 'Former groups', archiveHelp: 'Read-only history from your membership periods.',
    create: 'Create a group', save: 'Save group', cancel: 'Cancel', back: 'Back to groups',
    name: 'Group name', city: 'City', groupLanguage: 'Group language', description: 'Characteristics',
    descriptionExample: 'E.g. in-depth, intimate, challenging', audience: 'Target audience',
    audienceExample: 'E.g. ages 21–99', participants: 'Number of participants',
    participantsExample: 'E.g. 7–10 participants', goal: 'Purpose',
    goalExample: 'E.g. Growing more into the image of the Lord Jesus',
    favorite: 'Group’s favorite step', noFavorite: 'No favorite step', frequency: 'Frequency',
    day: 'Day', period: 'Time of day', other: 'Other', structured: 'Choose a regular time',
    otherExample: 'E.g. Every other Wednesday evening from 8–10 pm', none: 'Not specified',
    all: 'All', filters: 'Filter discoverable groups', noDrawing: 'No illustration available.',
    visibilityHelp: 'Discoverable group details are visible to everyone, including people without an account.',
    weeks: ['Every week', 'Every two weeks', 'Every 3 weeks', 'Every 4 weeks', 'Every 5 weeks', 'Every 6 weeks'],
    days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
    periods: ['Morning', 'Afternoon', 'Evening'], languages: { en: 'English', nl: 'Dutch' },
    meeting: 'Usual meeting time', discoverable: 'Discoverable', open: 'Accepting new members',
    yes: 'Yes', no: 'No', openGroup: 'Open group', request: 'Request to join',
    requested: 'Your request was submitted. A leader must approve it.',
    inviteLabel: 'Invitation link or code', redeem: 'Request to join with invitation',
    groupSettings: 'Group settings', members: 'Members', leader: 'Leader', member: 'Member',
    you: 'You', makeLeader: 'Make leader', removeLeader: 'Remove leader role',
    removeMember: 'Remove member', leave: 'Leave group', confirm: 'Confirm', cancelAction: 'Cancel action',
    legacySession: 'Sign out and in again to identify your account for leaving this group.',
    requests: 'Join requests', noRequests: 'No pending requests.', approve: 'Approve', reject: 'Reject',
    invitations: 'Invitations', noInvitations: 'No active invitations.', createInvite: 'Create invitation',
    share: 'Share invitation', revoke: 'Revoke invitation', inviteHelp: 'Invitations require a leader’s approval.',
    treatments: 'Group steps', noTreatments: 'No group steps yet.', active: 'Active', completed: 'Completed',
    selectStep: 'Select a step', search: 'Search step titles', noSteps: 'No matching steps.',
    choose: 'Select', complete: 'Complete step', viewStep: 'View saved step',
    prepare: 'Private preparation', hidePreparation: 'Close preparation',
    signInToJoin: 'Sign in to request to join',
    personal: 'Together', manage: 'Leader tools', pending: 'Join requests need your attention',
    requestsFor: 'Review requests for',
    aboutGroup: 'About this group', filtersShow: 'Show filters', filtersHide: 'Hide filters',
    waitingForApproval: 'Would like to join your group',
  },
  nl: {
    groups: 'Groepen', show: 'Toon groepen', hide: 'Verberg groepen', loading: 'Groepen laden…',
    retry: 'Opnieuw proberen', error: 'Groepen konden niet worden geladen of gewijzigd. Probeer opnieuw.',
    unauthorized: 'Je sessie is verlopen. Log uit en opnieuw in.',
    forbidden: 'Je hebt geen toegang meer tot deze actie.',
    rejected: 'De aanvraag is niet gelukt. Controleer de groepsinstellingen en probeer opnieuw.',
    invalidInvite: 'Vul een geldige uitnodigingslink of code in.',
    scheduleError: 'Kies samen een frequentie, dag en dagdeel, of laat ze alle drie leeg.',
    shareError: 'Het deelvenster kon niet worden geopend. Je kunt de link hieronder selecteren en kopiëren.',
    lastLeader: 'De groep moet minstens één leider houden. Wijs eerst een andere leider aan.',
    mine: 'Mijn groepen', discover: 'Groepen ontdekken', empty: 'Nog geen groepen.',
    archive: 'Voormalige groepen', archiveHelp: 'Alleen-lezen geschiedenis uit je lidmaatschapsperioden.',
    create: 'Groep aanmaken', save: 'Groep opslaan', cancel: 'Annuleren', back: 'Terug naar groepen',
    name: 'Groepsnaam', city: 'Plaats', groupLanguage: 'Groepstaal', description: 'Kenmerken',
    descriptionExample: 'Bijv. Diepgaand, intiem, confronterend', audience: 'Doelgroep',
    audienceExample: 'Bijv. 21-99 jaar', participants: 'Aantal deelnemers',
    participantsExample: 'Bijv. 7-10 deelnemers', goal: 'Doel',
    goalExample: 'Bijv. Meer groeien naar het beeld van de Here Jezus',
    favorite: 'Favoriete stap van de groep', noFavorite: 'Geen favoriete stap', frequency: 'Frequentie',
    day: 'Dag', period: 'Dagdeel', other: 'Anders', structured: 'Kies een vast moment',
    otherExample: 'Bijv. Elke twee weken op woensdagavond van 20-22 uur', none: 'Niet ingevuld',
    all: 'Alle', filters: 'Vindbare groepen filteren', noDrawing: 'Geen illustratie beschikbaar.',
    visibilityHelp: 'Gegevens van een vindbare groep zijn voor iedereen zichtbaar, ook zonder account.',
    weeks: ['Elke week', 'Elke twee weken', 'Elke 3 weken', 'Elke 4 weken', 'Elke 5 weken', 'Elke 6 weken'],
    days: ['Maandag', 'Dinsdag', 'Woensdag', 'Donderdag', 'Vrijdag', 'Zaterdag', 'Zondag'],
    periods: ['Ochtend', 'Middag', 'Avond'], languages: { en: 'Engels', nl: 'Nederlands' },
    meeting: 'Gebruikelijk ontmoetingsmoment', discoverable: 'Vindbaar', open: 'Accepteert nieuwe leden',
    yes: 'Ja', no: 'Nee', openGroup: 'Open groep', request: 'Aanvragen om deel te nemen',
    requested: 'Je aanvraag is verstuurd. Een leider moet deze goedkeuren.',
    inviteLabel: 'Uitnodigingslink of code', redeem: 'Aanmelden met uitnodiging',
    groupSettings: 'Groepsinstellingen', members: 'Leden', leader: 'Leider', member: 'Lid',
    you: 'Jij', makeLeader: 'Leider maken', removeLeader: 'Leidersrol verwijderen',
    removeMember: 'Lid verwijderen', leave: 'Groep verlaten', confirm: 'Bevestigen', cancelAction: 'Actie annuleren',
    legacySession: 'Log uit en opnieuw in om je account te herkennen voor het verlaten van deze groep.',
    requests: 'Aanvragen', noRequests: 'Geen openstaande aanvragen.', approve: 'Goedkeuren', reject: 'Afwijzen',
    invitations: 'Uitnodigingen', noInvitations: 'Geen actieve uitnodigingen.', createInvite: 'Uitnodiging maken',
    share: 'Uitnodiging delen', revoke: 'Uitnodiging intrekken', inviteHelp: 'Een leider moet een uitnodiging goedkeuren.',
    treatments: 'Groepsstappen', noTreatments: 'Nog geen groepsstappen.', active: 'Actief', completed: 'Afgerond',
    selectStep: 'Stap kiezen', search: 'Zoek op staptitel', noSteps: 'Geen stappen gevonden.',
    choose: 'Kiezen', complete: 'Stap afronden', viewStep: 'Bekijk vastgelegde stap',
    prepare: 'Privévoorbereiding', hidePreparation: 'Voorbereiding sluiten',
    signInToJoin: 'Log in om deelname aan te vragen',
    personal: 'Samen', manage: 'Leidersgedeelte', pending: 'Er wachten aanvragen op je',
    requestsFor: 'Bekijk aanvragen voor',
    aboutGroup: 'Over deze groep', filtersShow: 'Toon filters', filtersHide: 'Verberg filters',
    waitingForApproval: 'Wil graag deelnemen aan je groep',
  },
} as const;

type Draft = Omit<Group, 'id' | 'created_at'>;
type ConfirmAction = { label: string; run: () => Promise<void> };
const periods = ['morning', 'afternoon', 'evening'] as const;
const emptyFilters: GroupFilters = { meeting_frequency: null, meeting_day: null, meeting_period: '' };

function Choice<T extends string | number>({ label, value, options, onChange, disabled }: {
  label: string; value: T; options: { value: T; label: string }[];
  onChange: (value: T) => void; disabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  const selected = options.find((option) => option.value === value);
  return (
    <View>
      <Text style={styles.label}>{label}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${selected?.label ?? value}`}
        accessibilityState={{ expanded: open, disabled }} disabled={disabled}
        onPress={() => setOpen(!open)} style={styles.input}>
        <Text style={styles.buttonText}>{selected?.label ?? value} ▾</Text>
      </Pressable>
      {open ? options.map((option) => (
        <Pressable key={String(option.value)} accessibilityRole="radio"
          accessibilityState={{ checked: option.value === value, disabled }} disabled={disabled}
          onPress={() => { onChange(option.value); setOpen(false); }} style={styles.button}>
          <Text style={styles.buttonText}>{option.label}</Text>
        </Pressable>
      )) : null}
    </View>
  );
}

function emptyDraft(language: Language): Draft {
  return { name: '', city: '', language, description: '', audience: '', participant_count: '', goal: '',
    favorite_step: null, meeting_time: '', meeting_frequency: null, meeting_day: null, meeting_period: '',
    discoverable: false, open_for_members: true };
}

export default function GroupPanel({ language, token, userId, steps, incomingInvitation, onInvitationHandled, onOpenSnapshot, onGroupDrawingChange,
  active, navigation, onRequireLogin, onNavigationChanged, requestJump }: Props) {
  const t = copy[language];
  const [expanded, setExpanded] = useState(true);
  const initialized = useRef(false);
  const restored = useRef(false);
  const [groups, setGroups] = useState<{ mine: Group[]; discoverable: Group[] } | null>(null);
  const [archivedGroups, setArchivedGroups] = useState<ArchivedGroup[]>([]);
  const [archive, setArchive] = useState<ArchivedGroup | null>(null);
  const [detail, setDetail] = useState<GroupDetail | null>(null);
  const [requests, setRequests] = useState<JoinRequest[]>([]);
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [treatments, setTreatments] = useState<Treatment[]>([]);
  const [editing, setEditing] = useState<'create' | 'edit' | null>(null);
  const [draft, setDraft] = useState<Draft>(() => emptyDraft(language));
  const [invitation, setInvitation] = useState('');
  const [query, setQuery] = useState('');
  const [focusedInput, setFocusedInput] = useState<string | null>(null);
  const [failedDrawings, setFailedDrawings] = useState<string[]>([]);
  const [filters, setFilters] = useState<GroupFilters>(emptyFilters);
  const [otherMeeting, setOtherMeeting] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [preparationId, setPreparationId] = useState<number | null>(null);
  const [confirm, setConfirm] = useState<ConfirmAction | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<'' | 'error' | 'unauthorized' | 'forbidden' | 'rejected' | 'invalidInvite' | 'scheduleError' | 'shareError' | 'lastLeader'>('');
  const [notice, setNotice] = useState(false);
  const [groupSection, setGroupSection] = useState<'personal' | 'manage'>('personal');
  const [showProfile, setShowProfile] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const previousJump = useRef(requestJump);
  const groupDrawing = detail?.group.favorite_step
    ? steps.find((step) => step.id === detail.group.favorite_step)?.drawing?.url ?? null
    : null;

  useEffect(() => {
    onGroupDrawingChange(groupDrawing);
    return () => onGroupDrawingChange(null);
  }, [groupDrawing, onGroupDrawingChange]);

  useEffect(() => {
    if (requestJump === previousJump.current) return;
    previousJump.current = requestJump;
    restored.current = true;
    setDetail(null);
    setArchive(null);
    setEditing(null);
    setConfirm(null);
    setSelecting(false);
    setPreparationId(null);
  }, [requestJump]);

  useEffect(() => {
    if (!active || initialized.current) return;
    initialized.current = true;
    void perform(loadGroups);
  }, [active]);

  useEffect(() => {
    if (!active || !token || !navigation || !groups || busy || restored.current) return;
    restored.current = true;
    const groupId = navigation.last_group_id;
    if (groupId) void perform(() => loadDetail(groupId));
  }, [active, token, navigation, groups, busy]);

  useEffect(() => {
    if (incomingInvitation) {
      restored.current = true;
      setInvitation(incomingInvitation);
      setExpanded(true);
      setDetail(null);
      setArchive(null);
      setEditing(null);
      setNotice(false);
      void perform(loadGroups);
      onInvitationHandled();
    }
  }, [incomingInvitation, onInvitationHandled]);

  async function loadGroups(nextFilters = filters) {
    const [current, former] = await Promise.all([
      groupRequest(token, `groups/${groupFilterQuery(nextFilters)}`).then(parseGroups),
      token ? groupRequest(token, 'groups/archive/').then(parseArchivedGroups) : Promise.resolve([]),
    ]);
    setGroups(current);
    setArchivedGroups(former);
  }

  async function loadDetail(id: number) {
    const next = parseGroupDetail(await groupRequest(token, `groups/${id}/`));
    const [nextTreatments, nextRequests, nextInvitations] = await Promise.all([
      groupRequest(token, `groups/${id}/treatments/`).then(parseTreatments),
      next.leader ? groupRequest(token, `groups/${id}/requests/`).then(parseRequests) : Promise.resolve([]),
      next.leader ? groupRequest(token, `groups/${id}/invitations/`).then(parseInvitations) : Promise.resolve([]),
    ]);
    setDetail(next);
    setTreatments(nextTreatments);
    setRequests(nextRequests);
    setInvitations(nextInvitations);
  }

  async function openDetail(id: number, management = false) {
    restored.current = true;
    setShowProfile(false);
    await loadDetail(id);
    await groupRequest(token, 'groups/navigation/', 'PUT', { group_id: id });
    setGroupSection(management ? 'manage' : 'personal');
    onNavigationChanged();
  }

  async function perform(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice(false);
    try {
      await action();
    } catch (cause) {
      console.warn('Group operation failed:', cause instanceof GroupRequestError ? cause.message : 'network or invalid response');
      setError(cause instanceof GroupRequestError
        ? cause.status === 401 ? 'unauthorized' : cause.status === 403 || cause.status === 404 ? 'forbidden'
          : cause.status === 400 ? 'rejected' : 'error'
        : 'error');
    } finally {
      setBusy(false);
    }
  }

  function button(label: string, action: () => void, primary = false) {
    return (
      <Pressable onPress={action} disabled={busy} accessibilityRole="button"
        style={({ pressed }) => [styles.button, primary && styles.primaryButton, pressed && styles.pressed]}>
        <Text style={primary ? styles.primaryText : styles.buttonText}>{label}</Text>
      </Pressable>
    );
  }

  function input(label: string, value: string, change: (value: string) => void, placeholder?: string) {
    return (
      <View>
        <Text style={styles.label}>{label}</Text>
        <TextInput accessibilityLabel={label} value={value} onChangeText={change}
          placeholder={focusedInput === label ? undefined : placeholder}
          onFocus={() => setFocusedInput(label)} onBlur={() => setFocusedInput(null)}
          placeholderTextColor={theme.muted} style={styles.input} />
      </View>
    );
  }

  function toggle(label: string, value: boolean, change: (value: boolean) => void) {
    return (
      <Pressable onPress={() => change(!value)} accessibilityRole="switch"
        accessibilityLabel={label} accessibilityState={{ checked: value, disabled: busy }} disabled={busy} style={styles.button}>
        <Text style={styles.buttonText}>{label}: {value ? t.yes : t.no}</Text>
      </Pressable>
    );
  }

  function changeMember(member: { id: number; leader: boolean }, action: 'remove' | 'role') {
    if (!detail) return;
    if (member.leader && detail.members.filter((item) => item.leader).length === 1) {
      setError('lastLeader');
      return;
    }
    const ownId = userId ?? (!detail.leader ? detail.members.find((item) => item.email)?.id : null);
    const label = action === 'remove' ? member.id === ownId ? t.leave : t.removeMember
      : member.leader ? t.removeLeader : t.makeLeader;
    setConfirm({
      label,
      run: async () => {
        await groupRequest(token, `groups/${detail.group.id}/members/${member.id}/`, action === 'remove' ? 'DELETE' : 'PATCH',
          action === 'role' ? { leader: !member.leader } : undefined);
        if (action === 'remove' && member.id === ownId) {
          setDetail(null);
          await loadGroups();
          onNavigationChanged();
        } else {
          await loadDetail(detail.group.id);
        }
      },
    });
  }

  const ownId = userId ?? (detail && !detail.leader ? detail.members.find((item) => item.email)?.id ?? null : null);
  const mine = new Set(groups?.mine.map((item) => item.id) ?? []);
  const detailFavorite = steps.find((step) => step.id === detail?.group.favorite_step);
  const frequencyOptions = [{ value: 0, label: t.none }, ...t.weeks.map((label, index) => ({ value: index + 1, label }))];
  const dayOptions = [{ value: -1, label: t.none }, ...t.days.map((label, value) => ({ value, label }))];
  const periodOptions: { value: Group['meeting_period']; label: string }[] =
    [{ value: '', label: t.none }, ...periods.map((value, index) => ({ value, label: t.periods[index] }))];

  function changeFilters(next: GroupFilters) {
    setFilters(next);
    void perform(() => loadGroups(next));
  }

  function groupInformation(group: Group) {
    const favorite = steps.find((step) => step.id === group.favorite_step);
    const drawing = favorite?.drawing;
    return (
      <>
        {group.favorite_step !== null ? (
          <View>
            <Text style={styles.label}>{t.favorite}: {favorite ? favorite.title : group.favorite_step}</Text>
            {favorite && drawing && !failedDrawings.includes(drawing.url) ? (
              <Image source={{ uri: drawing.url }} resizeMode="contain"
                accessibilityLabel={favorite.title} style={styles.logo}
                onError={() => {
                  console.warn('Group illustration could not be loaded');
                  setFailedDrawings((urls) => urls.includes(drawing.url) ? urls : [...urls, drawing.url]);
                }} />
            ) : <Text style={styles.description}>{t.noDrawing}</Text>}
          </View>
        ) : null}
        {group.description ? <Text style={styles.description}>✨ {t.description}: {group.description}</Text> : null}
        {group.audience ? <Text style={styles.description}>🎯 {t.audience}: {group.audience}</Text> : null}
        {group.participant_count ? <Text style={styles.description}>👥 {t.participants}: {group.participant_count}</Text> : null}
        {group.goal ? <Text style={styles.description}>🌱 {t.goal}: {group.goal}</Text> : null}
        {group.meeting_time ? <Text style={styles.description}>🗓 {t.meeting}: {group.meeting_time}</Text> : null}
        {group.meeting_frequency !== null && group.meeting_day !== null && group.meeting_period ? (
          <Text style={styles.description}>🗓 {t.meeting}: {t.weeks[group.meeting_frequency - 1]} · {t.days[group.meeting_day]} · {t.periods[periods.indexOf(group.meeting_period)]}</Text>
        ) : null}
      </>
    );
  }

  return (
    <View style={styles.panel}>
      <Text accessibilityRole="header" style={styles.heading}>👥 {t.groups}</Text>
      {expanded ? (
        <View style={styles.body}>
          {busy ? <Text style={styles.description}>{t.loading}</Text> : null}
          <FeedbackDialog language={language} message={error ? t[error] : notice ? t.requested : confirm ? `${confirm.label}?` : ''}
            onClose={() => { setError(''); setNotice(false); setConfirm(null); }}
            onConfirm={!error && !notice && confirm ? () => {
              const action = confirm.run; setConfirm(null); void perform(action);
            } : undefined} />
          {navigation?.pending_groups.length ? (
            <View style={styles.pendingCard}>
              <Text accessibilityRole="header" style={styles.subheading}>🔔 {t.pending}</Text>
              {navigation.pending_groups.map((item) => (
                <View key={item.id}>
                  {button(`${t.requestsFor} ${item.name} (${item.count})`, () => void perform(() => openDetail(item.id, true)), true)}
                </View>
              ))}
            </View>
          ) : null}
          {editing ? (
            <View style={styles.card}>
              <Text accessibilityRole="header" style={styles.subheading}>{editing === 'create' ? t.create : t.groupSettings}</Text>
              {input(t.name, draft.name, (value) => setDraft({ ...draft, name: value }))}
              {input(t.city, draft.city, (value) => setDraft({ ...draft, city: value }))}
              <Choice label={t.groupLanguage} value={draft.language} disabled={busy}
                options={Object.entries(t.languages).map(([value, label]) => ({ value, label }))}
                onChange={(value) => setDraft({ ...draft, language: value })} />
              {input(t.description, draft.description, (value) => setDraft({ ...draft, description: value }), t.descriptionExample)}
              {input(t.audience, draft.audience, (value) => setDraft({ ...draft, audience: value }), t.audienceExample)}
              {input(t.participants, draft.participant_count, (value) => setDraft({ ...draft, participant_count: value }), t.participantsExample)}
              {input(t.goal, draft.goal, (value) => setDraft({ ...draft, goal: value }), t.goalExample)}
              <Choice label={t.favorite} value={draft.favorite_step ?? 0} disabled={busy}
                options={[{ value: 0, label: t.noFavorite }, ...steps.map((step) => ({ value: step.id, label: `${step.id}. ${step.title}` }))]}
                onChange={(value) => setDraft({ ...draft, favorite_step: value || null })} />
              <Text style={styles.label}>{t.meeting}</Text>
              {button(otherMeeting ? t.structured : t.other, () => {
                setOtherMeeting(!otherMeeting);
                setDraft({ ...draft, meeting_time: '', meeting_frequency: null, meeting_day: null, meeting_period: '' });
              })}
              {otherMeeting ? input(t.other, draft.meeting_time, (value) => setDraft({ ...draft, meeting_time: value }), t.otherExample) : (
                <>
                  <Choice label={t.frequency} value={draft.meeting_frequency ?? 0} options={frequencyOptions} disabled={busy}
                    onChange={(value) => setDraft({ ...draft, meeting_frequency: value || null })} />
                  <Choice label={t.day} value={draft.meeting_day ?? -1} options={dayOptions} disabled={busy}
                    onChange={(value) => setDraft({ ...draft, meeting_day: value === -1 ? null : value })} />
                  <Choice label={t.period} value={draft.meeting_period} options={periodOptions} disabled={busy}
                    onChange={(value) => setDraft({ ...draft, meeting_period: value })} />
                </>
              )}
              {toggle(t.discoverable, draft.discoverable, (value) => setDraft({ ...draft, discoverable: value }))}
              <Text style={styles.description}>{t.visibilityHelp}</Text>
              {toggle(t.open, draft.open_for_members, (value) => setDraft({ ...draft, open_for_members: value }))}
              {button(t.save, () => {
                const parts = [draft.meeting_frequency !== null, draft.meeting_day !== null, !!draft.meeting_period];
                if (parts.some(Boolean) && !parts.every(Boolean)) { setError('scheduleError'); return; }
                void perform(async () => {
                if (editing === 'create') {
                  const created = await groupRequest(token, 'groups/', 'POST', draft);
                  if (!created || typeof created !== 'object' || !('id' in created) || typeof created.id !== 'number') {
                    throw new Error('Invalid created group');
                  }
                  await loadGroups();
                  await openDetail(created.id);
                } else if (detail) {
                  await groupRequest(token, `groups/${detail.group.id}/`, 'PATCH', draft);
                  await loadGroups();
                  await loadDetail(detail.group.id);
                }
                setEditing(null);
                });
              }, true)}
              {button(t.cancel, () => setEditing(null))}
            </View>
          ) : archive ? (
            <View style={styles.body}>
              {button(t.back, () => { setArchive(null); void perform(loadGroups); })}
              <Text accessibilityRole="header" style={styles.heading}>{archive.name}</Text>
              <Text style={styles.description}>{t.archiveHelp}</Text>
              {!treatments.length ? <Text style={styles.description}>{t.noTreatments}</Text> : null}
              {treatments.map((item) => (
                <View key={item.id} style={styles.card}>
                  <Text style={styles.label}>{item.step_id}. {item.content[language].title}</Text>
                  {token ? button(t.viewStep, () => onOpenSnapshot(item.content, {
                    token, groupId: archive.id, treatmentId: item.id,
                  })) : null}
                </View>
              ))}
            </View>
          ) : detail ? (
            <View style={styles.body}>
              {button(t.back, () => { restored.current = true; setDetail(null); setConfirm(null); setSelecting(false); setPreparationId(null); void perform(loadGroups); })}
              <View style={styles.groupHeader}>
                {detailFavorite?.drawing && !failedDrawings.includes(detailFavorite.drawing.url) ? (
                  <Image source={{ uri: detailFavorite.drawing.url }} resizeMode="cover"
                    accessibilityLabel={detailFavorite.title} style={styles.groupLogo}
                    onError={() => {
                      const url = detailFavorite.drawing?.url;
                      if (url) {
                        console.warn('Group illustration could not be loaded');
                        setFailedDrawings((urls) => urls.includes(url) ? urls : [...urls, url]);
                      }
                    }} />
                ) : null}
                <View style={styles.applicantName}>
                  <Text accessibilityRole="header" style={styles.heading}>{detail.group.name}</Text>
                  <Text style={styles.description}>{detail.group.city} {detail.group.language}</Text>
                  {detailFavorite?.drawing && failedDrawings.includes(detailFavorite.drawing.url)
                    ? <Text style={styles.description}>{t.noDrawing}</Text> : null}
                </View>
              </View>
              <Pressable accessibilityRole="button" accessibilityState={{ expanded: showProfile }}
                onPress={() => setShowProfile(!showProfile)} style={styles.profileToggle}>
                <Text style={styles.buttonText}>ℹ {t.aboutGroup} {showProfile ? '▴' : '▾'}</Text>
              </Pressable>
              {showProfile ? (
                <View style={styles.profileCard}>
                  {groupInformation(detail.group)}
                  <Text style={styles.description}>{t.discoverable}: {detail.group.discoverable ? t.yes : t.no} · {t.open}: {detail.group.open_for_members ? t.yes : t.no}</Text>
                </View>
              ) : null}
              {detail.leader ? (
                <View style={styles.tabs}>
                  {(['personal', 'manage'] as const).map((value) => (
                    <Pressable key={value} accessibilityRole="tab"
                      accessibilityState={{ selected: groupSection === value }}
                      onPress={() => setGroupSection(value)}
                      style={[styles.tab, groupSection === value && styles.activeTab]}>
                      <Text style={styles.buttonText}>{value === 'personal' ? `👥 ${t.personal}` : `⚙ ${t.manage}`}</Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}
              {detail.leader && groupSection === 'manage' ? button(t.groupSettings, () => {
                const { id, created_at, ...values } = detail.group;
                setDraft(values);
                setOtherMeeting(!!values.meeting_time);
                setEditing('edit');
              }) : null}
              {detail.leader && groupSection === 'manage' ? (
                <>
                  <Text accessibilityRole="header" style={styles.subheading}>{t.requests}</Text>
                  {!requests.length ? <Text style={styles.description}>{t.noRequests}</Text> : null}
                  {requests.map((item) => (
                    <View key={item.id} style={styles.applicantCard}>
                      <View style={styles.applicantHeader}>
                        <Text brand style={styles.avatar} accessible={false}>{item.email.charAt(0).toUpperCase()}</Text>
                        <View style={styles.applicantName}>
                          <Text style={styles.label}>{item.email}</Text>
                          <Text style={styles.description}>{t.waitingForApproval}</Text>
                        </View>
                      </View>
                      <View style={styles.applicantActions}>
                      <View style={styles.actionItem}>{button(t.approve, () => void perform(async () => {
                        await groupRequest(token, `groups/${detail.group.id}/requests/${item.id}/`, 'POST', { approved: true });
                        await loadDetail(detail.group.id);
                        onNavigationChanged();
                      }), true)}</View>
                      <View style={styles.actionItem}>{button(t.reject, () => setConfirm({ label: `${t.reject}: ${item.email}`, run: async () => {
                        await groupRequest(token, `groups/${detail.group.id}/requests/${item.id}/`, 'POST', { approved: false });
                        await loadDetail(detail.group.id);
                        onNavigationChanged();
                      } }))}</View>
                      </View>
                    </View>
                  ))}
                  <Text accessibilityRole="header" style={styles.subheading}>{t.invitations}</Text>
                  <Text style={styles.description}>{t.inviteHelp}</Text>
                  {!invitations.length ? <Text style={styles.description}>{t.noInvitations}</Text> : null}
                  {invitations.map((item) => (
                    <View key={item.id} style={styles.card}>
                      <Text selectable style={styles.description}>{`walkasjesus://invite?token=${item.token}`}</Text>
                      {button(t.share, () => void perform(async () => {
                        try {
                          await Share.share({ message: `walkasjesus://invite?token=${item.token}` });
                        } catch {
                          setError('shareError');
                        }
                      }))}
                      {button(t.revoke, () => setConfirm({ label: t.revoke, run: async () => {
                        await groupRequest(token, `groups/${detail.group.id}/invitations/${item.id}/`, 'DELETE');
                        await loadDetail(detail.group.id);
                      } }))}
                    </View>
                  ))}
                  {detail.group.open_for_members ? button(t.createInvite, () => void perform(async () => {
                    await groupRequest(token, `groups/${detail.group.id}/invitations/`, 'POST');
                    await loadDetail(detail.group.id);
                  })) : null}
                </>
              ) : null}
              <Text accessibilityRole="header" style={styles.subheading}>{t.members}</Text>
              {detail.members.map((member) => (
                <View key={member.id} style={styles.card}>
                  <Text style={styles.label}>{member.email ?? `${t.member} ${member.id}`}{member.id === ownId ? ` (${t.you})` : ''}</Text>
                  <Text style={styles.description}>{member.leader ? t.leader : t.member}</Text>
                  {detail.leader && groupSection === 'manage' && ownId !== null ? button(member.leader ? t.removeLeader : t.makeLeader, () => changeMember(member, 'role')) : null}
                  {(detail.leader && groupSection === 'manage' && ownId !== null) || (!detail.leader && member.id === ownId)
                    ? button(member.id === ownId ? t.leave : t.removeMember, () => changeMember(member, 'remove')) : null}
                </View>
              ))}
              {detail.leader && ownId === null ? <Text style={styles.description}>{t.legacySession}</Text> : null}
              <Text accessibilityRole="header" style={styles.subheading}>{t.treatments}</Text>
              {!treatments.length ? <Text style={styles.description}>{t.noTreatments}</Text> : null}
              {treatments.map((item) => (
                <View key={item.id} style={styles.card}>
                  <Text style={styles.label}>{item.step_id}. {item.content[language].title}</Text>
                  <Text style={styles.description}>{item.completed_at ? t.completed : t.active}</Text>
                  {groupSection === 'personal' && token ? button(t.viewStep, () => onOpenSnapshot(item.content, {
                    token, groupId: detail.group.id, treatmentId: item.id,
                  })) : null}
                  {groupSection === 'personal' ? button(preparationId === item.id ? t.hidePreparation : t.prepare,
                    () => setPreparationId(preparationId === item.id ? null : item.id)) : null}
                  {groupSection === 'personal' && preparationId === item.id && token ? (
                    <PreparationPanel key={item.id} language={language} token={token}
                      groupId={detail.group.id} treatmentId={item.id} hasReferences={item.content[language].references.length > 0} />
                  ) : null}
                  {detail.leader && groupSection === 'manage' && !item.completed_at ? button(t.complete, () => setConfirm({ label: t.complete, run: async () => {
                    await groupRequest(token, `groups/${detail.group.id}/treatments/${item.id}/complete/`, 'POST');
                    await loadDetail(detail.group.id);
                  } })) : null}
                </View>
              ))}
              {detail.leader && groupSection === 'manage' ? button(selecting ? t.cancel : t.selectStep, () => setSelecting(!selecting)) : null}
              {detail.leader && groupSection === 'manage' && selecting ? (
                <View style={styles.card}>
                  {input(t.search, query, setQuery)}
                  {!searchSteps(steps, query).length ? <Text style={styles.description}>{t.noSteps}</Text> : null}
                  {searchSteps(steps, query).map((step) => (
                    <View key={step.id}>
                      {button(`${t.choose}: ${step.id}. ${step.title}`, () => void perform(async () => {
                        await groupRequest(token, `groups/${detail.group.id}/treatments/`, 'POST', { step_id: step.id });
                        setSelecting(false);
                        setQuery('');
                        await loadDetail(detail.group.id);
                      }))}
                    </View>
                  ))}
                </View>
              ) : null}
            </View>
          ) : (
            <View style={styles.body}>
              {token ? input(t.inviteLabel, invitation, setInvitation) : null}
              {token ? button(t.redeem, () => {
                const value = invitationToken(invitation);
                if (!value) { setError('invalidInvite'); return; }
                void perform(async () => {
                  await groupRequest(token, 'invitations/redeem/', 'POST', { token: value });
                  setInvitation('');
                  setNotice(true);
                  await loadGroups();
                });
              }) : null}
              {token ? button(t.create, () => { setDraft(emptyDraft(language)); setOtherMeeting(false); setEditing('create'); }) : null}
              {token ? <Text accessibilityRole="header" style={styles.subheading}>{t.mine}</Text> : null}
              {token && groups && !groups.mine.length ? <Text style={styles.description}>{t.empty}</Text> : null}
              {groups?.mine.map((item) => (
                <View key={item.id} style={styles.card}>
                  <Text style={styles.label}>{item.name}</Text>
                  <Text style={styles.description}>{item.city} {item.language}</Text>
                  {groupInformation(item)}
                  {button(t.openGroup, () => void perform(() => openDetail(item.id)), true)}
                </View>
              ))}
              {archivedGroups.length ? <Text accessibilityRole="header" style={styles.subheading}>{t.archive}</Text> : null}
              {archivedGroups.map((item) => (
                <View key={item.id} style={styles.card}>
                  <Text style={styles.label}>{item.name}</Text>
                  {button(t.openGroup, () => void perform(async () => {
                    const saved = parseTreatments(await groupRequest(token, `groups/archive/${item.id}/treatments/`));
                    setTreatments(saved);
                    setArchive(item);
                  }))}
                </View>
              ))}
              <Text accessibilityRole="header" style={styles.subheading}>{t.discover}</Text>
              <Pressable accessibilityRole="button" accessibilityState={{ expanded: showFilters }}
                onPress={() => setShowFilters(!showFilters)} style={styles.profileToggle}>
                <Text style={styles.buttonText}>⚙ {showFilters ? t.filtersHide : t.filtersShow}</Text>
              </Pressable>
              {showFilters ? (
              <>
              <Text style={styles.label}>{t.filters}</Text>
              <Choice label={t.frequency} value={filters.meeting_frequency ?? 0}
                options={[{ value: 0, label: t.all }, ...frequencyOptions.slice(1)]} disabled={busy}
                onChange={(value) => changeFilters({ ...filters, meeting_frequency: value || null })} />
              <Choice label={t.day} value={filters.meeting_day ?? -1}
                options={[{ value: -1, label: t.all }, ...dayOptions.slice(1)]} disabled={busy}
                onChange={(value) => changeFilters({ ...filters, meeting_day: value === -1 ? null : value })} />
              <Choice label={t.period} value={filters.meeting_period}
                options={[{ value: '', label: t.all }, ...periodOptions.slice(1)]} disabled={busy}
                onChange={(value) => changeFilters({ ...filters, meeting_period: value })} />
              </>
              ) : null}
              {groups && !groups.discoverable.filter((item) => !mine.has(item.id)).length ? <Text style={styles.description}>{t.empty}</Text> : null}
              {groups?.discoverable.filter((item) => !mine.has(item.id)).map((item) => (
                <View key={item.id} style={styles.discoveryCard}>
                  <Text style={styles.discoveryTitle}>👥 {item.name}</Text>
                  <Text style={styles.chip}>📍 {item.city || '—'}  ·  {item.language.toUpperCase()}</Text>
                  {groupInformation(item)}
                  <Text style={styles.description}>{t.open}: {item.open_for_members ? t.yes : t.no}</Text>
                  {item.open_for_members && !token ? button(t.signInToJoin, onRequireLogin, true) : null}
                  {item.open_for_members && token ? button(t.request, () => void perform(async () => {
                    await groupRequest(token, `groups/${item.id}/requests/`, 'POST');
                    setNotice(true);
                  }), true) : null}
                </View>
              ))}
            </View>
          )}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { borderTopWidth: 1, borderTopColor: theme.line, paddingTop: 12, gap: 8 },
  body: { gap: 10 },
  card: { borderWidth: 1, borderColor: theme.line, borderRadius: 8, padding: 12, gap: 7 },
  discoveryCard: { borderWidth: 1, borderColor: theme.line, borderRadius: 16, padding: 16, gap: 10,
    backgroundColor: theme.surface, shadowColor: '#493b20', shadowOpacity: 0.1, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 2 },
  discoveryTitle: { color: theme.heading, fontSize: 20, fontWeight: '700' },
  chip: { color: theme.heading, backgroundColor: theme.softGold, alignSelf: 'flex-start', borderRadius: 16,
    paddingHorizontal: 10, paddingVertical: 5, overflow: 'hidden' },
  pendingCard: { backgroundColor: theme.softGold, borderColor: theme.gold, borderWidth: 1, borderRadius: 14, padding: 14, gap: 8 },
  applicantCard: { backgroundColor: theme.surface, borderColor: theme.line, borderWidth: 1, borderRadius: 14, padding: 14, gap: 12 },
  applicantHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: { width: 44, height: 44, lineHeight: 44, borderRadius: 22, overflow: 'hidden', textAlign: 'center',
    backgroundColor: theme.softGold, color: theme.goldDark, fontWeight: '700', fontSize: 20 },
  applicantName: { flex: 1, gap: 3 },
  groupHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  groupLogo: { width: 58, height: 78, borderRadius: 8, backgroundColor: theme.softGold },
  applicantActions: { flexDirection: 'row', gap: 8 },
  actionItem: { flex: 1 },
  tabs: { flexDirection: 'row', gap: 8 },
  tab: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 8, borderWidth: 1, borderColor: theme.line },
  activeTab: { backgroundColor: theme.softGold, borderColor: theme.goldDark },
  profileToggle: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, borderWidth: 1,
    borderColor: theme.line, borderRadius: 8, backgroundColor: theme.surface },
  profileCard: { padding: 14, gap: 8, backgroundColor: theme.surface, borderRadius: 12, borderWidth: 1, borderColor: theme.line },
  heading: { fontSize: 20, fontWeight: '700', color: theme.heading },
  subheading: { fontSize: 16, fontWeight: '700', color: theme.heading, marginTop: 4 },
  label: { color: theme.heading, fontWeight: '600' },
  description: { color: theme.muted, lineHeight: 21 },
  error: { color: theme.error, lineHeight: 21 },
  input: { borderWidth: 1, borderColor: '#a99b7c', borderRadius: 7, padding: 10, color: theme.ink, backgroundColor: theme.surface },
  logo: { width: 96, height: 128, marginTop: 6 },
  button: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 10, borderRadius: 7 },
  primaryButton: { backgroundColor: theme.gold, alignItems: 'center' },
  pressed: { opacity: 0.75 },
  buttonText: { color: theme.goldDark, letterSpacing: 1 },
  primaryText: { color: theme.charcoal, letterSpacing: 1 },
});
