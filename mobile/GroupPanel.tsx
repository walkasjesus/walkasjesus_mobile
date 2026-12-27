import { useEffect, useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import type { ReactNode } from 'react';
import { Image, Pressable, Share, StyleSheet, View } from 'react-native';
import type { Language, Step } from './catalog';
import {
  GroupRequestError, groupFilterQuery, groupRequest, invitationToken, parseGroupDetail, parseGroups,
  parseArchivedGroups, parseInvitations, parseRequests, parseStepProposals, parseTreatments, searchNewGroupSteps,
} from './groups';
import type { ArchivedGroup, Group, GroupDetail, GroupDrawing, GroupFilters, GroupNavigation, Invitation, JoinRequest, StepProposal, Treatment } from './groups';
import { Text, TextInput } from './ReadableText';
import { theme } from './theme';
import Avatar, { useAvatars } from './Avatar';
import { CheckIndicator, CornerBadge } from './StatusIndicators';
import FeedbackDialog from './FeedbackDialog';
import GroupConversations from './GroupConversations';
import { interactionStyles } from './interactionStyles';
import { useNotificationSettings } from './notifications';
import GroupMap from './GroupMap';
import GroupPlacePicker from './GroupPlacePicker';

type Props = {
  language: Language;
  token: string | null;
  userId: number | null;
  steps: Step[];
  incomingInvitation: string | null;
  onInvitationHandled: () => void;
  onOpenSnapshot: (step: Record<Language, Step>, context: { token: string; groupId: number; treatmentId: number }) => void;
  onGroupDrawingChange: (drawing: GroupDrawing | null) => void;
  active: boolean;
  conversationsActive: boolean;
  navigation: GroupNavigation | null;
  onRequireLogin: () => void;
  onNavigationChanged: () => void;
  onRevealMessageThread: (y: number, alignment?: 'bottom') => void;
  onMeasureMessageScreen: (callback: (top: number, bottom: number) => void) => void;
  stepNotices: import('./groups').GroupStepNotices | null;
  onReadStepNotices: (groupId: number, stepId?: number, through?: number) => Promise<void>;
  requestJump: number;
  welcomeGroup: { noticeId: number; groupId: number } | null;
};

const copy = {
  en: {
    groups: 'Groups', show: 'Show groups', hide: 'Hide groups', loading: 'Loading groups…',
    retry: 'Try again', error: 'Could not load or update groups. Please try again.',
    stepNoticeOne: '1 group step notification', stepNoticeMany: '{count} group step notifications',
    unauthorized: 'Your session has expired. Sign out and sign in again.',
    forbidden: 'You no longer have permission for this action.',
    rejected: 'The request could not be completed. Check the group settings and try again.',
    invalidInvite: 'Enter a valid invitation link or code.',
    scheduleError: 'Select a frequency, day and time of day together, or leave them all empty.',
    sizeError: 'Enter a whole number between 1 and 100000, or leave the size empty.',
    spokenLanguage: 'Spoken language', maxParticipants: 'Maximum group size (optional)',
    currentMembers: 'Current members', capacity: 'Maximum group size', maxMembersFilter: 'At most this many current members',
    maxCapacityFilter: 'Maximum group size up to', applyFilters: 'Apply filters', clearFilters: 'Clear filters',
    mapShow: 'Search on map', mapHide: 'Hide map',
    mapPrivacy: 'The map uses OpenStreetMap and Leaflet (jsDelivr CDN); these services receive your IP address. Pins show confirmed city locations, never meeting addresses. Groups without a map location remain in the list.',
    shareError: 'The share dialog could not be opened. You can select and copy the link below.',
    lastLeader: 'The group must keep at least one leader. Assign another leader first.',
    mine: 'My groups', discover: 'Discover existing groups', empty: 'You are not a member of any group yet.',
    archive: 'Former groups', archiveHelp: 'Read-only history from your membership periods.',
    create: 'Start a new group', save: 'Save group', cancel: 'Cancel', back: 'Back to groups',
    name: 'Group name', city: 'City', groupLanguage: 'Group language', description: 'Characteristics',
    descriptionExample: 'E.g. in-depth, intimate, challenging', audience: 'Target audience',
    audienceExample: 'E.g. ages 21–99', goal: 'Purpose',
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
    requestPending: 'Your request is pending',
    requested: 'Your request was submitted. A leader must approve it.',
    inviteLabel: 'Invitation link or code', redeem: 'Request to join with invitation',
    groupSettings: 'Group settings', members: 'Members', leader: 'Leader', member: 'Member',
    you: 'You', makeLeader: 'Make leader', removeLeader: 'Remove leader role',
    removeMember: 'Remove member', leave: 'Leave group', confirm: 'Confirm', cancelAction: 'Cancel action',
    legacySession: 'Sign out and in again to identify your account for leaving this group.',
    requests: 'Join requests', noRequests: 'No pending requests.', approve: 'Approve', reject: 'Reject',
    approveWithoutHistory: 'Approve without earlier history', approveWithHistory: 'Approve with earlier history',
    historyChoice: 'Choose whether this new member can see earlier group history.',
    returningHistory: 'Returning member: the time between memberships remains hidden.',
    invitations: 'Invitations', noInvitations: 'No active invitations.', createInvite: 'Create invitation',
    share: 'Share invitation', revoke: 'Revoke invitation', inviteHelp: 'Invitations require a leader’s approval.',
    treatments: 'Steps', noTreatments: 'No steps in this section.', active: 'Active', completed: 'Completed',
    newStepTab: 'New step', activeStepsTab: 'Active steps', completedStepsTab: 'Completed steps',
    selectStep: 'Select a step', search: 'Search step titles', noSteps: 'No matching steps.',
    choose: 'Select', complete: 'Complete step', openStep: 'Open saved step {number}: {title}',
    signInToJoin: 'Sign in to request to join',
    personal: 'Together', manage: 'Leaders', pending: 'Join requests need your attention',
    settingsTab: 'Settings', stepsHelp: 'Open a step to prepare and view its content.',
    membersHelp: 'See the people in this group.', requestsHelp: 'Review requests to join this group.',
    leaderStepsHelp: 'Select or complete steps for this group.', settingsHelp: 'Manage this group’s details.',
    proposeStep: 'Propose a step', propose: 'Propose', proposals: 'Proposed steps',
    noProposals: 'No steps have been proposed yet.', proposedBy: 'Proposed by',
    withdrawProposal: 'Withdraw my proposal', selectProposals: 'Start selected steps',
    proposalSent: 'Your step proposal has been added.', proposalWithdrawn: 'Your step proposal has been withdrawn.',
    proposalsSelected: 'The selected steps are now active.', proposalChanged: 'Some proposals have changed. The list has been refreshed.',
    stepNumber: 'Step {number}',
    requestsFor: 'Review requests for', conversations: 'Messages',
    aboutGroup: 'About this group', filtersShow: 'Show filters', filtersHide: 'Hide filters',
    waitingForApproval: 'Would like to join your group',
  },
  nl: {
    groups: 'Groepen', show: 'Toon groepen', hide: 'Verberg groepen', loading: 'Groepen laden…',
    retry: 'Opnieuw proberen', error: 'Groepen konden niet worden geladen of gewijzigd. Probeer opnieuw.',
    stepNoticeOne: '1 groepsstapmelding', stepNoticeMany: '{count} groepsstapmeldingen',
    unauthorized: 'Je sessie is verlopen. Log uit en opnieuw in.',
    forbidden: 'Je hebt geen toegang meer tot deze actie.',
    rejected: 'De aanvraag is niet gelukt. Controleer de groepsinstellingen en probeer opnieuw.',
    invalidInvite: 'Vul een geldige uitnodigingslink of code in.',
    scheduleError: 'Kies samen een frequentie, dag en dagdeel, of laat ze alle drie leeg.',
    sizeError: 'Vul een heel getal tussen 1 en 100000 in, of laat het aantal leeg.',
    spokenLanguage: 'Gesproken taal', maxParticipants: 'Maximale groepsgrootte (optioneel)',
    currentMembers: 'Huidige leden', capacity: 'Maximale groepsgrootte', maxMembersFilter: 'Hoogstens dit aantal huidige leden',
    maxCapacityFilter: 'Maximale groepsgrootte tot en met', applyFilters: 'Filters toepassen', clearFilters: 'Filters wissen',
    mapShow: 'Zoek op kaart', mapHide: 'Verberg kaart',
    mapPrivacy: 'De kaart gebruikt OpenStreetMap en Leaflet (jsDelivr-CDN); deze diensten ontvangen je IP-adres. Pins tonen bevestigde plaatslocaties, nooit ontmoetingsadressen. Groepen zonder kaartlocatie blijven in de lijst.',
    shareError: 'Het deelvenster kon niet worden geopend. Je kunt de link hieronder selecteren en kopiëren.',
    lastLeader: 'De groep moet minstens één leider houden. Wijs eerst een andere leider aan.',
    mine: 'Mijn groepen', discover: 'Bestaande groepen ontdekken', empty: 'Je bent nog geen lid van een groep.',
    archive: 'Voormalige groepen', archiveHelp: 'Alleen-lezen geschiedenis uit je lidmaatschapsperioden.',
    create: 'Nieuwe groep beginnen', save: 'Groep opslaan', cancel: 'Annuleren', back: 'Terug naar groepsoverzicht',
    name: 'Groepsnaam', city: 'Plaats', groupLanguage: 'Groepstaal', description: 'Kenmerken',
    descriptionExample: 'Bijv. Diepgaand, intiem, confronterend', audience: 'Doelgroep',
    audienceExample: 'Bijv. 21-99 jaar', goal: 'Doel',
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
    requestPending: 'Je aanvraag is in behandeling',
    requested: 'Je aanvraag is verstuurd. Een leider moet deze goedkeuren.',
    inviteLabel: 'Uitnodigingslink of code', redeem: 'Aanmelden met uitnodiging',
    groupSettings: 'Groepsinstellingen', members: 'Leden', leader: 'Leider', member: 'Lid',
    you: 'Jij', makeLeader: 'Leider maken', removeLeader: 'Leidersrol verwijderen',
    removeMember: 'Lid verwijderen', leave: 'Groep verlaten', confirm: 'Bevestigen', cancelAction: 'Actie annuleren',
    legacySession: 'Log uit en opnieuw in om je account te herkennen voor het verlaten van deze groep.',
    requests: 'Aanvragen', noRequests: 'Geen openstaande aanvragen.', approve: 'Goedkeuren', reject: 'Afwijzen',
    approveWithoutHistory: 'Goedkeuren zonder eerdere geschiedenis', approveWithHistory: 'Goedkeuren met eerdere geschiedenis',
    historyChoice: 'Kies of dit nieuwe lid eerdere groepsgeschiedenis mag zien.',
    returningHistory: 'Terugkerend lid: de tijd tussen lidmaatschappen blijft verborgen.',
    invitations: 'Uitnodigingen', noInvitations: 'Geen actieve uitnodigingen.', createInvite: 'Uitnodiging maken',
    share: 'Uitnodiging delen', revoke: 'Uitnodiging intrekken', inviteHelp: 'Een leider moet een uitnodiging goedkeuren.',
    treatments: 'Stappen', noTreatments: 'Geen stappen in dit onderdeel.', active: 'Actief', completed: 'Afgerond',
    newStepTab: 'Nieuwe Stap', activeStepsTab: 'Actieve Stappen', completedStepsTab: 'Afgeronde stappen',
    selectStep: 'Stap kiezen', search: 'Zoek op staptitel', noSteps: 'Geen stappen gevonden.',
    choose: 'Kiezen', complete: 'Stap afronden', openStep: 'Open vastgelegde stap {number}: {title}',
    signInToJoin: 'Log in om deelname aan te vragen',
    personal: 'Samen', manage: 'Leiders', pending: 'Er wachten aanvragen op je',
    settingsTab: 'Instellingen', stepsHelp: 'Open een stap om je voor te bereiden en de inhoud te bekijken.',
    membersHelp: 'Bekijk de mensen in deze groep.', requestsHelp: 'Beoordeel aanvragen om deel te nemen.',
    leaderStepsHelp: 'Kies stappen voor deze groep of rond ze af.', settingsHelp: 'Beheer de gegevens van deze groep.',
    proposeStep: 'Stap voordragen', propose: 'Voordragen', proposals: 'Voorgedragen stappen',
    noProposals: 'Er zijn nog geen stappen voorgedragen.', proposedBy: 'Voorgedragen door',
    withdrawProposal: 'Mijn voordracht intrekken', selectProposals: 'Geselecteerde stappen starten',
    proposalSent: 'Je stap is voorgedragen.', proposalWithdrawn: 'Je voordracht is ingetrokken.',
    proposalsSelected: 'De geselecteerde stappen zijn nu actief.', proposalChanged: 'Sommige voordrachten zijn gewijzigd. De lijst is vernieuwd.',
    stepNumber: 'Stap {number}',
    requestsFor: 'Bekijk aanvragen voor', conversations: 'Berichten',
    aboutGroup: 'Over deze groep', filtersShow: 'Toon filters', filtersHide: 'Verberg filters',
    waitingForApproval: 'Wil graag deelnemen aan je groep',
  },
} as const;

type Draft = Omit<Group, 'id' | 'created_at' | 'active_member_count' | 'participant_count'> & { map_place?: string | null };
type ConfirmAction = { label: string; run: () => Promise<void> };
type GroupTab = 'steps' | 'members' | 'requests' | 'invitations' | 'settings' | 'conversations';
const periods = ['morning', 'afternoon', 'evening'] as const;
const emptyFilters: GroupFilters = { meeting_frequency: null, meeting_day: null, meeting_period: '' };
const emptyFilterInputs = { city: '', audience: '', max_participants: '', max_members: '' };
const validSize = (value: string) => value === '' || (/^[1-9]\d*$/.test(value) && Number(value) <= 100000);

function Choice<T extends string | number>({ label, value, options, onChange, disabled, illustration, searchLabel }: {
  label: string; value: T; options: { value: T; label: string }[];
  onChange: (value: T) => void; disabled: boolean;
  illustration?: (value: T) => ReactNode; searchLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const selected = options.find((option) => option.value === value);
  return (
    <View>
      <Text style={styles.label}>{label}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${selected?.label ?? value}`}
        accessibilityState={{ expanded: open, disabled }} disabled={disabled}
        onPress={() => { setOpen(!open); setQuery(''); }} style={[styles.input, illustration && styles.proposalChoice]}>
        {illustration?.(value)}
        <Text style={[styles.buttonText, illustration && styles.stepText]}>{selected?.label ?? value} ▾</Text>
      </Pressable>
      {open && searchLabel ? <TextInput accessibilityLabel={searchLabel} placeholder={searchLabel}
        value={query} onChangeText={setQuery} style={styles.input} /> : null}
      {open ? options.filter((option) => option.label.toLocaleLowerCase().includes(query.toLocaleLowerCase())).map((option) => (
        <Pressable key={String(option.value)} accessibilityRole="radio"
          accessibilityState={{ checked: option.value === value, disabled }} disabled={disabled}
          onPress={() => { onChange(option.value); setOpen(false); }} style={interactionStyles.bar}>
          <CheckIndicator checked={option.value === value} round />
          {illustration?.(option.value)}
          <Text style={interactionStyles.barLabel}>{option.label}</Text>
        </Pressable>
      )) : null}
    </View>
  );
}

function emptyDraft(language: Language): Draft {
  return { name: '', city: '', language, description: '', audience: '', goal: '',
    max_participants: null, map_latitude: null, map_longitude: null, map_label: '',
    favorite_step: null, meeting_time: '', meeting_frequency: null, meeting_day: null, meeting_period: '',
    discoverable: false, open_for_members: true };
}

export default function GroupPanel({ language, token, userId, steps, incomingInvitation, onInvitationHandled, onOpenSnapshot, onGroupDrawingChange,
  active, conversationsActive, navigation, onRequireLogin, onNavigationChanged, onRevealMessageThread, onMeasureMessageScreen,
  stepNotices, onReadStepNotices, requestJump, welcomeGroup }: Props) {
  const t = copy[language];
  const { values: notificationPreferences } = useNotificationSettings();
  const [expanded, setExpanded] = useState(true);
  const initialized = useRef(false);
  const restored = useRef(false);
  const [groups, setGroups] = useState<ReturnType<typeof parseGroups> | null>(null);
  const [archivedGroups, setArchivedGroups] = useState<ArchivedGroup[]>([]);
  const [archive, setArchive] = useState<ArchivedGroup | null>(null);
  const [detail, setDetail] = useState<GroupDetail | null>(null);
  const [requests, setRequests] = useState<JoinRequest[]>([]);
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [treatments, setTreatments] = useState<Treatment[]>([]);
  const [proposals, setProposals] = useState<StepProposal[]>([]);
  const [selectedProposals, setSelectedProposals] = useState<number[]>([]);
  const [editing, setEditing] = useState<'create' | 'edit' | null>(null);
  const [draft, setDraft] = useState<Draft>(() => emptyDraft(language));
  const [invitation, setInvitation] = useState('');
  const [query, setQuery] = useState('');
  const [focusedInput, setFocusedInput] = useState<string | null>(null);
  const [failedDrawings, setFailedDrawings] = useState<string[]>([]);
  const [filters, setFilters] = useState<GroupFilters>(emptyFilters);
  const [filterInputs, setFilterInputs] = useState(emptyFilterInputs);
  const [capacityInput, setCapacityInput] = useState('');
  const [showMap, setShowMap] = useState(false);
  const [mapSelection, setMapSelection] = useState<number | null>(null);
  const [otherMeeting, setOtherMeeting] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [confirm, setConfirm] = useState<ConfirmAction | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<'' | 'error' | 'unauthorized' | 'forbidden' | 'rejected' | 'invalidInvite' | 'scheduleError' | 'sizeError' | 'shareError' | 'lastLeader' | 'proposalChanged'>('');
  const [notice, setNotice] = useState(false);
  const [proposalNotice, setProposalNotice] = useState<'' | 'proposalSent' | 'proposalWithdrawn' | 'proposalsSelected'>('');
  const [groupSection, setGroupSection] = useState<'personal' | 'manage'>('personal');
  const [personalTab, setPersonalTab] = useState<GroupTab>('steps');
  const [stepTab, setStepTab] = useState<'new' | 'active' | 'completed'>('active');
  const [leaderTab, setLeaderTab] = useState<GroupTab>('requests');
  const [showProfile, setShowProfile] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const previousJump = useRef(requestJump);
  const openedWelcome = useRef<number | null>(null);
  const tabContent = useRef<ComponentRef<typeof View>>(null);
  const selectedMapCard = useRef<ComponentRef<typeof View>>(null);
  const groupDrawing = detail?.group.favorite_step
    ? steps.find((step) => step.id === detail.group.favorite_step)?.drawing?.url ?? null
    : null;
  const drawingGroupId = detail?.group.id;
  const searchableSteps = searchNewGroupSteps(steps, treatments, query);

  useEffect(() => {
    if (mapSelection === null) return;
    const frame = requestAnimationFrame(() => {
      selectedMapCard.current?.measureInWindow((_x, y, _width, height) => {
        if (height > 0) onRevealMessageThread(y);
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [mapSelection, onRevealMessageThread]);

  useEffect(() => {
    onGroupDrawingChange(drawingGroupId ? { groupId: drawingGroupId, url: groupDrawing } : null);
    return () => onGroupDrawingChange(null);
  }, [drawingGroupId, groupDrawing, onGroupDrawingChange]);

  useEffect(() => {
    if (requestJump === previousJump.current) return;
    previousJump.current = requestJump;
    restored.current = true;
    setDetail(null);
    setArchive(null);
    setEditing(null);
    setConfirm(null);
    setSelecting(false);
  }, [requestJump]);

  useEffect(() => {
    if (!active || initialized.current) return;
    initialized.current = true;
    void perform(loadGroups);
  }, [active]);

  useEffect(() => {
    if (!active || !token || !navigation || !groups || busy || restored.current || welcomeGroup) return;
    restored.current = true;
    const groupId = navigation.last_group_id;
    if (groupId) void perform(() => loadDetail(groupId));
  }, [active, token, navigation, groups, busy, welcomeGroup]);

  useEffect(() => {
    if (!active || !token || !welcomeGroup || busy || openedWelcome.current === welcomeGroup.noticeId) return;
    openedWelcome.current = welcomeGroup.noticeId;
    restored.current = true;
    void perform(() => openDetail(welcomeGroup.groupId));
  }, [active, token, welcomeGroup, busy]);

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
    const [nextTreatments, nextRequests, nextInvitations, nextProposals] = await Promise.all([
      groupRequest(token, `groups/${id}/treatments/`).then(parseTreatments),
      next.leader ? groupRequest(token, `groups/${id}/requests/`).then(parseRequests) : Promise.resolve([]),
      next.leader ? groupRequest(token, `groups/${id}/invitations/`).then(parseInvitations) : Promise.resolve([]),
      groupRequest(token, `groups/${id}/step-proposals/`).then(parseStepProposals),
    ]);
    setDetail(next);
    setTreatments(nextTreatments);
    setRequests(nextRequests);
    setInvitations(nextInvitations);
    setProposals(nextProposals);
    setSelectedProposals((selected) => selected.filter((stepId) => nextProposals.some((item) => item.step_id === stepId)));
  }

  async function openDetail(id: number, management = false) {
    restored.current = true;
    setShowProfile(false);
    await loadDetail(id);
    await groupRequest(token, 'groups/navigation/', 'PUT', { group_id: id });
    setGroupSection(management ? 'manage' : 'personal');
    setPersonalTab('steps');
    setStepTab('active');
    setLeaderTab('requests');
    setSelectedProposals([]);
    onNavigationChanged();
  }

  async function perform(action: () => Promise<void>, proposalConflict = false) {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice(false);
    setProposalNotice('');
    try {
      await action();
    } catch (cause) {
      console.warn('Group operation failed:', cause instanceof GroupRequestError ? cause.message : 'network or invalid response');
      setError(cause instanceof GroupRequestError
        ? cause.status === 401 ? 'unauthorized' : cause.status === 403 || cause.status === 404 ? 'forbidden'
          : cause.status === 400 ? 'rejected' : cause.status === 409 && proposalConflict ? 'proposalChanged' : 'error'
        : 'error');
    } finally {
      setBusy(false);
    }
  }

  function button(label: string, action: () => void, primary = false, disabled = false) {
    return (
      <Pressable onPress={action} disabled={busy || disabled} accessibilityRole="button"
        accessibilityState={{ disabled: busy || disabled }}
        style={({ pressed }) => [interactionStyles.bar, primary && styles.primaryButton, (busy || disabled) && interactionStyles.disabled, pressed && styles.pressed]}>
        <Text style={[interactionStyles.barLabel, primary && styles.primaryText]}>{label}</Text>
      </Pressable>
    );
  }

  function input(label: string, value: string, change: (value: string) => void, placeholder?: string, numeric = false) {
    return (
      <View>
        <Text style={styles.label}>{label}</Text>
        <TextInput accessibilityLabel={label} value={value} onChangeText={change} inputMode={numeric ? 'numeric' : 'text'}
          placeholder={focusedInput === label ? undefined : placeholder}
          onFocus={() => setFocusedInput(label)} onBlur={() => setFocusedInput(null)}
          placeholderTextColor={theme.muted} style={styles.input} />
      </View>
    );
  }

  function toggle(label: string, value: boolean, change: (value: boolean) => void) {
    return (
      <Pressable onPress={() => change(!value)} accessibilityRole="switch"
        accessibilityLabel={label} accessibilityState={{ checked: value, disabled: busy }} disabled={busy} style={interactionStyles.bar}>
        <CheckIndicator checked={value} /><Text style={interactionStyles.barLabel}>{label}</Text>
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
  const management = !!detail?.leader && groupSection === 'manage';
  const currentTab = management ? leaderTab : personalTab;
  const contactGroupId = active && currentTab === 'members' ? detail?.group.id : undefined;
  const memberAvatars = useAvatars(token ?? '', contactGroupId ? detail?.members.map((member) => member.id) ?? [] : []);

  useEffect(() => {
    if (!token || !contactGroupId) return;
    let current = true;
    groupRequest(token, `groups/${contactGroupId}/`).then(parseGroupDetail).then((value) => {
      if (current) setDetail((previous) => previous?.group.id === contactGroupId ? value : previous);
    }).catch((cause) => {
      if (!current) return;
      console.warn('Group member contacts could not be refreshed:', cause);
      if (cause instanceof GroupRequestError && (cause.status === 403 || cause.status === 404)) {
        setDetail(null); setError('forbidden');
      } else setError('error');
    });
    return () => { current = false; };
  }, [token, contactGroupId]);
  const requestCount = detail && navigation
    ? navigation.pending_groups.find((group) => group.id === detail.group.id)?.count ?? 0
    : requests.length;
  const invitationCount = detail && navigation
    ? navigation.invitation_groups.find((group) => group.id === detail.group.id)?.count ?? 0
    : invitations.length;
  const requestBadge = notificationPreferences?.membership_requests ? requestCount : 0;
  const invitationBadge = notificationPreferences?.invitations ? invitationCount : 0;
  const stepNoticeCount = detail ? stepNotices?.groups.find((item) => item.id === detail.group.id)?.unread ?? 0 : 0;
  const stepNoticeThrough = detail ? stepNotices?.groups.find((item) => item.id === detail.group.id)?.through : undefined;

  useEffect(() => {
    if (!conversationsActive || !expanded || !detail || currentTab !== 'steps' || editing || busy ||
        error || notice || proposalNotice || confirm || !token || !stepNoticeThrough) return;
    let current = true;
    const groupId = detail.group.id;
    Promise.all([
      groupRequest(token, `groups/${groupId}/treatments/`).then(parseTreatments),
      groupRequest(token, `groups/${groupId}/step-proposals/`).then(parseStepProposals),
    ]).then(([nextTreatments, nextProposals]) => {
      if (!current) return;
      setTreatments(nextTreatments);
      setProposals(nextProposals);
      setSelectedProposals((selected) => selected.filter((stepId) => nextProposals.some((item) => item.step_id === stepId)));
      void onReadStepNotices(groupId, undefined, stepNoticeThrough);
    }).catch((cause) => {
      console.warn('Group steps could not be refreshed:', cause);
      if (current) setError('error');
    });
    return () => { current = false; };
  }, [conversationsActive, expanded, detail?.group.id, currentTab, editing, busy, error, notice, proposalNotice,
    confirm, token, stepNoticeThrough, onReadStepNotices]);

  async function refreshProposals(groupId: number) {
    const next = parseStepProposals(await groupRequest(token, `groups/${groupId}/step-proposals/`));
    setProposals(next);
    setSelectedProposals((selected) => selected.filter((stepId) => next.some((item) => item.step_id === stepId)));
  }

  async function refreshRequests(groupId: number) {
    setRequests(parseRequests(await groupRequest(token, `groups/${groupId}/requests/`)));
    onNavigationChanged();
  }
  function revealTabContent() {
    requestAnimationFrame(() => requestAnimationFrame(() => {
      tabContent.current?.measureInWindow((_x, y, _width, height) => {
        if (height > 0) onRevealMessageThread(y);
      });
    }));
  }
  const frequencyOptions = [{ value: 0, label: t.none }, ...t.weeks.map((label, index) => ({ value: index + 1, label }))];
  const dayOptions = [{ value: -1, label: t.none }, ...t.days.map((label, value) => ({ value, label }))];
  const periodOptions: { value: Group['meeting_period']; label: string }[] =
    [{ value: '', label: t.none }, ...periods.map((value, index) => ({ value, label: t.periods[index] }))];

  function changeFilters(next: GroupFilters) {
    setMapSelection(null);
    setFilters(next);
    void perform(() => loadGroups(next));
  }

  function groupInformation(group: Group) {
    return (
      <>
        {group.description ? <View style={styles.infoBox}>
          <Text style={styles.playfulHeading}>{t.description}</Text><Text style={styles.description}>{group.description}</Text>
        </View> : null}
        {group.goal ? <View style={styles.infoBox}>
          <Text style={styles.playfulHeading}>{t.goal}</Text><Text style={styles.description}>{group.goal}</Text>
        </View> : null}
        <View style={styles.infoBox}>
        {group.audience ? <Text style={styles.description}>{t.audience}: {group.audience}</Text> : null}
        {group.active_member_count !== null ? <Text style={styles.description}>{t.currentMembers}: {group.active_member_count}</Text> : null}
        {group.max_participants !== null ? <Text style={styles.description}>{t.capacity}: {group.max_participants}</Text> : null}
        {group.meeting_time ? <Text style={styles.description}>🗓 {t.meeting}: {group.meeting_time}</Text> : null}
        {group.meeting_frequency !== null && group.meeting_day !== null && group.meeting_period ? (
          <Text style={styles.description}>🗓 {t.meeting}: {t.weeks[group.meeting_frequency - 1]} · {t.days[group.meeting_day]} · {t.periods[periods.indexOf(group.meeting_period)]}</Text>
        ) : null}
        <Text style={styles.description}>{t.spokenLanguage}: {languageName(group.language)}</Text>
        </View>
      </>
    );
  }

  function stepIllustration(step: Step | undefined) {
    const drawing = step?.drawing;
    return drawing && !failedDrawings.includes(drawing.url)
      ? <Image source={{ uri: drawing.url }} style={styles.stepIcon} accessible={false}
        onError={() => {
          console.warn('Group step illustration could not be displayed');
          setFailedDrawings((current) => [...current, drawing.url]);
        }} />
      : <Text accessible={false} style={styles.stepFallback}>👣</Text>;
  }

  function languageName(code: string) {
    return Object.entries(t.languages).find(([value]) => value === code)?.[1] ?? code;
  }

  function discoveryCard(item: Group, count = 0) {
    return <View key={item.id} style={styles.discoveryCard}>
      {groupBackground(item)}
      <Text style={[styles.discoveryTitle, styles.infoBox]}>{item.name}</Text>
      <CornerBadge count={count} label={count === 1 ? t.stepNoticeOne : t.stepNoticeMany.replace('{count}', String(count))} />
      <Text style={styles.chip}>📍 {item.city || '—'}</Text>
      {groupInformation(item)}
      {mine.has(item.id) ? button(t.openGroup, () => void perform(() => openDetail(item.id)), true) : <>
      <Text style={styles.description}>{t.open}: {item.open_for_members ? t.yes : t.no}</Text>
      {item.open_for_members && !token ? button(t.signInToJoin, onRequireLogin, true) : null}
      {token && groups?.requested_group_ids.includes(item.id) ? (
        <Pressable accessibilityRole="button" accessibilityState={{ disabled: true }} disabled
          style={[interactionStyles.bar, styles.requestPending]}>
          <Text style={interactionStyles.barLabel}>{t.requestPending}</Text>
        </Pressable>
      ) : item.open_for_members && token ? button(t.request, () => void perform(async () => {
        await groupRequest(token, `groups/${item.id}/requests/`, 'POST');
        await loadGroups();
        setNotice(true);
      }), true) : null}
      </>}
    </View>;
  }

  function groupBackground(group: Group) {
    const drawing = steps.find((step) => step.id === group.favorite_step)?.drawing;
    return drawing && !failedDrawings.includes(drawing.url)
      ? <Image source={{ uri: drawing.url }} resizeMode="cover" accessible={false} style={styles.cardBackground}
        onError={() => {
          console.warn('Group illustration could not be displayed');
          setFailedDrawings((current) => current.includes(drawing.url) ? current : [...current, drawing.url]);
        }} />
      : null;
  }

  return (
    <View style={styles.panel}>
      <Text accessibilityRole="header" style={styles.heading}>👥 {t.groups}</Text>
      {expanded ? (
        <View style={styles.body}>
          {busy ? <Text style={styles.description}>{t.loading}</Text> : null}
          <FeedbackDialog language={language} message={error ? t[error] : notice ? t.requested : proposalNotice ? t[proposalNotice] : confirm ? `${confirm.label}?` : ''}
            onClose={() => { setError(''); setNotice(false); setProposalNotice(''); setConfirm(null); }}
            onConfirm={!error && !notice && !proposalNotice && confirm ? () => {
              const action = confirm.run; setConfirm(null); void perform(action);
            } : undefined} />
          {navigation?.pending_groups.length ? (
            <View style={styles.pendingCard}>
              <Text accessibilityRole="header" style={styles.subheading}>{notificationPreferences?.membership_requests ? '🔔 ' : ''}{t.pending}</Text>
              {navigation.pending_groups.map((item) => (
                <View key={item.id}>
                  {button(`${t.requestsFor} ${item.name}${notificationPreferences?.membership_requests ? ` (${item.count})` : ''}`,
                    () => void perform(() => openDetail(item.id, true)), true)}
                </View>
              ))}
            </View>
          ) : null}
          {editing ? (
            <View style={styles.card}>
              <Text accessibilityRole="header" style={styles.subheading}>{editing === 'create' ? t.create : t.groupSettings}</Text>
              {input(t.name, draft.name, (value) => setDraft({ ...draft, name: value }))}
              {input(t.city, draft.city, (value) => setDraft({ ...draft, city: value,
                map_place: null, map_latitude: null, map_longitude: null, map_label: '' }))}
              {token ? <GroupPlacePicker token={token} city={draft.city} label={draft.map_label} language={language} disabled={busy}
                onSelect={(place) => setDraft({ ...draft, map_place: place?.token ?? null,
                  map_latitude: place?.latitude ?? null, map_longitude: place?.longitude ?? null, map_label: place?.label ?? '' })} /> : null}
              <Choice label={t.groupLanguage} value={draft.language} disabled={busy}
                options={Object.entries(t.languages).map(([value, label]) => ({ value, label }))}
                onChange={(value) => setDraft({ ...draft, language: value })} />
              {input(t.description, draft.description, (value) => setDraft({ ...draft, description: value }), t.descriptionExample)}
              {input(t.audience, draft.audience, (value) => setDraft({ ...draft, audience: value }), t.audienceExample)}
              {input(t.maxParticipants, capacityInput, setCapacityInput, undefined, true)}
              {input(t.goal, draft.goal, (value) => setDraft({ ...draft, goal: value }), t.goalExample)}
              <Choice label={t.favorite} value={draft.favorite_step ?? 0} disabled={busy}
                options={[{ value: 0, label: t.noFavorite }, ...steps.map((step) => ({ value: step.id, label: `${step.id}. ${step.title}` }))]}
                searchLabel={t.search} illustration={(id) => id ? stepIllustration(steps.find((step) => step.id === id)) : null}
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
                if (!validSize(capacityInput.trim())) { setError('sizeError'); return; }
                const payload = { ...draft, max_participants: capacityInput.trim() ? Number(capacityInput) : null };
                void perform(async () => {
                if (editing === 'create') {
                  const created = await groupRequest(token, 'groups/', 'POST', payload);
                  if (!created || typeof created !== 'object' || !('id' in created) || typeof created.id !== 'number') {
                    throw new Error('Invalid created group');
                  }
                  await loadGroups();
                  await openDetail(created.id);
                } else if (detail) {
                  await groupRequest(token, `groups/${detail.group.id}/`, 'PATCH', payload);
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
                <Pressable key={item.id} accessibilityRole="button" disabled={!token}
                  accessibilityLabel={t.openStep.replace('{number}', String(item.step_id)).replace('{title}', item.content[language].title)}
                  onPress={() => token && onOpenSnapshot(item.content, {
                    token, groupId: archive.id, treatmentId: item.id,
                  })} style={[styles.card, styles.stepCard]}>
                  <Text style={[styles.label, styles.stepText]}>{item.step_id}. {item.content[language].title}</Text>
                  <Text accessible={false} style={interactionStyles.barIcon}>›</Text>
                </Pressable>
              ))}
              {token && conversationsActive ? <GroupConversations token={token} groupId={archive.id} language={language}
                leader={false} treatments={treatments} active={conversationsActive && !error && !notice && !proposalNotice && !confirm}
                onRevealThread={onRevealMessageThread}
                onMeasureScreen={onMeasureMessageScreen} /> : null}
            </View>
          ) : detail ? (
            <View style={styles.body}>
              {button(t.back, () => { restored.current = true; setDetail(null); setConfirm(null); setSelecting(false); void perform(loadGroups); })}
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
                  <Text style={styles.description}>{detail.group.city}</Text>
                  {detailFavorite?.drawing && failedDrawings.includes(detailFavorite.drawing.url)
                    ? <Text style={styles.description}>{t.noDrawing}</Text> : null}
                </View>
              </View>
              <Pressable accessibilityRole="button" accessibilityState={{ expanded: showProfile }} aria-expanded={showProfile}
                onPress={() => setShowProfile(!showProfile)} style={interactionStyles.bar}>
                <Text accessible={false} style={interactionStyles.barIcon}>ℹ</Text>
                <Text style={interactionStyles.barLabel}>{t.aboutGroup}</Text>
                <Text accessible={false} style={interactionStyles.barIcon}>{showProfile ? '−' : '+'}</Text>
              </Pressable>
              {showProfile ? (
                <View style={styles.profileCard}>
                  {groupBackground(detail.group)}
                  {groupInformation(detail.group)}
                  <Text style={styles.description}>{t.discoverable}: {detail.group.discoverable ? t.yes : t.no} · {t.open}: {detail.group.open_for_members ? t.yes : t.no}</Text>
                </View>
              ) : null}
              {detail.leader ? (
                <View style={styles.tabs} accessibilityRole="tablist">
                  {(['personal', 'manage'] as const).map((value) => (
                    <Pressable key={value} accessibilityRole="tab"
                      accessibilityState={{ selected: groupSection === value }}
                      aria-selected={groupSection === value}
                      onPress={() => {
                        setGroupSection(value);
                        setSelecting(false);
                        if (value === 'manage' && leaderTab === 'requests') void perform(() => refreshRequests(detail.group.id));
                      }}
                      style={[interactionStyles.bar, styles.sectionTab, groupSection === value && styles.activeTab]}>
                      <Text accessible={false} style={[interactionStyles.barIcon, styles.detailTabIcon]}>{value === 'personal' ? '👥' : '🧭'}</Text>
                      <Text style={[interactionStyles.barLabel, styles.sectionTabLabel]}>{value === 'personal' ? t.personal : t.manage}</Text>
                      {value === 'manage' && requestBadge + invitationBadge > 0 ? <Text style={[styles.tabCount, styles.cornerCount]}>{requestBadge + invitationBadge}</Text> : null}
                    </Pressable>
                  ))}
                </View>
              ) : null}
              <View style={styles.tabs} accessibilityRole="tablist">
                {(detail.leader && groupSection === 'manage'
                  ? [
                    { id: 'requests', label: t.requests, icon: '🔔' },
                    { id: 'invitations', label: t.invitations, icon: '✉' },
                    { id: 'members', label: t.members, icon: '👥' },
                    { id: 'steps', label: t.treatments, icon: '👣' },
                    { id: 'settings', label: t.settingsTab, icon: '⚙' },
                  ] as const
                  : [
                    { id: 'steps', label: t.treatments, icon: '👣' },
                    { id: 'members', label: t.members, icon: '👥' },
                    { id: 'conversations', label: t.conversations, icon: '💬' },
                  ] as const).map((tab) => {
                  const management = detail.leader && groupSection === 'manage';
                  const selected = (management ? leaderTab : personalTab) === tab.id;
                  return (
                    <Pressable key={tab.id} accessibilityRole="tab" accessibilityState={{ selected }} aria-selected={selected}
                      onPress={() => {
                        if (management) setLeaderTab(tab.id); else setPersonalTab(tab.id);
                        setSelecting(false);
                        if (tab.id === 'steps') void perform(() => refreshProposals(detail.group.id));
                        if (management && tab.id === 'requests') void perform(() => refreshRequests(detail.group.id));
                        revealTabContent();
                      }}
                      style={[interactionStyles.bar, styles.detailTab, selected && styles.activeTab]}>
                      <Text accessible={false} style={[interactionStyles.barIcon, styles.detailTabIcon]}>{tab.icon}</Text>
                      <Text style={[interactionStyles.barLabel, styles.detailTabLabel]}>{tab.label}</Text>
                      {management && ((tab.id === 'requests' && requestBadge > 0) || (tab.id === 'invitations' && invitationBadge > 0)) ? (
                        <Text style={[styles.tabCount, styles.cornerCount]}>{tab.id === 'requests' ? requestBadge : invitationBadge}</Text>
                      ) : null}
                      {tab.id === 'steps' && notificationPreferences?.group_steps && stepNoticeCount > 0 ? (
                        <Text accessibilityLabel={stepNoticeCount === 1 ? t.stepNoticeOne
                          : t.stepNoticeMany.replace('{count}', String(stepNoticeCount))} style={styles.tabCount}>{stepNoticeCount}</Text>
                      ) : null}
                    </Pressable>
                  );
                })}
              </View>
              <View ref={tabContent} style={styles.body}>
              {!management && currentTab === 'conversations' && token && conversationsActive ? (
                <GroupConversations key={detail.group.id} token={token} groupId={detail.group.id} language={language}
                  leader={detail.leader} treatments={treatments} active={conversationsActive && !error && !notice && !proposalNotice && !confirm}
                  onRevealThread={onRevealMessageThread}
                  onMeasureScreen={onMeasureMessageScreen} />
              ) : null}
              {detail.leader && groupSection === 'manage' && leaderTab === 'settings' ? (
                <>
                <Text style={styles.description}>{t.settingsHelp}</Text>
                {button(t.groupSettings, () => {
                const { id, created_at, participant_count, ...values } = detail.group;
                setDraft(values);
                setCapacityInput(values.max_participants === null ? '' : String(values.max_participants));
                setOtherMeeting(!!values.meeting_time);
                setEditing('edit');
                })}
                {button(language === 'nl' ? 'Groep sluiten' : 'Close group', () => setConfirm({
                  label: language === 'nl'
                    ? 'Deze groep sluiten? Nieuwe deelname en wijzigingen stoppen. Toegestane geschiedenis blijft alleen-lezen beschikbaar.'
                    : 'Close this group? New participation and changes stop. Permitted history remains available read-only.',
                  run: async () => {
                    await groupRequest(token, `groups/${detail.group.id}/close/`, 'POST', { confirmed: true });
                    setDetail(null); setArchive(null); setExpanded(true);
                    await loadGroups(); onNavigationChanged();
                  },
                }))}
                </>
              ) : null}
              {detail.leader && groupSection === 'manage' && leaderTab === 'requests' ? (
                <>
                  <Text accessibilityRole="header" style={styles.subheading}>{t.requests}</Text>
                  <Text style={styles.description}>{t.requestsHelp}</Text>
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
                      <View style={styles.actionItem}>{button(item.returning ? t.approve : t.approveWithoutHistory, () => void perform(async () => {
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
                      <Text style={styles.description}>{item.returning ? t.returningHistory : t.historyChoice}</Text>
                      {!item.returning ? button(t.approveWithHistory, () => setConfirm({
                        label: t.approveWithHistory,
                        run: async () => {
                          await groupRequest(token, `groups/${detail.group.id}/requests/${item.id}/`, 'POST',
                            { approved: true, include_history: true });
                          await loadDetail(detail.group.id);
                          onNavigationChanged();
                        },
                      })) : null}
                    </View>
                  ))}
                </>
              ) : null}
              {detail.leader && groupSection === 'manage' && leaderTab === 'invitations' ? (
                <>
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
                        onNavigationChanged();
                      } }))}
                    </View>
                  ))}
                  {detail.group.open_for_members ? button(t.createInvite, () => void perform(async () => {
                    await groupRequest(token, `groups/${detail.group.id}/invitations/`, 'POST');
                    await loadDetail(detail.group.id);
                    onNavigationChanged();
                  })) : null}
                </>
              ) : null}
              {currentTab === 'members' ? <>
              <Text accessibilityRole="header" style={styles.subheading}>{t.members}</Text>
              <Text style={styles.description}>{t.membersHelp}</Text>
              {memberAvatars.error ? <Text accessibilityRole="alert" style={styles.error}>
                {language === 'nl' ? 'Sommige avatars konden niet worden geladen.' : 'Some avatars could not be loaded.'}
              </Text> : null}
              {detail.members.map((member) => (
                <View key={member.id} style={styles.card}>
                  <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
                    <Avatar name={member.name} data={memberAvatars.values[member.id]} size={44} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={styles.label}>{member.name || member.email}{member.id === ownId ? ` (${t.you})` : ''}</Text>
                      <Text selectable style={styles.description}>{member.email}</Text>
                      {member.phone ? <Text selectable style={styles.description}>{member.phone}</Text> : null}
                    </View>
                  </View>
                  <Text style={styles.description}>{member.leader ? t.leader : t.member}</Text>
                  {detail.leader && groupSection === 'manage' && ownId !== null ? button(member.leader ? t.removeLeader : t.makeLeader, () => changeMember(member, 'role')) : null}
                  {(detail.leader && groupSection === 'manage' && ownId !== null) || (!detail.leader && member.id === ownId)
                    ? button(member.id === ownId ? t.leave : t.removeMember, () => changeMember(member, 'remove')) : null}
                </View>
              ))}
              {detail.leader && ownId === null ? <Text style={styles.description}>{t.legacySession}</Text> : null}
              </> : null}
              {currentTab === 'steps' ? <>
              <Text accessibilityRole="header" style={styles.subheading}>{t.treatments}</Text>
              <Text style={styles.description}>{management ? t.leaderStepsHelp : t.stepsHelp}</Text>
              <View accessibilityRole="tablist" style={styles.tabs}>
                {([
                  ['new', t.newStepTab], ['active', t.activeStepsTab], ['completed', t.completedStepsTab],
                ] as const).map(([value, label]) => <Pressable key={value} accessibilityRole="tab"
                  accessibilityState={{ selected: stepTab === value }} aria-selected={stepTab === value}
                  onPress={() => { setStepTab(value); setSelecting(false); setQuery(''); }}
                  style={[interactionStyles.bar, styles.stepTab, stepTab === value && styles.activeTab]}>
                  <Text style={styles.stepTabLabel}>{label}</Text>
                </Pressable>)}
              </View>
              {stepTab === 'new' ? <>
              {button(selecting ? t.cancel : management ? t.selectStep : t.proposeStep, () => {
                setSelecting(!selecting);
                setQuery('');
              })}
              {selecting ? (
                <View style={styles.card}>
                  {input(t.search, query, setQuery)}
                  {!searchableSteps.length ? <Text style={styles.description}>{t.noSteps}</Text> : null}
                  {searchableSteps.map((step) => (
                    <Pressable key={step.id} accessibilityRole="button"
                      accessibilityLabel={`${management ? t.choose : t.propose}: ${t.stepNumber.replace('{number}', String(step.id))}: ${step.title}`}
                      disabled={busy} style={[interactionStyles.bar, styles.stepCard]} onPress={() => void perform(async () => {
                        await groupRequest(token, `groups/${detail.group.id}/${management ? 'treatments' : 'step-proposals'}/`, 'POST', { step_id: step.id });
                        setSelecting(false);
                        setQuery('');
                        await loadDetail(detail.group.id);
                        if (!management) setProposalNotice('proposalSent');
                      })}>
                      {stepIllustration(step)}
                      <Text style={[styles.label, styles.stepText]}>{t.stepNumber.replace('{number}', String(step.id))}: {step.title}</Text>
                      <Text accessible={false} style={interactionStyles.barIcon}>›</Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}
              <Text accessibilityRole="header" style={styles.subheading}>{t.proposals}</Text>
              {!proposals.length ? <Text style={styles.description}>{t.noProposals}</Text> : null}
              {proposals.map((proposal) => {
                const step = steps.find((item) => item.id === proposal.step_id);
                const title = `${t.stepNumber.replace('{number}', String(proposal.step_id))}${step ? `: ${step.title}` : ''}`;
                const checked = selectedProposals.includes(proposal.step_id);
                return (
                  <View key={proposal.step_id} style={styles.card}>
                      <Pressable accessibilityRole="checkbox" accessibilityState={{ checked, disabled: busy }}
                        aria-checked={checked} disabled={busy}
                        onPress={() => setSelectedProposals((selected) => checked
                          ? selected.filter((id) => id !== proposal.step_id) : [...selected, proposal.step_id])}
                        style={styles.proposalChoice}>
                        {stepIllustration(step)}
                        <Text style={[styles.label, styles.stepText]}>{title}</Text>
                        <CheckIndicator checked={checked} />
                      </Pressable>
                    <Text style={styles.description}>{t.proposedBy}: {proposal.proposers.map((person) =>
                      person.name.trim() || `${t.member} ${person.id}`).join(', ')}</Text>
                    {proposal.mine ? button(t.withdrawProposal, () => void perform(async () => {
                      await groupRequest(token, `groups/${detail.group.id}/step-proposals/`, 'DELETE', { step_id: proposal.step_id });
                      await refreshProposals(detail.group.id);
                      setProposalNotice('proposalWithdrawn');
                    })) : null}
                  </View>
                );
              })}
              {proposals.length ? button(t.selectProposals, () => void perform(async () => {
                try {
                  await groupRequest(token, `groups/${detail.group.id}/step-proposals/select/`, 'POST', { step_ids: selectedProposals });
                } catch (cause) {
                  if (cause instanceof GroupRequestError && cause.status === 409) await refreshProposals(detail.group.id);
                  throw cause;
                }
                setSelectedProposals([]);
                await loadDetail(detail.group.id);
                setProposalNotice('proposalsSelected');
              }, true), true, !selectedProposals.length) : null}
              </> : <>
              {!treatments.some((item) => Boolean(item.completed_at) === (stepTab === 'completed'))
                ? <Text style={styles.description}>{t.noTreatments}</Text> : null}
              {treatments.filter((item) => Boolean(item.completed_at) === (stepTab === 'completed')).map((item) => {
                return token ? (
                <View key={item.id} style={styles.stepRow}>
                  <Pressable accessibilityRole="button"
                    accessibilityLabel={t.openStep.replace('{number}', String(item.step_id)).replace('{title}', item.content[language].title)}
                    onPress={() => onOpenSnapshot(item.content, { token, groupId: detail.group.id, treatmentId: item.id })}
                    style={[interactionStyles.bar, styles.stepCard]}>
                    {stepIllustration(item.content[language])}
                    <View style={styles.stepText}>
                      <Text numberOfLines={2} style={styles.label}>{t.stepNumber.replace('{number}', String(item.step_id))}: {item.content[language].title}</Text>
                    </View>
                    <Text accessible={false} style={interactionStyles.barIcon}>›</Text>
                  </Pressable>
                    {management && !item.completed_at ? button(t.complete, () => setConfirm({ label: t.complete, run: async () => {
                      await groupRequest(token, `groups/${detail.group.id}/treatments/${item.id}/complete/`, 'POST');
                      await loadDetail(detail.group.id);
                    } })) : null}
                </View>
                ) : null;
              })}
              </>}
              </> : null}
              </View>
            </View>
          ) : (
            <View style={styles.body}>
              {token ? button(t.create, () => { setDraft(emptyDraft(language)); setCapacityInput(''); setOtherMeeting(false); setEditing('create'); }) : null}
              {token ? <Text accessibilityRole="header" style={styles.subheading}>{t.mine}</Text> : null}
              {token && groups && !groups.mine.length ? <Text style={styles.description}>{t.empty}</Text> : null}
              {groups?.mine.map((item) => {
                const count = notificationPreferences?.group_steps
                 ? stepNotices?.groups.find((group) => group.id === item.id)?.unread ?? 0 : 0;
                return discoveryCard(item, count);
              })}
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
              {button(showMap ? t.mapHide : t.mapShow, () => { setShowMap(!showMap); setMapSelection(null); })}
              {showMap ? <>
                <GroupMap filters={filters} language={language} onSelect={setMapSelection} />
                <View ref={selectedMapCard} collapsable={false}>
                  {groups?.discoverable.filter((item) => item.id === mapSelection).map((item) => discoveryCard(item))}
                </View>
              </> : null}
              <Pressable accessibilityRole="button" accessibilityState={{ expanded: showFilters }}
                onPress={() => setShowFilters(!showFilters)} style={interactionStyles.bar}>
                <Text accessible={false} style={interactionStyles.barIcon}>⚙</Text>
                <Text style={interactionStyles.barLabel}>{showFilters ? t.filtersHide : t.filtersShow}</Text>
              </Pressable>
              {showFilters ? (
              <>
              <Text style={styles.label}>{t.filters}</Text>
              <Choice label={t.spokenLanguage} value={filters.language ?? ''} disabled={busy}
                options={[{ value: '', label: t.all }, ...[...new Set([
                  ...Object.keys(t.languages), ...(groups?.discoverable.map((item) => item.language) ?? []),
                  ...(filters.language ? [filters.language] : []),
                ])].map((value) => ({ value, label: languageName(value) }))]}
                onChange={(value) => changeFilters({ ...filters, language: value })} />
              {input(t.city, filterInputs.city, (value) => setFilterInputs({ ...filterInputs, city: value }))}
              {input(t.audience, filterInputs.audience, (value) => setFilterInputs({ ...filterInputs, audience: value }))}
              {input(t.maxMembersFilter, filterInputs.max_members, (value) => setFilterInputs({ ...filterInputs, max_members: value }), undefined, true)}
              {input(t.maxCapacityFilter, filterInputs.max_participants, (value) => setFilterInputs({ ...filterInputs, max_participants: value }), undefined, true)}
              <Choice label={t.frequency} value={filters.meeting_frequency ?? 0}
                options={[{ value: 0, label: t.all }, ...frequencyOptions.slice(1)]} disabled={busy}
                onChange={(value) => changeFilters({ ...filters, meeting_frequency: value || null })} />
              <Choice label={t.day} value={filters.meeting_day ?? -1}
                options={[{ value: -1, label: t.all }, ...dayOptions.slice(1)]} disabled={busy}
                onChange={(value) => changeFilters({ ...filters, meeting_day: value === -1 ? null : value })} />
              <Choice label={t.period} value={filters.meeting_period}
                options={[{ value: '', label: t.all }, ...periodOptions.slice(1)]} disabled={busy}
                onChange={(value) => changeFilters({ ...filters, meeting_period: value })} />
              {button(t.applyFilters, () => {
                if (!validSize(filterInputs.max_members.trim()) || !validSize(filterInputs.max_participants.trim())) {
                  setError('sizeError'); return;
                }
                changeFilters({ ...filters, city: filterInputs.city, audience: filterInputs.audience,
                  max_members: filterInputs.max_members.trim() ? Number(filterInputs.max_members) : null,
                  max_participants: filterInputs.max_participants.trim() ? Number(filterInputs.max_participants) : null });
              }, true)}
              {button(t.clearFilters, () => { setFilterInputs(emptyFilterInputs); changeFilters(emptyFilters); })}
              </>
              ) : null}
              {groups?.discoverable.filter((item) => !mine.has(item.id) && (!showMap || item.id !== mapSelection)).map((item) => discoveryCard(item))}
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
  cardBackground: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, opacity: 0.32, borderRadius: 16 },
  infoBox: { backgroundColor: 'rgba(255,255,255,0.88)', borderRadius: 10, padding: 10, gap: 4 },
  playfulHeading: { color: theme.heading, fontSize: 19, fontFamily: 'Kalam', fontWeight: '700' },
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
  tabs: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  sectionTab: { flex: 1, width: 'auto', minWidth: 130, paddingHorizontal: 8, gap: 4 },
  sectionTabLabel: { minWidth: 0 },
  detailTab: { flexGrow: 1, flexBasis: '45%', width: 'auto', paddingHorizontal: 8, gap: 4 },
  detailTabIcon: { width: 32, flexShrink: 0, lineHeight: 28 },
  detailTabLabel: { minWidth: 0, fontSize: 11, letterSpacing: 0.5 },
  activeTab: { backgroundColor: theme.softGold, borderColor: theme.goldDark },
  requestPending: { backgroundColor: '#f6c783', borderColor: '#9b5b13' },
  cornerCount: { position: 'absolute', top: -7, right: -7, paddingHorizontal: 4 },
  tabCount: { minWidth: 18, textAlign: 'center', overflow: 'hidden', borderRadius: 11,
    color: theme.surface, backgroundColor: theme.error, fontSize: 12, fontWeight: '700' },
  profileCard: { padding: 14, gap: 8, backgroundColor: theme.surface, borderRadius: 12, borderWidth: 1, borderColor: theme.line },
  heading: { fontSize: 20, fontWeight: '700', color: theme.heading },
  subheading: { fontSize: 16, fontWeight: '700', color: theme.heading, marginTop: 4 },
  label: { color: theme.heading, fontWeight: '600' },
  description: { color: theme.muted, lineHeight: 21 },
  error: { color: theme.error, lineHeight: 21 },
  input: { borderWidth: 1, borderColor: '#a99b7c', borderRadius: 7, padding: 10, color: theme.ink, backgroundColor: theme.surface },
  logo: { width: 96, height: 128, marginTop: 6 },
  stepCard: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  stepRow: { gap: 6 },
  stepIcon: { width: 36, height: 36, borderRadius: 18 },
  stepFallback: { width: 36, textAlign: 'center', fontSize: 23 },
  stepTab: { flexGrow: 1, flexBasis: '28%', width: 'auto', paddingHorizontal: 6 },
  stepTabLabel: { color: theme.goldDark, fontSize: 12, textAlign: 'center' },
  stepText: { flex: 1, minWidth: 0 },
  proposalChoice: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
  primaryButton: { backgroundColor: theme.softGold, borderColor: theme.goldDark },
  pressed: { opacity: 0.75 },
  buttonText: { color: theme.goldDark, letterSpacing: 1 },
  primaryText: { color: theme.heading },
});
