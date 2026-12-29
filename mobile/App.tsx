import { useCallback, useEffect, useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import { ActivityIndicator, AppState, BackHandler, FlatList, Image, Keyboard, Linking, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView, initialWindowMetrics } from 'react-native-safe-area-context';
import { Asset } from 'expo-asset';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import AccountPanel from './AccountPanel';
import { SongSettingsProvider, useAccountSongSettings } from './SongSettings';
import { VideoConsentProvider, VideoConsentSettings } from './VideoConsent';
import KeyboardAwareView from './KeyboardAwareView';
import { revealScrollPosition } from './scrollPosition';
import { readSetting, writeSetting } from './deviceSettings';
import BibleSelector, { bibleChoices, bibleNames } from './BibleSelector';
import type { BiblePreference } from './BibleSelector';
import StepDetail from './StepDetail';
import { ReadableFontContext, Text, TextInput } from './ReadableText';
import { Language, parseLocalizedCatalog, searchSteps, Step } from './catalog';
import fontLicense from './assets/GreatVibes-license.json';
import kalamLicense from './assets/Kalam-license.json';
import dyslexicLicense from './assets/OpenDyslexic-license.json';
import webviewLicenses from './assets/webview-licenses.json';
import offlineLicenses from './assets/offline-licenses.json';
import { theme } from './theme';
import { CheckIndicator } from './StatusIndicators';
import { parseKjvAvailability, parseKjvPassages } from './kjv';
import FeedbackDialog from './FeedbackDialog';
import FittedText from './FittedText';
import { groupRequest, parseGroupDetail, parseGroupNavigation, parseGroupStepStatus, parseTreatments, selectTreatment } from './groups';
import type { GroupDrawing, GroupNavigation, GroupStepStatus, Treatment } from './groups';
import { NotificationProvider, useAccountNotifications } from './notifications';
import { useStepNotices } from './useStepNotices';
import Avatar from './Avatar';
import type { AccountAppearance } from './Avatar';
import CalendarPanel from './CalendarPanel';
import { useCalendar } from './useCalendar';
import { apiBase, apiRequest, configureOfflineStorage, GroupRequestError, offlineClient } from './offline';
import { offlineStorage } from './offlineStorage';
import { useOffline } from './useOffline';
import OfflineNotice from './OfflineNotice';
import { PrivateReplyNavigation } from './PrivateReplyNavigation';
import type { PrivateReplyRequest } from './PrivateReplyNavigation';
import { sectionIcons } from './mediaIcons';
import type { SectionIcon } from './mediaIcons';

configureOfflineStorage(offlineStorage);

const toolbarImages = { ...sectionIcons, home: require('./assets/waj-logo.png') } satisfies Record<SectionIcon | 'home', number>;
const phoneLanguage: Language = Intl.DateTimeFormat().resolvedOptions().locale.toLowerCase().startsWith('nl') ? 'nl' : 'en';
const translations = {
  en: {
    title: 'Walk as Jesus',
    tagline: 'LEARN IT  ·  LIVE IT  ·  GIVE IT',
    heading: 'The 77 steps',
    scripture: '1 JOHN 2:6',
    scriptureText: 'He that saith he abideth in him ought himself also to walk even as he walked.',
    intro: 'Walk as Jesus is a Christian discipleship app that helps groups grow together into the image of Christ through 77 practical steps taught by Jesus.',
    loading: 'Loading steps…',
    error: 'Could not load the steps. Check your connection and try again.',
    configuration: 'The app server is not configured. Please contact support.',
    retry: 'Try again',
    fallback: 'English text',
    empty: 'No steps available.',
    search: 'Search step titles',
    noResults: 'No steps match your search.',
    illustrationUnavailable: 'Illustration unavailable',
    bibleTranslation: 'Bible translation',
    openBibleCredit: 'OpenVertaling and OpenVertaling Paraphrase: CC0 1.0, public domain.',
    openBibleLicense: 'OpenVertaling license and source',
    asvCredit: 'American Standard Version (1901): public domain.',
    svCredit: 'Statenvertaling: public domain; source: The Unbound Bible.',
    kjvCredit: 'King James Version: UK Crown rights apply; verify rights for this edition before release.',
    mediaPrivacy: 'YouTube previews contact YouTube and may share your IP address.',
    spotifyCredit: 'Spotify logo and optional player: Spotify. Loading the player contacts Spotify.',
    spotifyGuidelines: 'Spotify branding guidelines', spotifyPrivacy: 'Spotify Privacy Policy',
    linkError: 'The link could not be opened.',
    expand: 'Open step',
    licenses: 'Licenses and credits',
    editorLicense: 'Notes editor and offline storage dependencies (MIT)',
    hideLicenses: 'Hide licenses and credits',
    illustrator: 'Illustrations: Jenske Visser',
    fontLicense: 'Great Vibes font license',
    kalamLicense: 'Kalam font license',
    showFontLicenses: 'Show font licenses',
    hideFontLicenses: 'Hide font licenses',
    fontError: 'The brand font could not be loaded.',
    settings: 'Settings',
    information: 'Information and credits',
    hideSettings: 'Close settings',
    language: 'Language',
    typeface: 'Typeface',
    systemFont: 'System font',
    dyslexicFont: 'OpenDyslexic',
    dyslexicCredit: 'OpenDyslexic by Abbie Gonzalez, SIL Open Font License 1.1.',
    dyslexicLicense: 'OpenDyslexic license',
    settingsError: 'The settings could not be saved or loaded.',
    dyslexicError: 'OpenDyslexic could not be loaded.',
    navSteps: 'Steps', navGroups: 'Groups', navMessages: 'Messages', navCalendar: 'Calendar',
    navAccount: 'Account', comingSoon: 'Coming soon', pendingOne: '1 pending join request',
    pendingMany: '{count} pending join requests', unreadOne: '1 unread message', unreadMany: '{count} unread messages',
    welcome: 'A warm welcome to {name}! We are delighted you are joining this group. Together, you can learn, share and walk in the footsteps of Jesus.',
    welcomeGoal: 'A warm welcome to {name}! We are delighted you are joining this group. Together you can work towards the group’s purpose: {goal}',
    welcomeError: 'The welcome could not be acknowledged. Please try again.',
    welcomeNoticeOne: '1 new group welcome', welcomeNoticeMany: '{count} new group welcomes',
    stepNoticeOne: '1 group step notification', stepNoticeMany: '{count} group step notifications',
    stepNoticeError: 'Group step notifications could not be updated. Tap to retry.',
    resolvingStep: 'Loading your group step…',
    groupNeeded: 'Open a group to see your personal preparation and group discussions.',
    stepNotInGroup: 'This step has not been selected by your last opened group. Personal preparation and group discussions are unavailable.',
    resolutionError: 'Your group step could not be loaded. Please try again.',
    openGroups: 'Open groups', backToSteps: 'Back to steps',
    groupProgress: 'Group progress: {group}', groupProgressLoading: 'Loading group progress…',
    groupProgressError: 'Group progress could not be refreshed. Please try again.',
    stepActive: 'In progress', stepCompleted: 'Completed',
    openActiveStep: 'Open step {id}: {title}, in progress for your group',
    openCompletedStep: 'Open step {id}: {title}, completed by your group',
  },
  nl: {
    title: 'Wandel als Jezus',
    tagline: "LEER 'T  ·  LEEF 'T  ·  GEEF 'T",
    heading: 'De 77 stappen',
    scripture: '1 JOHANNES 2:6',
    scriptureText: 'Die zegt, dat hij in Hem blijft, die moet ook zelf zo wandelen, zoals Hij gewandeld heeft.',
    intro: 'Walk as Jesus is een christelijke discipelschapsapp die groepen helpt samen te groeien naar het beeld van Christus, door 77 praktische stappen die Jezus ons leert.',
    loading: 'Stappen laden…',
    error: 'De stappen konden niet worden geladen. Controleer je verbinding en probeer opnieuw.',
    configuration: 'De appserver is niet ingesteld. Neem contact op met de beheerder.',
    retry: 'Opnieuw proberen',
    fallback: 'Engelstalige tekst',
    empty: 'Geen stappen beschikbaar.',
    search: 'Zoek op staptitel',
    noResults: 'Geen stappen gevonden voor je zoekopdracht.',
    illustrationUnavailable: 'Illustratie niet beschikbaar',
    bibleTranslation: 'Bijbelvertaling',
    openBibleCredit: 'OpenVertaling en OpenVertaling Parafrase: CC0 1.0, publiek domein.',
    openBibleLicense: 'Licentie en bron OpenVertaling',
    asvCredit: 'American Standard Version (1901): publiek domein.',
    svCredit: 'Statenvertaling: publiek domein; bron: The Unbound Bible.',
    kjvCredit: 'King James Version: in het VK gelden Crown-rechten; controleer de rechten van deze editie vóór publicatie.',
    mediaPrivacy: 'YouTube-voorbeelden maken verbinding met YouTube en kunnen je IP-adres delen.',
    spotifyCredit: 'Spotify-logo en optionele player: Spotify. De player laden maakt verbinding met Spotify.',
    spotifyGuidelines: 'Spotify-merkrichtlijnen', spotifyPrivacy: 'Spotify-privacybeleid',
    linkError: 'De link kon niet worden geopend.',
    expand: 'Open stap',
    licenses: 'Licenties en bronvermeldingen',
    editorLicense: 'Notitie-editor- en offlineopslagpakketten (MIT)',
    hideLicenses: 'Verberg licenties en bronvermeldingen',
    illustrator: 'Illustraties: Jenske Visser',
    fontLicense: 'Licentie lettertype Great Vibes',
    kalamLicense: 'Licentie lettertype Kalam',
    showFontLicenses: 'Bekijk lettertypelicenties',
    hideFontLicenses: 'Verberg lettertypelicenties',
    fontError: 'Het merklettertype kon niet worden geladen.',
    settings: 'Instellingen',
    information: 'Informatie en bronvermeldingen',
    hideSettings: 'Sluit instellingen',
    language: 'Taal',
    typeface: 'Lettertype',
    systemFont: 'Systeemlettertype',
    dyslexicFont: 'OpenDyslexic',
    dyslexicCredit: 'OpenDyslexic door Abbie Gonzalez, SIL Open Font License 1.1.',
    dyslexicLicense: 'Licentie OpenDyslexic',
    settingsError: 'De instellingen konden niet worden opgeslagen of geladen.',
    dyslexicError: 'OpenDyslexic kon niet worden geladen.',
    navSteps: 'Stappen', navGroups: 'Groepen', navMessages: 'Berichten', navCalendar: 'Agenda',
    navAccount: 'Account', comingSoon: 'Binnenkort', pendingOne: '1 openstaande aanvraag',
    pendingMany: '{count} openstaande aanvragen', unreadOne: '1 ongelezen bericht', unreadMany: '{count} ongelezen berichten',
    welcome: 'Van harte welkom bij {name}! Wat fijn dat je bij deze groep komt. Samen mogen jullie leren, delen en wandelen in de voetsporen van Jezus.',
    welcomeGoal: 'Van harte welkom bij {name}! Wat fijn dat je bij deze groep komt. Samen mogen jullie werken aan het doel van de groep: {goal}',
    welcomeError: 'Het welkomstbericht kon niet worden bevestigd. Probeer het opnieuw.',
    welcomeNoticeOne: '1 nieuw groepswelkom', welcomeNoticeMany: '{count} nieuwe groepswelkomsten',
    stepNoticeOne: '1 groepsstapmelding', stepNoticeMany: '{count} groepsstapmeldingen',
    stepNoticeError: 'Groepsstapmeldingen konden niet worden bijgewerkt. Tik om opnieuw te proberen.',
    resolvingStep: 'Je groepsstap laden…',
    groupNeeded: 'Open een groep om je persoonlijke voorbereiding en groepsreacties te zien.',
    stepNotInGroup: 'Deze stap is nog niet gekozen door je laatst geopende groep. Persoonlijke voorbereiding en groepsreacties zijn niet beschikbaar.',
    resolutionError: 'Je groepsstap kon niet worden geladen. Probeer opnieuw.',
    openGroups: 'Open groepen', backToSteps: 'Terug naar stappen',
    groupProgress: 'Groepsvoortgang: {group}', groupProgressLoading: 'Groepsvoortgang laden…',
    groupProgressError: 'De groepsvoortgang kon niet worden bijgewerkt. Probeer opnieuw.',
    stepActive: 'In behandeling', stepCompleted: 'Afgerond',
    openActiveStep: 'Open stap {id}: {title}, in behandeling bij je groep',
    openCompletedStep: 'Open stap {id}: {title}, afgerond door je groep',
  },
};

function historyStep(state: unknown): number | null {
  if (!state || typeof state !== 'object' || !('walkAsJesusStep' in state)) return null;
  const id = state.walkAsJesusStep;
  return typeof id === 'number' && Number.isInteger(id) && id >= 1 && id <= 77 ? id : null;
}

export default function App() {
  const offline = useOffline();
  const [toolbarImagesLocal, setToolbarImagesLocal] = useState<Partial<Record<SectionIcon | 'home', string>>>({});
  const [fontsLoaded, fontError] = useFonts({
    GreatVibes: require('./assets/GreatVibes-Regular.ttf'),
    Kalam: require('./assets/Kalam-Regular.ttf'),
  });
  const [dyslexicLoaded, dyslexicError] = useFonts({ OpenDyslexic: require('./assets/OpenDyslexic-Regular.otf') });
  const [language, setLanguage] = useState<Language>(phoneLanguage);
  const messages = translations[language];
  useEffect(() => {
    if (Platform.OS === 'web' || offline.offline) return;
    let active = true;
    void Promise.all(Object.entries(toolbarImages).map(async ([name, module]) => {
      try {
        const asset = await Asset.fromModule(module).downloadAsync();
        if (!asset.localUri) throw new Error('Downloaded image has no local URI');
        return [name, asset.localUri] as const;
      } catch (error) {
        console.warn(`Toolbar image could not be cached: ${name}`, error);
        return null;
      }
    })).then((items) => {
      if (active) setToolbarImagesLocal(Object.fromEntries(items.filter((item) => item !== null)));
    });
    return () => { active = false; };
  }, [offline.offline]);
  const [localizedSteps, setLocalizedSteps] = useState<Record<Language, Step[]>>({ en: [], nl: [] });
  const steps = localizedSteps[language];
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<'' | 'error' | 'configuration'>('');
  const [linkError, setLinkError] = useState(false);
  const [selected, setSelected] = useState<number | null>(
    () => Platform.OS === 'web' ? historyStep(window.history.state) : null,
  );
  const [selectedSnapshot, setSelectedSnapshot] = useState<Record<Language, Step> | null>(null);
  const [snapshotContext, setSnapshotContext] = useState<{ token: string; groupId: number; treatmentId: number } | null>(null);
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [privateReply, setPrivateReply] = useState<(PrivateReplyRequest & { token: string }) | null>(null);
  const [accountAvatar, setAccountAvatar] = useState<{ name: string; appearance: AccountAppearance } | null>(null);
  const currentSessionToken = useRef<string | null>(null);
  const notificationSettings = useAccountNotifications(sessionToken);
  const songSettings = useAccountSongSettings(sessionToken);
  const [sessionReady, setSessionReady] = useState(false);
  const [resolutionAttempt, setResolutionAttempt] = useState(0);
  const [resolution, setResolution] = useState<{
    stepId: number; token: string; groupId: number | null; treatment: Treatment | null; error: boolean;
  } | null>(null);
  const lastSnapshot = useRef<{ token: string; groupId: number; stepId: number; treatmentId: number } | null>(null);
  const [groupDrawing, setGroupDrawing] = useState<GroupDrawing | null>(null);
  const [stepGroup, setStepGroup] = useState<{ token: string; groupId: number; favoriteStep: number | null } | null>(null);
  const [failedNavImages, setFailedNavImages] = useState<string[]>([]);
  const resolved = selected !== null && sessionToken && resolution?.stepId === selected && resolution.token === sessionToken
    ? resolution : null;
  const waitingForResolution = selected !== null && !selectedSnapshot && (!sessionReady || (!!sessionToken && !resolved));
  const activeSnapshot = selectedSnapshot ?? resolved?.treatment?.content ?? null;
  const activeContext = selectedSnapshot ? snapshotContext : resolved?.treatment && resolved.groupId !== null
    ? { token: resolved.token, groupId: resolved.groupId, treatmentId: resolved.treatment.id } : null;
  const contextToken = activeContext?.token;
  const contextGroupId = activeContext?.groupId;
  const stepGroupDrawing = groupDrawing?.groupId === contextGroupId ? groupDrawing :
    stepGroup && stepGroup.token === contextToken && stepGroup.groupId === contextGroupId
      ? { groupId: stepGroup.groupId, url: steps.find((step) => step.id === stepGroup.favoriteStep)?.drawing?.url ?? null }
      : null;
  const selectedStep = activeSnapshot?.[language] ?? steps.find((step) => step.id === selected);
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState('');
  const [failedImages, setFailedImages] = useState<number[]>([]);
  const [showFontLicenses, setShowFontLicenses] = useState(false);
  const [showEditorLicense, setShowEditorLicense] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [pageWidth, setPageWidth] = useState(0);
  const [useDyslexic, setUseDyslexic] = useState(false);
  const [bible, setBible] = useState<BiblePreference>(phoneLanguage === 'nl' ? 'openvertaling' : 'asv');
  const [foreground, setForeground] = useState(AppState.currentState === 'active');
  const [keyboardVisible, setKeyboardVisible] = useState(Keyboard.isVisible());
  const [section, setSection] = useState<'steps' | 'groups' | 'messages' | 'calendar' | 'account'>('steps');
  const stepNotices = useStepNotices(sessionToken, foreground);
  const calendar = useCalendar(sessionToken, foreground, section === 'calendar');
  const [kjvAvailable, setKjvAvailable] = useState<boolean | null>(null);
  const [kjvPassages, setKjvPassages] = useState<{ stepId: number; passages: (string | null)[] } | null>(null);
  const [kjvPassagesError, setKjvPassagesError] = useState(false);
  const [settingsReady, setSettingsReady] = useState(false);
  const [settingsError, setSettingsError] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [pendingRequests, setPendingRequests] = useState<number | null>(null);
  const [groupNavigation, setGroupNavigation] = useState<{ token: string; value: GroupNavigation } | null>(null);
  const [welcomeRevision, setWelcomeRevision] = useState(0);
  const [welcomeGroup, setWelcomeGroup] = useState<{ noticeId: number; groupId: number } | null>(null);
  const [welcomeError, setWelcomeError] = useState(false);
  const welcomeBusy = useRef(false);
  const acknowledgedWelcomes = useRef(new Set<number>());
  const autoOpenedWelcomes = useRef(new Set<number>());
  const [unreadMessages, setUnreadMessages] = useState<number | null>(null);
  const [unreadMessagesError, setUnreadMessagesError] = useState(false);
  const [groupStepStatus, setGroupStepStatus] = useState<{ token: string; value: GroupStepStatus } | null>(null);
  const [groupStatusLoading, setGroupStatusLoading] = useState(false);
  const [activityError, setActivityError] = useState<'server' | 'other' | null>(null);
  const [activityAttempt, setActivityAttempt] = useState(0);

  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () => setKeyboardVisible(true));
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setKeyboardVisible(false));
    return () => { show.remove(); hide.remove(); };
  }, []);

  useEffect(() => {
    if (!process.env.EXPO_PUBLIC_API_URL) return;
    offlineClient().activate(apiBase(), sessionToken);
    if (!sessionToken || !foreground) return;
    const sync = () => {
      void offlineClient().synchronize(apiBase(), sessionToken, true).catch(() => {
        console.warn('Account synchronization could not be completed.');
      });
    };
    sync();
    const timer = setInterval(sync, 15000);
    return () => clearInterval(timer);
  }, [sessionToken, foreground]);

  useEffect(() => {
    if (!sessionToken || !foreground || !process.env.EXPO_PUBLIC_API_URL) {
      setActivityError(null);
      return;
    }
    let active = true;
    const recordActivity = () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      void apiRequest(sessionToken, 'accounts/activity/', 'POST').then(() => {
        if (active) setActivityError(null);
      }).catch((cause) => {
        console.warn('Account activity could not be recorded:', cause);
        if (active) setActivityError(cause instanceof GroupRequestError && cause.status === 404 ? 'server' : 'other');
      });
    };
    const visible = () => { if (document.visibilityState === 'visible') recordActivity(); };
    recordActivity();
    const timer = setInterval(recordActivity, 30 * 60 * 1000);
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', visible);
    return () => {
      active = false;
      clearInterval(timer);
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', visible);
    };
  }, [sessionToken, foreground, activityAttempt]);

  useEffect(() => {
    setResolution(null); setResolutionAttempt((value) => value + 1);
    setSelectedSnapshot(null); setSnapshotContext(null);
    setGroupDrawing(null); setStepGroup(null); setGroupNavigation(null);
    setGroupStepStatus(null); setAccountAvatar(null);
  }, [offline.dataRevision]);

  useEffect(() => {
    if (!contextToken || !contextGroupId || groupDrawing?.groupId === contextGroupId) return;
    let current = true;
    void groupRequest(contextToken, `groups/${contextGroupId}/`).then(parseGroupDetail).then((detail) => {
      if (detail.group.id !== contextGroupId) throw new Error('Unexpected group');
      if (current) setStepGroup({ token: contextToken, groupId: contextGroupId, favoriteStep: detail.group.favorite_step });
    }).catch(() => {
      if (current) console.warn('Group illustration could not be loaded');
    });
    return () => { current = false; };
  }, [contextToken, contextGroupId, groupDrawing?.groupId]);
  const [groupStatusError, setGroupStatusError] = useState(false);
  const [groupStatusAttempt, setGroupStatusAttempt] = useState(0);
  const visibleGroupStatus = sessionToken && groupStepStatus?.token === sessionToken ? groupStepStatus.value : null;
  const [requestJump, setRequestJump] = useState(0);
  const groupsScroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const groupsScrollY = useRef(0);
  const revealMessageThread = useCallback((y: number, alignment?: 'bottom') => {
    groupsScroll.current?.measureInWindow((_x, top, _width, height) => {
      if (height > 0) groupsScroll.current?.scrollTo({
        y: revealScrollPosition(groupsScrollY.current, y, top, height, alignment === 'bottom'), animated: true,
      });
    });
  }, []);
  const measureMessageScreen = useCallback((callback: (top: number, bottom: number) => void) => {
    groupsScroll.current?.measureInWindow((_x, y, width, height) => {
      if (width > 0 && height > 0) callback(y, y + height);
    });
  }, []);

  const updateAccountStatus = useCallback((active: boolean, pending: number | null) => {
    setSignedIn(active);
    setPendingRequests(pending);
  }, []);
  const updateMessagesStatus = useCallback((count: number | null, error: boolean) => {
    setUnreadMessages(count);
    setUnreadMessagesError(error);
  }, []);
  const updateSession = useCallback((token: string | null, ready: boolean) => {
    if (currentSessionToken.current !== token) { setAccountAvatar(null); setPrivateReply(null); }
    currentSessionToken.current = token;
    setSessionToken(token);
    setSessionReady(ready);
    if (!token && ready) {
      lastSnapshot.current = null;
      setGroupNavigation(null);
      setWelcomeGroup(null);
      setWelcomeError(false);
      acknowledgedWelcomes.current.clear();
      autoOpenedWelcomes.current.clear();
    }
  }, []);
  const updateGroupNavigation = useCallback((token: string, value: GroupNavigation) => {
    setGroupNavigation({ token, value });
  }, []);

  const navigate = useCallback((next: 'steps' | 'groups' | 'messages' | 'calendar' | 'account') => {
    if (Platform.OS === 'web' && (historyStep(window.history.state) !== null || window.history.state?.walkAsJesusGroupStep)) {
      const state = { ...window.history.state };
      delete state.walkAsJesusStep;
      delete state.walkAsJesusGroupStep;
      window.history.replaceState(state, '');
    }
    setSelected(null);
    setSelectedSnapshot(null);
    setSnapshotContext(null);
    setResolution(null);
    setLinkError(false);
    setSection(next);
    if (next === 'groups' || next === 'calendar') groupsScroll.current?.scrollTo({ y: 0, animated: true });
  }, []);

  const openPrivateReply = useCallback((userId: number) => {
    if (!sessionToken || currentSessionToken.current !== sessionToken) return;
    setPrivateReply({ token: sessionToken, userId });
    navigate('messages');
    groupsScroll.current?.scrollTo({ y: 0, animated: true });
  }, [sessionToken, navigate]);
  const privateReplyHandled = useCallback((request: PrivateReplyRequest) => {
    setPrivateReply((current) => current === request ? null : current);
  }, []);

  const welcomes = sessionToken && groupNavigation?.token === sessionToken
    ? groupNavigation.value.welcomes.filter((item) => !acknowledgedWelcomes.current.has(item.id)) : [];
  const welcome = welcomes[0];
  useEffect(() => {
    if (!foreground || !welcome?.first_group || autoOpenedWelcomes.current.has(welcome.id)) return;
    autoOpenedWelcomes.current.add(welcome.id);
    setWelcomeGroup({ noticeId: welcome.id, groupId: welcome.group.id });
    navigate('groups');
  }, [foreground, welcome?.id, welcome?.first_group, welcome?.group.id, navigate]);

  async function acknowledgeWelcome() {
    if (!welcome || !sessionToken || welcomeBusy.current) return;
    const token = sessionToken;
    const id = welcome.id;
    welcomeBusy.current = true;
    setWelcomeError(false);
    try {
      await groupRequest(token, `groups/welcomes/${id}/read/`, 'POST');
      if (currentSessionToken.current !== token) return;
      acknowledgedWelcomes.current.add(id);
      setGroupNavigation((current) => current?.token === token
        ? { ...current, value: { ...current.value, welcomes: current.value.welcomes.filter((item) => item.id !== id) } } : current);
      setWelcomeRevision((value) => value + 1);
    } catch (cause) {
      console.warn('Group welcome could not be acknowledged:', cause);
      if (currentSessionToken.current === token) setWelcomeError(true);
    } finally {
      welcomeBusy.current = false;
    }
  }

  useEffect(() => {
    if (sessionReady && !sessionToken && (section === 'messages' || section === 'calendar')) setSection('account');
  }, [sessionReady, sessionToken, section]);

  useEffect(() => {
    if (selected === null || selectedSnapshot || !sessionReady || !sessionToken) return;
    let active = true;
    const stepId = selected;
    const token = sessionToken;
    setResolution(null);
    async function resolve() {
      try {
        const navigation = parseGroupNavigation(await groupRequest(token, 'groups/navigation/'));
        const groupId = navigation.last_group_id;
        if (groupId === null) {
          if (active) setResolution({ stepId, token, groupId: null, treatment: null, error: false });
          return;
        }
        const treatments = parseTreatments(await groupRequest(token, `groups/${groupId}/treatments/?step_id=${stepId}`));
        const previous = lastSnapshot.current;
        const preferred = previous?.token === token && previous.groupId === groupId && previous.stepId === stepId
          ? previous.treatmentId : undefined;
        const treatment = selectTreatment(treatments, stepId, preferred);
        if (active) setResolution({ stepId, token, groupId, treatment, error: false });
      } catch {
        console.warn('Personal group step could not be loaded');
        if (active) setResolution({ stepId, token, groupId: null, treatment: null, error: true });
      }
    }
    void resolve();
    return () => { active = false; };
  }, [selected, selectedSnapshot, sessionReady, sessionToken, resolutionAttempt]);

  useEffect(() => {
    if (!sessionReady || !sessionToken || !foreground || section !== 'steps' || selected !== null || selectedSnapshot) {
      setGroupStepStatus(null);
      setGroupStatusError(false);
      setGroupStatusLoading(false);
      return;
    }
    let active = true;
    let latest = 0;
    const token = sessionToken;
    setGroupStepStatus(null);
    setGroupStatusLoading(true);
    async function refresh() {
      const requestId = ++latest;
      try {
        const status = parseGroupStepStatus(await groupRequest(token, 'groups/step-status/'));
        if (active && requestId === latest) {
          setGroupStepStatus({ token, value: status });
          setGroupStatusError(false);
        }
      } catch (cause) {
        console.warn('Group step status could not be refreshed:', cause);
        if (active && requestId === latest) setGroupStatusError(true);
      } finally {
        if (active && requestId === latest) setGroupStatusLoading(false);
      }
    }
    void refresh();
    const timer = setInterval(refresh, 60000);
    return () => { active = false; clearInterval(timer); };
  }, [sessionReady, sessionToken, foreground, section, selected, selectedSnapshot, groupStatusAttempt]);

  useEffect(() => {
    if (offline.offline || !foreground || settingsError || linkError || !sessionToken || !stepNotices.value) return;
    if (selectedStep && !waitingForResolution && !resolved?.error) {
      const groupId = activeContext?.groupId ?? (!selectedSnapshot ? stepNotices.value.last_group_id : null);
      if (groupId) void stepNotices.markRead(groupId, selectedStep.id);
    } else if (section === 'steps' && !selected && !selectedSnapshot && !groupStatusLoading && visibleGroupStatus?.group && !loading && !error) {
      const notice = stepNotices.value.groups.find((item) => item.id === visibleGroupStatus.group?.id);
      if (!notice) return;
      let current = true;
      groupRequest(sessionToken, 'groups/step-status/').then(parseGroupStepStatus).then((status) => {
        if (!current || status.group?.id !== notice.id) return;
        setGroupStepStatus({ token: sessionToken, value: status });
        void stepNotices.markRead(notice.id, undefined, notice.through);
      }).catch((cause) => {
        console.warn('Group step status could not be refreshed:', cause);
        if (current) setGroupStatusError(true);
      });
      return () => { current = false; };
    }
  }, [offline.offline, foreground, settingsError, linkError, sessionToken, stepNotices.value, stepNotices.markRead, selectedStep,
    waitingForResolution, resolved?.error, activeContext?.groupId, selectedSnapshot, section, selected,
    groupStatusLoading, visibleGroupStatus?.group?.id, loading, error]);

  useEffect(() => {
    if (fontError) console.error('Brand or title font failed to load:', fontError);
  }, [fontError]);

  useEffect(() => {
    if (dyslexicError) console.error('OpenDyslexic font failed to load:', dyslexicError);
  }, [dyslexicError]);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const [value, storedBible, storedLanguage] = await Promise.all([
          readSetting('walkasjesus-font'), readSetting('walkasjesus-bible'), readSetting('walkasjesus-language'),
        ]);
        if (value !== null && value !== 'system' && value !== 'dyslexic') {
          throw new Error('Invalid font setting');
        }
        const chosenBible = bibleChoices.find((id) => id === storedBible);
        if (storedBible !== null && !chosenBible) throw new Error('Invalid Bible setting');
        if (storedLanguage !== null && storedLanguage !== 'en' && storedLanguage !== 'nl') {
          throw new Error('Invalid language setting');
        }
        let initialLanguage = storedLanguage ?? phoneLanguage;
        if (storedLanguage === null) {
          try {
            const defaults = await apiRequest(null, 'accounts/language/');
            if (!defaults || typeof defaults !== 'object' || !('language' in defaults) ||
                (defaults.language !== null && defaults.language !== 'nl')) throw new Error('Invalid language default');
            if (defaults.language === 'nl') initialLanguage = 'nl';
          } catch (cause) {
            console.warn('IP language default unavailable; using phone language:', cause);
          }
        }
        if (active) {
          setUseDyslexic(value === 'dyslexic');
          if (chosenBible) setBible(chosenBible);
          else setBible(initialLanguage === 'nl' ? 'openvertaling' : 'asv');
          setLanguage(initialLanguage);
        }
      } catch (cause) {
        console.error('Could not load settings:', cause);
        if (active) setSettingsError(true);
      } finally {
        if (active) setSettingsReady(true);
      }
    }
    load();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => setForeground(state === 'active'));
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if ((selected === null && !selectedSnapshot) || Platform.OS !== 'android') return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      setSelected(null);
      setSelectedSnapshot(null);
      setSnapshotContext(null);
      setResolution(null);
      setLinkError(false);
      return true;
    });
    return () => subscription.remove();
  }, [selected, selectedSnapshot]);

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const handleBack = (event: PopStateEvent) => {
      setSelected(historyStep(event.state));
      setSelectedSnapshot(null);
      setSnapshotContext(null);
      setResolution(null);
      setLinkError(false);
    };
    window.addEventListener('popstate', handleBack);
    return () => window.removeEventListener('popstate', handleBack);
  }, []);

  useEffect(() => {
    if (!foreground) {
      setKjvAvailable(null);
      return;
    }
    const controller = new AbortController();
    const base = process.env.EXPO_PUBLIC_API_URL;
    if (!base) {
      setKjvAvailable(false);
      return () => controller.abort();
    }
    setKjvAvailable(null);
    fetch(`${base.replace(/\/$/, '')}/api/v1/bible/kjv/availability/`, { signal: controller.signal, cache: 'no-store', credentials: 'omit' })
      .then(async (response) => {
        if (!response.ok) throw new Error(`KJV availability HTTP ${response.status}`);
        return parseKjvAvailability(await response.json());
      })
      .then(setKjvAvailable)
      .catch((cause) => {
        if (!controller.signal.aborted) {
          console.warn('KJV availability check failed:', cause);
          setKjvAvailable(false);
        }
      });
    return () => controller.abort();
  }, [foreground, showSettings]);

  useEffect(() => {
    setKjvPassages(null);
    setKjvPassagesError(false);
    const controller = new AbortController();
    const step = steps.find((item) => item.id === selected);
    if (!foreground || bible !== 'kjv' || !step || activeSnapshot || waitingForResolution) return () => controller.abort();
    const base = process.env.EXPO_PUBLIC_API_URL;
    if (!base) {
      setKjvPassagesError(true);
      return () => controller.abort();
    }
    fetch(`${base.replace(/\/$/, '')}/api/v1/bible/kjv/steps/${step.id}/`,
      { signal: controller.signal, cache: 'no-store', credentials: 'omit' })
      .then(async (response) => {
        if (!response.ok) throw new Error(`KJV passages HTTP ${response.status}`);
        return parseKjvPassages(await response.json(), step.references.length);
      })
      .then((passages) => { if (!controller.signal.aborted) setKjvPassages({ stepId: step.id, passages }); })
      .catch((cause) => {
        if (!controller.signal.aborted) {
          console.warn('KJV passage request failed:', cause);
          setKjvPassagesError(true);
        }
      });
    return () => controller.abort();
  }, [bible, selected, activeSnapshot, waitingForResolution, steps, foreground]);

  useEffect(() => {
    const controller = new AbortController();
    const base = process.env.EXPO_PUBLIC_API_URL;
    if (!base) {
      setError('configuration');
      return () => controller.abort();
    }
    setLoading(true);
    setError('');
    apiRequest(null, 'catalog/', 'GET', undefined, { signal: controller.signal, validate: parseLocalizedCatalog })
      .then((catalog) => {
        setLocalizedSteps(parseLocalizedCatalog(catalog));
      })
      .catch((cause) => {
        if (!controller.signal.aborted) {
          console.error('Catalog request failed:', cause);
          setError('error');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [attempt]);

  async function openLink(url: string) {
    setLinkError(false);
    try {
      await Linking.openURL(url);
    } catch {
      setLinkError(true);
    }
  }

  async function chooseFont(dyslexic: boolean) {
    setSettingsError(false);
    try {
      await writeSetting('walkasjesus-font', dyslexic ? 'dyslexic' : 'system');
      setUseDyslexic(dyslexic);
    } catch (cause) {
      console.error('Could not save font setting:', cause);
      setSettingsError(true);
    }
  }

  async function chooseBible(id: BiblePreference) {
    setSettingsError(false);
    try {
      await writeSetting('walkasjesus-bible', id);
      setBible(id);
    } catch (cause) {
      console.error('Could not save Bible setting:', cause);
      setSettingsError(true);
    }
  }

  async function chooseLanguage(value: Language) {
    setSettingsError(false);
    try {
      await writeSetting('walkasjesus-language', value);
      setLanguage(value);
    } catch (cause) {
      console.error('Could not save language setting:', cause);
      setSettingsError(true);
    }
  }

  function openStep(id: number) {
    if (Platform.OS === 'web') {
      window.history.pushState({ ...window.history.state, walkAsJesusStep: id }, '');
    }
    setLinkError(false);
    setResolution(null);
    setSelected(id);
  }

  function openSnapshot(step: Record<Language, Step>, context: { token: string; groupId: number; treatmentId: number }) {
    if (Platform.OS === 'web') {
      window.history.pushState({ ...window.history.state, walkAsJesusGroupStep: true }, '');
    }
    setLinkError(false);
    setSelected(null);
    setResolution(null);
    lastSnapshot.current = { ...context, stepId: step.en.id };
    setSelectedSnapshot(step);
    setSnapshotContext(context);
  }

  function goHome() {
    if (Platform.OS === 'web' && (historyStep(window.history.state) !== null || selectedSnapshot)) {
      window.history.back();
    } else {
      setLinkError(false);
      setSelected(null);
      setSelectedSnapshot(null);
      setSnapshotContext(null);
      setResolution(null);
    }
  }

  const link = (label: string, url: string) => (
    <Pressable onPress={() => openLink(url)} accessibilityRole="link" style={styles.link}>
      <Text style={styles.linkText}>{label} ↗</Text>
    </Pressable>
  );

  const bibleCredits: Record<BiblePreference, string> = {
    openvertaling: messages.openBibleCredit,
    'openvertaling-parafrase': messages.openBibleCredit,
    statenvertaling: messages.svCredit,
    asv: messages.asvCredit,
    kjv: messages.kjvCredit,
  };

  const brand = (
    <View style={[styles.brand, pageWidth > 0 && { width: pageWidth }]}>
      <Image source={require('./assets/waj-logo.png')} resizeMode="contain" style={styles.brandLogo} accessible={false} />
      <View style={styles.brandText}>
        <FittedText brand heading text={messages.title} lines={1}
          style={[styles.brandTitle, fontsLoaded && styles.brandFont]} containerStyle={styles.brandFit} />
        <FittedText text={messages.tagline} lines={1} style={styles.tagline} containerStyle={styles.brandFit} />
        {fontError ? <Text accessibilityRole="alert" style={styles.fontError}>{messages.fontError}</Text> : null}
      </View>
      {!selectedStep ? <Pressable onPress={() => setShowSettings((value) => !value)}
        accessibilityRole="button" accessibilityLabel={showSettings ? messages.hideSettings : messages.settings}
        accessibilityState={{ expanded: showSettings }} style={styles.settingsButton}>
        <View accessible={false} style={styles.sliders}>
          {[4, 12, 7].map((left, index) => <View key={index} style={styles.sliderLine}>
            <View style={[styles.sliderDot, { left }]} />
          </View>)}
        </View>
      </Pressable> : null}
    </View>
  );
  const settingsPanels = showSettings ? (
    <>
      <View style={[styles.section, styles.settingsPanel]}>
        <Text accessibilityRole="header" style={[styles.sectionTitle, styles.panelTitle]}>{messages.settings}</Text>
        <Text style={styles.sectionTitle}>{messages.language}</Text>
        {(['en', 'nl'] as const).map((choice) => (
          <Pressable key={choice} onPress={() => chooseLanguage(choice)} accessibilityRole="radio"
            aria-checked={language === choice} accessibilityLabel={choice === 'en' ? 'English' : 'Nederlands'}
            disabled={!settingsReady} accessibilityState={{ checked: language === choice, disabled: !settingsReady }}
            style={[styles.link, styles.choice]}>
            <CheckIndicator checked={language === choice} round />
            <Text style={[styles.linkText, styles.choiceLabel]}>{choice === 'en' ? 'English' : 'Nederlands'}</Text>
          </Pressable>
        ))}
        <Text style={styles.sectionTitle}>{messages.typeface}</Text>
        {[false, true].map((choice) => (
          <Pressable key={String(choice)} onPress={() => chooseFont(choice)} accessibilityRole="radio"
            aria-checked={useDyslexic === choice}
            accessibilityLabel={choice ? messages.dyslexicFont : messages.systemFont}
            disabled={!settingsReady || (choice && !dyslexicLoaded)}
            accessibilityState={{ checked: useDyslexic === choice, disabled: !settingsReady || (choice && !dyslexicLoaded) }}
            style={[styles.link, styles.choice]}>
            <CheckIndicator checked={useDyslexic === choice} round />
            <Text style={[styles.linkText, styles.choiceLabel]}>{choice ? messages.dyslexicFont : messages.systemFont}</Text>
          </Pressable>
        ))}
        <Text style={styles.sectionTitle}>{messages.bibleTranslation}</Text>
        <BibleSelector bible={bible} language={language} settingsReady={settingsReady}
          kjvAvailable={kjvAvailable} onChoose={chooseBible} />
        {!sessionToken && sessionReady ? <VideoConsentSettings language={language} /> : null}
        {settingsError ? <Text accessibilityRole="alert" style={styles.noticeText}>{messages.settingsError}</Text> : null}
        {dyslexicError ? <Text accessibilityRole="alert" style={styles.noticeText}>{messages.dyslexicError}</Text> : null}
      </View>
      <View style={[styles.section, styles.settingsPanel, styles.informationPanel]}>
        <Text accessibilityRole="header" style={[styles.sectionTitle, styles.panelTitle]}>{messages.information}</Text>
        <Text style={styles.bodyText}>
          {messages.illustrator} ·{' '}
          <Text accessibilityRole="link" onPress={() => openLink('https://jenske.nl/')} style={styles.linkText}>jenske.nl</Text>
        </Text>
        <Text style={styles.bodyText}>{messages.mediaPrivacy}</Text>
        <Text style={styles.bodyText}>{messages.spotifyCredit}</Text>
        {link(messages.spotifyGuidelines, 'https://developer.spotify.com/documentation/design')}
        {link(messages.spotifyPrivacy, 'https://www.spotify.com/legal/privacy-policy/')}
        <Text style={styles.bodyText}>{messages.openBibleCredit}</Text>
        {link(messages.openBibleLicense, 'https://openvertaling.nl/')}
        <Text style={styles.bodyText}>{messages.svCredit}</Text>
        <Text style={styles.bodyText}>{messages.asvCredit}</Text>
        <Text style={styles.bodyText}>{messages.kjvCredit}</Text>
        <Text style={styles.bodyText}>{messages.dyslexicCredit}</Text>
        {link(messages.dyslexicLicense, 'https://openfontlicense.org/open-font-license-official-text/')}
        <Pressable onPress={() => setShowEditorLicense((value) => !value)} accessibilityRole="button"
          accessibilityState={{ expanded: showEditorLicense }} style={styles.link}>
          <Text style={styles.linkText}>{messages.editorLicense}</Text>
        </Pressable>
        {showEditorLicense ? <Text style={styles.bodyText}>{webviewLicenses.text}{'\n\n'}{offlineLicenses.text}</Text> : null}
        <Pressable onPress={() => setShowFontLicenses((value) => !value)} accessibilityRole="button"
          accessibilityState={{ expanded: showFontLicenses }} style={styles.link}>
          <Text style={styles.linkText}>{showFontLicenses ? messages.hideFontLicenses : messages.showFontLicenses}</Text>
        </Pressable>
        {showFontLicenses ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>{messages.dyslexicLicense}</Text>
            <Text style={styles.bodyText}>{dyslexicLicense.text}</Text>
            <Text style={styles.sectionTitle}>{messages.fontLicense}</Text>
            <Text style={styles.bodyText}>{fontLicense.text}</Text>
            <Text style={styles.sectionTitle}>{messages.kalamLicense}</Text>
            <Text style={styles.bodyText}>{kalamLicense.text}</Text>
          </View>
        ) : null}
        {linkError ? <Text accessibilityRole="alert" style={styles.noticeText}>{messages.linkError}</Text> : null}
      </View>
    </>
  ) : null;
  const navigationItems = [
    { id: 'steps', label: messages.navSteps, icon: '👣' },
    { id: 'groups', label: messages.navGroups, icon: '👥' },
    { id: 'messages', label: messages.navMessages, icon: '💬' },
    { id: 'calendar', label: messages.navCalendar, icon: '🗓' },
    { id: 'account', label: messages.navAccount, icon: '👤' },
  ] as const;

  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
    <NotificationProvider value={notificationSettings}>
    <SongSettingsProvider value={songSettings}>
    <VideoConsentProvider>
    <PrivateReplyNavigation.Provider value={sessionToken ? openPrivateReply : null}>
    <ReadableFontContext.Provider value={useDyslexic && dyslexicLoaded}>
    <SafeAreaView style={styles.safeArea}>
    <KeyboardAwareView style={styles.keyboardArea}>
      <StatusBar style="light" />
      <OfflineNotice language={language} token={sessionToken} />
      {sessionToken && activityError ? <Pressable accessibilityRole="button"
        onPress={() => setActivityAttempt((value) => value + 1)} style={styles.notificationError}>
        <Text accessibilityRole="alert" style={styles.notificationErrorText}>{activityError === 'server'
          ? (language === 'nl' ? 'De appserver ondersteunt activiteitsregistratie nog niet. Werk de server bij en probeer opnieuw.'
            : 'The app server does not yet support activity recording. Update the server and try again.')
          : (language === 'nl' ? 'Je activiteit kon niet worden geregistreerd. Tik om opnieuw te proberen.'
            : 'Your activity could not be recorded. Tap to retry.')}</Text>
      </Pressable> : null}
      {sessionToken && notificationSettings.error ? <Pressable accessibilityRole="button"
        onPress={notificationSettings.refresh} style={styles.notificationError}>
        <Text accessibilityRole="alert" style={styles.notificationErrorText}>
          {language === 'nl' ? 'Meldingsinstellingen konden niet worden bijgewerkt. Tik om opnieuw te proberen.' :
            'Notification settings could not be refreshed. Tap to retry.'}
        </Text>
      </Pressable> : null}
      {sessionToken && unreadMessagesError ? <Text accessibilityRole="alert" style={styles.notificationErrorText}>
        {language === 'nl' ? 'Berichtmeldingen konden niet worden bijgewerkt.' : 'Message notifications could not be refreshed.'}
      </Text> : null}
      {sessionToken && calendar.error ? <Pressable accessibilityRole="button"
        onPress={calendar.refresh} style={styles.notificationError}>
        <Text accessibilityRole="alert" style={styles.notificationErrorText}>{language === 'nl'
          ? 'De agenda kon niet worden bijgewerkt. Tik om opnieuw te proberen.'
          : 'The calendar could not be refreshed. Tap to retry.'}</Text>
      </Pressable> : null}
      {sessionToken && stepNotices.error ? <Pressable accessibilityRole="button" onPress={stepNotices.retry} style={styles.notificationError}>
        <Text accessibilityRole="alert" style={styles.notificationErrorText}>{messages.stepNoticeError}</Text>
      </Pressable> : null}
      <FeedbackDialog language={language} message={settingsError ? messages.settingsError : linkError ? messages.linkError : ''}
        onClose={() => { setSettingsError(false); setLinkError(false); }} />
      <FeedbackDialog language={language}
        message={foreground && welcome && !settingsError && !linkError
          ? `${(welcome.group.goal.trim() ? messages.welcomeGoal : messages.welcome)
            .replace('{name}', welcome.group.name).replace('{goal}', welcome.group.goal.trim().length > 160
              ? `${welcome.group.goal.trim().slice(0, 157)}…` : welcome.group.goal.trim())}${welcomeError ? `\n\n${messages.welcomeError}` : ''}` : ''}
        onClose={() => void acknowledgeWelcome()} />
      <FlatList
        style={[styles.page, (selectedStep || section !== 'steps') && styles.hidden]}
        automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled"
        onLayout={(event) => {
          const width = event.nativeEvent.layout.width;
          if (width > 0 && section === 'steps' && !selectedStep) setPageWidth(width);
        }}
        contentContainerStyle={styles.content}
        data={error ? [] : searchSteps(steps, query)}
        extraData={{ selected, failedImages, visibleGroupStatus }}
        keyExtractor={(item) => String(item.id)}
        ListHeaderComponent={(
          <View style={styles.header}>
            {brand}
            {section === 'steps' ? settingsPanels : null}
            <View style={styles.intro}>
              <Text style={styles.eyebrow}>{messages.scripture}</Text>
              <Text style={styles.scriptureText}>{messages.scriptureText}</Text>
              <Text style={styles.heading} accessibilityRole="header">{messages.heading}</Text>
              <Text style={styles.introText}>{messages.intro}</Text>
            </View>
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder={messages.search}
              accessibilityLabel={messages.search}
              placeholderTextColor={theme.muted}
              style={styles.search}
            />
            {groupStatusLoading ? <ActivityIndicator accessibilityLabel={messages.groupProgressLoading} color={theme.goldDark} /> : null}
            {visibleGroupStatus?.group ? (
              <Text style={styles.groupProgress}>{messages.groupProgress.replace('{group}', visibleGroupStatus.group.name)}</Text>
            ) : null}
            {groupStatusError ? (
              <View style={styles.notice}>
                <Text accessibilityRole="alert" style={styles.noticeText}>{messages.groupProgressError}</Text>
                <Pressable onPress={() => setGroupStatusAttempt((value) => value + 1)} accessibilityRole="button">
                  <Text style={styles.retry}>{messages.retry}</Text>
                </Pressable>
              </View>
            ) : null}
            {loading ? <ActivityIndicator accessibilityLabel={messages.loading} color={theme.goldDark} /> : null}
            {error ? (
              <View style={styles.notice}>
                <Text accessibilityRole="alert" style={styles.noticeText}>{messages[error]}</Text>
                <Pressable onPress={() => setAttempt((value) => value + 1)} accessibilityRole="button">
                  <Text style={styles.retry}>{messages.retry}</Text>
                </Pressable>
              </View>
            ) : null}
          </View>
        )}
        ListEmptyComponent={!loading && !error ? (
          <Text style={styles.introText}>{query.trim() ? messages.noResults : messages.empty}</Text>
        ) : undefined}
        renderItem={({ item }) => {
          const status = visibleGroupStatus?.steps[item.id];
          const label = status === 'active' ? messages.openActiveStep : status === 'completed'
            ? messages.openCompletedStep : null;
          return (
            <View style={[styles.card, status === 'active' && styles.cardActive]}>
              <Pressable
                onPress={() => openStep(item.id)}
                accessibilityRole="button"
                accessibilityLabel={label ? label.replace('{id}', String(item.id)).replace('{title}', item.title)
                  : `${messages.expand} ${item.id}: ${item.title}`}
                style={({ pressed }) => [pressed && styles.pressed]}
              >
                <View style={styles.cardImage}>
                  {item.drawing && !failedImages.includes(item.id) ? (
                    <Image source={{ uri: item.drawing.url }} resizeMode="cover" accessible={false}
                      style={[styles.cardImageContent, status === 'completed' && styles.completedImage]}
                      onError={() => setFailedImages((ids) => ids.includes(item.id) ? ids : [...ids, item.id])} />
                  ) : null}
                  <View style={styles.cardHeader}>
                    <View style={styles.cardTitleWrap}>
                      <Text style={[styles.cardTitle, fontsLoaded && styles.cardTitleFont]}>{item.title}</Text>
                      {item.fallback ? <Text style={styles.fallback}>{messages.fallback}</Text> : null}
                    </View>
                  </View>
                  <View style={[styles.badge, styles.number]}><Text brand style={styles.badgeText}>{item.id}</Text></View>
                  <View style={[styles.badge, styles.chevron]}><Text brand style={styles.plusText}>+</Text></View>
                  {status ? <Text style={[styles.statusLabel, status === 'active' ? styles.activeLabel : styles.completedLabel]}>
                    {status === 'active' ? messages.stepActive : messages.stepCompleted}
                  </Text> : null}
                  {status === 'completed' ? (
                    <View style={styles.completedBadge} accessible={false}><Text brand style={styles.completedTick}>✓</Text></View>
                  ) : null}
                  {item.drawing && failedImages.includes(item.id) ? (
                    <Text style={[styles.credit, status && styles.creditWithStatus]}>{messages.illustrationUnavailable}</Text>
                  ) : null}
                </View>
              </Pressable>
            </View>
          );
        }}
      />
      <ScrollView ref={groupsScroll} style={[styles.page, (selectedStep || section === 'steps') && styles.hidden]}
        keyboardShouldPersistTaps="handled"
        onLayout={(event) => {
          const width = event.nativeEvent.layout.width;
          if (width > 0 && section !== 'steps' && !selectedStep) setPageWidth(width);
        }}
        contentContainerStyle={styles.content} onScroll={(event) => { groupsScrollY.current = event.nativeEvent.contentOffset.y; }}
        scrollEventThrottle={16}>
        {brand}
        {showSettings && section !== 'steps' ? <View style={styles.header}>{settingsPanels}</View> : null}
        <AccountPanel language={language} steps={steps} onOpenSnapshot={openSnapshot} onGroupDrawingChange={setGroupDrawing}
          replyRequest={privateReply?.token === sessionToken ? privateReply : null} onReplyHandled={privateReplyHandled}
          section={section} groupVisible={section === 'groups' && !selectedStep && foreground && !settingsError && !linkError}
          messagesVisible={section === 'messages' && !selectedStep && foreground && !settingsError && !linkError}
          onNavigate={navigate} onStatusChange={updateAccountStatus} onMessagesStatusChange={updateMessagesStatus}
          onSessionChange={updateSession} onAvatarChange={setAccountAvatar} onRevealMessageThread={revealMessageThread}
          onMeasureMessageScreen={measureMessageScreen} stepNotices={stepNotices.value}
          onReadStepNotices={stepNotices.markRead} onRefreshStepNotices={stepNotices.retry} requestJump={requestJump}
          onNavigationLoaded={updateGroupNavigation} welcomeRevision={welcomeRevision} welcomeGroup={welcomeGroup} />
        {section === 'calendar' && sessionToken && !selectedStep ? <CalendarPanel key={`${sessionToken}:${offline.dataRevision}`} token={sessionToken}
          language={language} steps={steps} data={calendar.data} error={calendar.error} refresh={calendar.refresh} /> : null}
      </ScrollView>
      {waitingForResolution || resolved?.error ? (
        <View style={[styles.page, styles.content]}>
          {waitingForResolution ? <ActivityIndicator accessibilityLabel={messages.resolvingStep} color={theme.goldDark} /> : (
            <View style={styles.notice}>
              <Text accessibilityRole="alert" style={styles.noticeText}>{messages.resolutionError}</Text>
              <Pressable accessibilityRole="button" onPress={() => setResolutionAttempt((value) => value + 1)}>
                <Text style={styles.retry}>{messages.retry}</Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={goHome}><Text style={styles.retry}>{messages.backToSteps}</Text></Pressable>
            </View>
          )}
        </View>
      ) : selectedStep ? (
        <StepDetail key={`${selectedStep.id}:${offline.dataRevision}`} step={selectedStep} language={language} bible={bible}
          toolbarImagesLocal={toolbarImagesLocal}
          bibleCredit={`${bibleNames[bible]} — ${bibleCredits[bible]}`}
          fontsLoaded={fontsLoaded} linkError={linkError} onHome={goHome} openLink={openLink}
          settingsReady={settingsReady} settingsError={settingsError} onChooseBible={chooseBible}
          kjvAvailable={activeSnapshot ? false : kjvAvailable}
          kjvError={kjvPassagesError || !!activeSnapshot}
          kjvPassages={foreground && !activeSnapshot && kjvPassages?.stepId === selectedStep.id ? kjvPassages.passages : null}
          preparation={activeContext}
          accountToken={sessionToken}
          groupDrawing={stepGroupDrawing}
          contextNotice={resolved && !resolved.treatment ? resolved.groupId === null ? messages.groupNeeded : messages.stepNotInGroup : undefined}
          contextActionLabel={messages.openGroups} onContextAction={() => navigate('groups')} />
      ) : null}
      <View style={[styles.bottomBar, keyboardVisible && (section === 'messages' || section === 'groups') && styles.hidden]}>
        {navigationItems.map((item) => {
          const disabled = (item.id === 'messages' || item.id === 'calendar') && !signedIn;
          const active = selectedStep ? item.id === 'steps' : item.id === section;
          const requestCount = item.id === 'groups' && signedIn && notificationSettings.values?.membership_requests
            ? pendingRequests ?? 0 : 0;
          const stepCount = signedIn && notificationSettings.values?.group_steps && stepNotices.value
            ? item.id === 'groups' ? stepNotices.value.groups.reduce((sum, group) => sum + group.unread, 0)
              : item.id === 'steps' ? stepNotices.value.groups.find((group) => group.id === stepNotices.value?.last_group_id)?.unread ?? 0 : 0
            : 0;
          const welcomeCount = item.id === 'groups' && signedIn ? welcomes.length : 0;
          const calendarCount = item.id === 'calendar' && signedIn && notificationSettings.values?.calendar ? calendar.unread : 0;
          const calendarPollCount = item.id === 'calendar' && signedIn && notificationSettings.values?.calendar ? calendar.pollAttention ?? 0 : 0;
          const badgeCount = item.id === 'messages' && signedIn ? unreadMessages : requestCount + stepCount + welcomeCount + calendarCount;
          const badge = (badgeCount !== null && badgeCount > 0) || calendarPollCount > 0;
          const image = item.id === 'steps' ? selectedStep?.drawing?.url : item.id === 'groups' ? groupDrawing?.url : null;
          return (
            <Pressable key={item.id} accessibilityRole="tab"
              accessibilityLabel={`${item.label}${disabled ? ` (${language === 'nl' ? 'Inloggen vereist' : 'Sign in required'})` : ''}${badge
                ? `, ${item.id === 'messages' ? badgeCount === 1 ? messages.unreadOne : messages.unreadMany.replace('{count}', String(badgeCount))
                  : item.id === 'calendar' ? [
                    calendarCount ? `${calendarCount} ${language === 'nl'
                      ? calendarCount === 1 ? 'agenda-update' : 'agenda-updates'
                      : calendarCount === 1 ? 'calendar update' : 'calendar updates'}` : '',
                    calendarPollCount ? `${calendarPollCount} ${language === 'nl'
                      ? calendarPollCount === 1 ? 'open datumprikker' : 'open datumprikkers'
                      : calendarPollCount === 1 ? 'open date poll' : 'open date polls'}` : '',
                  ].filter(Boolean).join(', ')
                  : [requestCount ? requestCount === 1 ? messages.pendingOne : messages.pendingMany.replace('{count}', String(requestCount)) : '',
                    stepCount ? stepCount === 1 ? messages.stepNoticeOne : messages.stepNoticeMany.replace('{count}', String(stepCount)) : '',
                    welcomeCount ? welcomeCount === 1 ? messages.welcomeNoticeOne
                      : messages.welcomeNoticeMany.replace('{count}', String(welcomeCount)) : '']
                    .filter(Boolean).join(', ')}` : ''}`}
              accessibilityState={{ selected: active, disabled }} disabled={disabled}
              onPress={() => {
                if (item.id === 'steps' || item.id === 'groups' || item.id === 'messages' || item.id === 'calendar' || item.id === 'account') {
                  if (item.id === 'groups' && requestCount > 0) setRequestJump((value) => value + 1);
                  navigate(item.id);
                }
              }}
              style={[styles.navItem, active && styles.navActive, disabled && styles.navDisabled]}>
              <View>
                {item.id === 'account' && signedIn && accountAvatar ? (
                  <Avatar name={accountAvatar.name} data={accountAvatar.appearance} size={28} />
                ) : image && !failedNavImages.includes(image) ? (
                  <Image source={{ uri: image }} style={styles.navImage} resizeMode="cover" accessible={false}
                    onError={() => {
                      console.warn('Navigation illustration could not be loaded');
                      setFailedNavImages((urls) => urls.includes(image) ? urls : [...urls, image]);
                    }} />
                ) : <Text brand style={styles.navIcon} accessible={false} allowFontScaling={false}>{item.icon}</Text>}
                {badge ? <Text brand style={styles.navBadge} accessible={false}>{badgeCount || '•'}</Text> : null}
              </View>
              <Text style={[styles.navText, active && styles.navTextActive]}>{item.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </KeyboardAwareView>
    </SafeAreaView>
    </ReadableFontContext.Provider>
    </PrivateReplyNavigation.Provider>
    </VideoConsentProvider>
    </SongSettingsProvider>
    </NotificationProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  choice: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48 },
  choiceLabel: { flex: 1 },
  safeArea: { flex: 1, backgroundColor: theme.charcoal },
  keyboardArea: { flex: 1 },
  notificationError: { padding: 8, backgroundColor: theme.surface },
  notificationErrorText: { color: theme.error },
  brand: { backgroundColor: theme.charcoal, paddingHorizontal: 20, paddingVertical: 14, alignSelf: 'center',
    marginTop: -18, marginBottom: 18, flexDirection: 'row', alignItems: 'center', gap: 12 },
  brandLogo: { width: 52, height: 52 },
  brandText: { flex: 1, minWidth: 0 },
  brandFit: { width: '100%' },
  brandTitle: { color: theme.surface, fontSize: 26, fontWeight: '700' },
  brandFont: { fontFamily: 'GreatVibes', fontSize: 36, fontWeight: '400' },
  fontError: { color: theme.surface, marginTop: 6 },
  tagline: { color: theme.gold, fontSize: 10, letterSpacing: 1, marginTop: 2 },
  bottomBar: { flexDirection: 'row', backgroundColor: theme.surface, borderTopColor: theme.line, borderTopWidth: 1, paddingBottom: 4 },
  navItem: { flex: 1, minHeight: 62, paddingVertical: 4, alignItems: 'center', justifyContent: 'center', gap: 1 },
  navActive: { backgroundColor: theme.softGold, borderTopWidth: 2, borderTopColor: theme.goldDark },
  navDisabled: { opacity: 0.4 },
  navIcon: { fontSize: 23, textAlign: 'center' },
  navImage: { width: 30, height: 30, borderRadius: 15 },
  navBadge: { position: 'absolute', top: -4, right: -14, minWidth: 19, overflow: 'hidden', textAlign: 'center',
    borderRadius: 10, color: theme.surface, backgroundColor: theme.error, fontSize: 11, fontWeight: '700', paddingHorizontal: 3 },
  navText: { color: theme.muted, fontSize: 10, textAlign: 'center', letterSpacing: 1 },
  navTextActive: { color: theme.goldDark },
  page: { flex: 1, backgroundColor: theme.background },
  hidden: { display: 'none' },
  content: { padding: 18, paddingBottom: 36, width: '100%', maxWidth: 850, alignSelf: 'center' },
  header: { gap: 18, marginBottom: 16 },
  settingsButton: { width: 44, height: 44, borderRadius: 10,
    alignItems: 'center', justifyContent: 'center', alignSelf: 'center' },
  sliders: { width: 20, gap: 5 },
  sliderLine: { height: 2, backgroundColor: theme.gold },
  sliderDot: { position: 'absolute', top: -2, width: 6, height: 6, borderRadius: 3,
    backgroundColor: theme.gold },
  intro: { alignItems: 'center', paddingHorizontal: 8, paddingTop: 14, gap: 7 },
  eyebrow: { color: theme.goldDark, fontSize: 12, fontWeight: '700', letterSpacing: 2 },
  scriptureText: { color: theme.heading, fontSize: 18, lineHeight: 26, textAlign: 'center' },
  heading: { color: theme.heading, fontSize: 26, fontWeight: '700', textAlign: 'center' },
  introText: { color: theme.muted, fontSize: 16, lineHeight: 24, textAlign: 'center' },
  search: { backgroundColor: theme.surface, borderColor: theme.line, borderWidth: 1, borderRadius: 8, padding: 14, color: theme.ink, fontSize: 16 },
  groupProgress: { color: theme.heading, fontSize: 14, fontWeight: '600', textAlign: 'center' },
  notice: { backgroundColor: theme.softGold, borderColor: theme.line, borderWidth: 1, borderRadius: 8, padding: 14 },
  noticeText: { color: theme.error, lineHeight: 21 },
  retry: { color: theme.goldDark, letterSpacing: 1, paddingVertical: 10 },
  card: { width: '100%', maxWidth: 450, alignSelf: 'center', backgroundColor: theme.surface, borderRadius: 10, borderColor: theme.line, borderWidth: 1, marginBottom: 14, overflow: 'hidden' },
  cardActive: { borderWidth: 3, borderColor: theme.goldDark },
  cardImage: { width: '100%', aspectRatio: 620 / 877, justifyContent: 'center', backgroundColor: theme.charcoal },
  cardImageContent: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, width: '100%', height: '100%' },
  completedImage: { opacity: 0.7, filter: Platform.OS === 'web' ? 'grayscale(100%)' : [{ grayscale: 1 }] },
  cardHeader: { alignItems: 'stretch', padding: 24 },
  badge: { position: 'absolute', top: 16, width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.6)', alignItems: 'center', justifyContent: 'center' },
  number: { left: 16 },
  badgeText: { color: theme.heading, fontSize: 20, fontWeight: '700', textAlign: 'center' },
  cardTitleWrap: { backgroundColor: 'rgba(255,255,255,0.6)', borderRadius: 5, padding: 10 },
  cardTitle: { color: theme.heading, fontSize: 16.5, fontWeight: '600', lineHeight: 22.5, textAlign: 'center', fontFamily: 'serif' },
  cardTitleFont: { fontFamily: 'Kalam', fontSize: 22.5, fontWeight: '400', lineHeight: 30 },
  fallback: { color: theme.muted, fontSize: 13, textAlign: 'center' },
  chevron: { right: 16 },
  plusText: { color: theme.heading, fontSize: 26, textAlign: 'center' },
  credit: { position: 'absolute', bottom: 0, right: 0, color: theme.surface, backgroundColor: theme.charcoal, paddingHorizontal: 7, paddingVertical: 3, fontSize: 12 },
  creditWithStatus: { bottom: 58 },
  statusLabel: { position: 'absolute', bottom: 16, left: 16, overflow: 'hidden', borderRadius: 6,
    paddingVertical: 6, paddingHorizontal: 10, fontSize: 14, fontWeight: '700' },
  activeLabel: { backgroundColor: theme.goldDark, color: theme.surface },
  completedLabel: { backgroundColor: 'rgba(255,255,255,0.9)', color: '#245b36' },
  completedBadge: { position: 'absolute', bottom: 16, right: 16, width: 44, height: 44,
    borderRadius: 22, backgroundColor: '#287440', alignItems: 'center', justifyContent: 'center' },
  completedTick: { color: theme.surface, fontSize: 26, fontWeight: '700', textAlign: 'center' },
  pressed: { opacity: 0.7 },
  section: { gap: 7 },
  settingsPanel: { padding: 16, borderRadius: 12, borderWidth: 1, borderLeftWidth: 3,
    borderColor: theme.line, borderLeftColor: theme.gold, backgroundColor: theme.softGold },
  informationPanel: { borderLeftColor: theme.line, backgroundColor: theme.surface },
  panelTitle: { fontSize: 18 },
  sectionTitle: { color: theme.heading, fontSize: 16, fontWeight: '700' },
  bodyText: { color: theme.ink, fontSize: 15, lineHeight: 23 },
  link: { minHeight: 36, justifyContent: 'center' },
  linkText: { color: theme.goldDark, fontSize: 15, letterSpacing: 1, textDecorationLine: 'underline' },
});
