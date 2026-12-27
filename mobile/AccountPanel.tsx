import { useEffect, useRef, useState } from 'react';
import { AppState, Linking, Platform, Pressable, StyleSheet, View } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import type { Language, Step } from './catalog';
import GroupPanel from './GroupPanel';
import { groupRequest, invitationToken, parseGroupNavigation } from './groups';
import type { GroupDrawing, GroupNavigation, GroupStepNotices } from './groups';
import FeedbackDialog from './FeedbackDialog';
import { Text, TextInput } from './ReadableText';
import { theme } from './theme';
import { NotificationSettings } from './notifications';
import { SongSettings } from './SongSettings';
import { VideoConsentSettings } from './VideoConsent';
import PrivacySettings from './PrivacySettings';
import MessagesPanel from './MessagesPanel';
import type { PrivateReplyRequest } from './PrivateReplyNavigation';
import { parseConversationList } from './conversations';
import { parsePrivateConversations } from './privateChatData';
import { useNotificationSettings } from './notifications';
import Avatar, { parseAppearance } from './Avatar';
import type { AccountAppearance } from './Avatar';
import AvatarSettings from './AvatarSettings';
import TermsAgreement from './TermsAgreement';
import ContactSettings from './ContactSettings';
import type { TermsConsent } from './termsData';
import { parseTerms } from './termsData';
import { apiBase, apiRequest, GroupRequestError, NetworkUnavailableError, offlineClient } from './offline';
import { useOffline } from './useOffline';
import AccountSafety from './AccountSafety';
import PrivacyAdministration from './PrivacyAdministration';
import PersonalExport, { cleanupPreviousExports } from './PersonalExport';

type Props = {
  language: Language;
  steps: Step[];
  onOpenSnapshot: (step: Record<Language, Step>, context: { token: string; groupId: number; treatmentId: number }) => void;
  onGroupDrawingChange: (drawing: GroupDrawing | null) => void;
  section: 'steps' | 'groups' | 'messages' | 'calendar' | 'account';
  groupVisible: boolean;
  messagesVisible: boolean;
  onNavigate: (section: 'steps' | 'groups' | 'messages' | 'account') => void;
  onStatusChange: (signedIn: boolean, pending: number | null) => void;
  onMessagesStatusChange: (count: number | null, error: boolean) => void;
  onSessionChange: (token: string | null, ready: boolean) => void;
  onAvatarChange: (value: { name: string; appearance: AccountAppearance } | null) => void;
  onRevealMessageThread: (y: number, alignment?: 'bottom') => void;
  onMeasureMessageScreen: (callback: (top: number, bottom: number) => void) => void;
  stepNotices: GroupStepNotices | null;
  onReadStepNotices: (groupId: number, stepId?: number, through?: number) => Promise<void>;
  onRefreshStepNotices: () => void;
  requestJump: number;
  onNavigationLoaded: (token: string, navigation: GroupNavigation) => void;
  welcomeRevision: number;
  welcomeGroup: { noticeId: number; groupId: number } | null;
  replyRequest: PrivateReplyRequest | null; onReplyHandled: (request: PrivateReplyRequest) => void;
};
type Mode = 'login' | 'register' | 'forgot' | 'resend' | 'link';
type Link = { action: 'verify' | 'reset'; uid: string; token: string };
type Session = { token: string; userId: number | null };
type Profile = { name: string; email: string; phone: string };
type Message = '' | 'storageError' | 'error' | 'confirmed' | 'reset' | 'sent' | 'registered' | 'connectionError' | 'nameRequired' | 'profileSaveError' | 'termsRequired' | 'humanRequired' | 'localLogout' | 'deleted' | 'deletedPending';
type RegistrationChallenge = { id: string; left: number; right: number };

const storageKey = 'walkasjesus-session';
const messages = {
  en: {
    account: 'Your account', name: 'Name', email: 'Email', password: 'Password', newPassword: 'New password',
    login: 'Sign in', register: 'New account', forgot: 'Forgot password', resend: 'Resend confirmation',
    loginDescription: 'Sign in to prepare and walk together.',
    registerDescription: 'Create an account with your name, email address and a password of at least 8 characters. Confirm your email within one hour.',
    forgotDescription: 'Enter your email address to receive a password reset link.',
    resendDescription: 'Enter your email address to receive another confirmation link.',
    linkDescription: 'Paste the link from your confirmation or password reset email.',
    link: 'Enter confirmation link', linkLabel: 'Paste the confirmation or password reset link',
    send: 'Send', confirm: 'Continue', logout: 'Sign out', signedIn: 'Signed in',
    sent: 'If the account is eligible, an email has been sent.',
    registered: 'A confirmation link has been sent to {email}',
    onboarding: 'Welcome! You can create a new group or ask to join an existing group.',
    onboardingError: 'The welcome could not be loaded or saved. Press OK to try again.',
    devMail: 'Development: the email appears in the app backend log.',
    confirmed: 'Your email is confirmed. You can now sign in.',
    reset: 'Your password has been changed. You can now sign in.',
    error: 'Could not complete the request. Check the information and try again.',
    connectionError: 'Could not reach the app server. Check your connection and try again.',
    storageError: 'Secure session storage is unavailable. Please try again.',
    localLogout: 'Signed out on this device. Server-side sign-out could not be confirmed. When connected, sign in and out again, or reset your password.',
    deleted: 'Your app account has been deleted.',
    deletedPending: 'Your app account has been deleted. Website submitter-name cleanup remains queued for the app administrator.',
    navigationError: 'Group notifications could not be refreshed. Please try again.',
    nameRequired: 'Enter your name.',
    termsRequired: 'Read and accept the draft terms of use before creating your account.',
    humanRequired: 'Answer the verification question before creating your account.',
    humanQuestion: 'Human verification: what is {left} plus {right}?',
    humanError: 'The verification question could not be loaded. Try again.',
    noName: 'No name added yet.',
    editName: 'Edit name', addName: 'Add name', saveName: 'Save name', cancel: 'Cancel',
    profileLoading: 'Loading account details…',
    profileError: 'Could not load your account details. Please try again.',
    profileSaveError: 'Could not save your name. Please try again.',
    avatarError: 'Could not load your avatar. Please try again.',
    retry: 'Try again',
    invitationLogin: 'Sign in to use your group invitation.',
    waiting: 'Working…',
  },
  nl: {
    account: 'Je account', name: 'Naam', email: 'E-mailadres', password: 'Wachtwoord', newPassword: 'Nieuw wachtwoord',
    login: 'Inloggen', register: 'Nieuw account', forgot: 'Wachtwoord vergeten', resend: 'Bevestiging opnieuw sturen',
    loginDescription: 'Log in om je samen voor te bereiden en samen op weg te gaan.',
    registerDescription: 'Maak een account met je naam, e-mailadres en een wachtwoord van minimaal 8 tekens. Bevestig je e-mailadres binnen één uur.',
    forgotDescription: 'Vul je e-mailadres in om een link voor wachtwoordherstel te ontvangen.',
    resendDescription: 'Vul je e-mailadres in om opnieuw een bevestigingslink te ontvangen.',
    linkDescription: 'Plak de link uit je bevestigingsmail of wachtwoordherstelmail.',
    link: 'Bevestigingslink invoeren', linkLabel: 'Plak de bevestigingslink of wachtwoordherstellink',
    send: 'Versturen', confirm: 'Doorgaan', logout: 'Uitloggen', signedIn: 'Ingelogd',
    sent: 'Als het account hiervoor in aanmerking komt, is een e-mail verstuurd.',
    registered: 'Er is een bevestigingslink gestuurd naar {email}',
    onboarding: 'Welkom! Je kunt een nieuwe groep aanmaken of vragen om je bij een bestaande groep te voegen.',
    onboardingError: 'Het welkom kon niet worden geladen of opgeslagen. Druk op OK om het opnieuw te proberen.',
    devMail: 'Ontwikkelomgeving: de e-mail staat in het log van de appbackend.',
    confirmed: 'Je e-mailadres is bevestigd. Je kunt nu inloggen.',
    reset: 'Je wachtwoord is gewijzigd. Je kunt nu inloggen.',
    error: 'De aanvraag is niet gelukt. Controleer de gegevens en probeer opnieuw.',
    connectionError: 'De appserver is niet bereikbaar. Controleer je verbinding en probeer opnieuw.',
    storageError: 'Beveiligde sessieopslag is niet beschikbaar. Probeer het opnieuw.',
    localLogout: 'Uitgelogd op dit apparaat. Uitloggen op de server kon niet worden bevestigd. Log met verbinding opnieuw in en uit, of herstel je wachtwoord.',
    deleted: 'Je appaccount is verwijderd.',
    deletedPending: 'Je appaccount is verwijderd. Het wissen van indienersnamen op de website staat nog bij de appbeheerder in de wachtrij.',
    navigationError: 'Groepsmeldingen konden niet worden bijgewerkt. Probeer opnieuw.',
    nameRequired: 'Vul je naam in.',
    termsRequired: 'Lees de conceptgebruiksvoorwaarden en ga akkoord voordat je een account aanmaakt.',
    humanRequired: 'Beantwoord de controlevraag voordat je een account aanmaakt.',
    humanQuestion: 'Menscontrole: hoeveel is {left} plus {right}?',
    humanError: 'De controlevraag kon niet worden geladen. Probeer opnieuw.',
    noName: 'Nog geen naam ingevuld.',
    editName: 'Naam wijzigen', addName: 'Naam toevoegen', saveName: 'Naam opslaan', cancel: 'Annuleren',
    profileLoading: 'Accountgegevens laden…',
    profileError: 'Je accountgegevens konden niet worden geladen. Probeer opnieuw.',
    profileSaveError: 'Je naam kon niet worden opgeslagen. Probeer opnieuw.',
    avatarError: 'Je avatar kon niet worden geladen. Probeer opnieuw.',
    retry: 'Opnieuw proberen',
    invitationLogin: 'Log in om je groepsuitnodiging te gebruiken.',
    waiting: 'Bezig…',
  },
} as const;

class ConnectionError extends Error {}
class AccountRequestError extends Error {
  constructor(readonly status: number) {
    super(`Account request failed: ${status}`);
  }
}

function parseLink(value: string): Link | null {
  const base = process.env.EXPO_PUBLIC_API_URL;
  if (base) {
    try {
      const url = new URL(value.trim());
      if (url.origin === new URL(base).origin && url.pathname === '/account/confirm/') {
        const params = new URLSearchParams(url.hash.slice(1));
        const uid = params.get('uid'), token = params.get('token');
        return uid && token ? { action: 'verify', uid, token } : null;
      }
    } catch (error) {
      if (!(error instanceof TypeError)) throw error;
    }
  }
  const match = /^walkasjesus:\/\/(verify|reset)\?([^#]+)$/.exec(value.trim());
  if (!match || /%(?![0-9a-f]{2})/i.test(match[2]) || match[2].split('&').some((part) => !part.includes('='))) {
    return null;
  }
  try {
    const params = new URLSearchParams(match[2]);
    const uid = params.get('uid');
    const token = params.get('token');
    if (!uid || !token) return null;
    return { action: match[1] === 'verify' ? 'verify' : 'reset', uid, token };
  } catch (error) {
    if (error instanceof URIError) return null;
    throw error;
  }
}

async function request(path: string, data: object | null, language: string, token?: string, method: 'GET' | 'POST' | 'PATCH' = 'POST'): Promise<unknown> {
  if (token && path === 'profile') {
    try { return await apiRequest(token, 'accounts/profile/', method, data ?? undefined,
      { language, cacheResponse: method === 'PATCH', validate: parseProfile }); }
    catch (error) {
      if (error instanceof GroupRequestError) throw new AccountRequestError(error.status);
      if (error instanceof NetworkUnavailableError) throw new ConnectionError('App server unavailable');
      throw error;
    }
  }
  const base = process.env.EXPO_PUBLIC_API_URL;
  if (!base) throw new Error('API URL missing');
  let response: Response;
  try {
    response = await fetch(`${base.replace(/\/$/, '')}/api/v1/accounts/${path}/`, {
      credentials: 'omit', cache: 'no-store',
      method,
      headers: {
        'Content-Type': 'application/json',
        'Accept-Language': language,
        ...(token ? { Authorization: `Token ${token}` } : {}),
      },
      ...(data === null ? {} : { body: JSON.stringify(data) }),
    });
  } catch (error) {
    if (error instanceof TypeError) throw new ConnectionError('App server unavailable');
    throw error;
  }
  if (!response.ok) throw new AccountRequestError(response.status);
  return response.status === 204 ? null : response.json();
}

function parseProfile(value: unknown): Profile {
  if (!value || typeof value !== 'object' || !('name' in value) || typeof value.name !== 'string' ||
      !('email' in value) || typeof value.email !== 'string' || !value.email || !('phone' in value) || typeof value.phone !== 'string') {
    throw new Error('Invalid account profile');
  }
  return { name: value.name, email: value.email, phone: value.phone };
}

function storedSession(value: string): Session {
  if (!value.startsWith('{')) return { token: value, userId: null };
  const parsed: unknown = JSON.parse(value);
  if (!parsed || typeof parsed !== 'object' || !('token' in parsed) || typeof parsed.token !== 'string' ||
      !('userId' in parsed) || typeof parsed.userId !== 'number' || !Number.isInteger(parsed.userId) || parsed.userId < 1) {
    throw new Error('Invalid stored session');
  }
  return { token: parsed.token, userId: parsed.userId };
}

export default function AccountPanel({ language, steps, onOpenSnapshot, onGroupDrawingChange, section, groupVisible, messagesVisible,
  onNavigate, onStatusChange, onMessagesStatusChange, onSessionChange, onAvatarChange, onRevealMessageThread, onMeasureMessageScreen,
  stepNotices, onReadStepNotices, onRefreshStepNotices, requestJump, onNavigationLoaded, welcomeRevision, welcomeGroup,
  replyRequest, onReplyHandled }: Props) {
  const t = messages[language];
  const offline = useOffline();
  useEffect(() => {
    try { cleanupPreviousExports(); }
    catch (error) { console.warn('Previous temporary exports could not be removed.', error); }
  }, []);
  const { values: notificationPreferences } = useNotificationSettings();
  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [linkText, setLinkText] = useState('');
  const [pendingSession, setSession] = useState<Session | null>(null);
  const pendingToken = useRef<string | null>(null);
  pendingToken.current = pendingSession?.token ?? null;
  const [acceptedToken, setAcceptedToken] = useState<string | null>(null);
  const [registrationTerms, setRegistrationTerms] = useState<TermsConsent | null>(null);
  const [challenge, setChallenge] = useState<RegistrationChallenge | null>(null);
  const [challengeAnswer, setChallengeAnswer] = useState('');
  const [challengeError, setChallengeError] = useState(false);
  const [challengeAttempt, setChallengeAttempt] = useState(0);
  const session = pendingSession?.token === acceptedToken ? pendingSession : null;
  const [sessionReady, setSessionReady] = useState(Platform.OS === 'web');
  const [incomingInvitation, setIncomingInvitation] = useState<string | null>(null);
  const [message, setMessage] = useState<Message>('');
  const [registrationEmail, setRegistrationEmail] = useState('');
  const [onboarding, setOnboarding] = useState<{ token: string; status: 'pending' | 'error' } | null>(null);
  const [onboardingAttempt, setOnboardingAttempt] = useState(0);
  const onboardingBusy = useRef(false);
  const [busy, setBusy] = useState(Platform.OS !== 'web');
  const [navigation, setNavigation] = useState<GroupNavigation | null>(null);
  const [navigationError, setNavigationError] = useState(false);
  const [navigationAttempt, setNavigationAttempt] = useState(0);
  const [unreadAttempt, setUnreadAttempt] = useState(0);
  const [messageCounts, setMessageCounts] = useState<{ channels: number; private: number } | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [appearance, setAppearance] = useState<AccountAppearance | null>(null);
  const profileOwner = useRef<string | null>(null);
  const appearanceOwner = useRef<string | null>(null);
  const [appearanceError, setAppearanceError] = useState(false);
  const [appearanceAttempt, setAppearanceAttempt] = useState(0);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState(false);
  const [profileAttempt, setProfileAttempt] = useState(0);
  const [editingName, setEditingName] = useState(false);
  const [profileName, setProfileName] = useState('');
  const sessionToken = useRef<string | null>(null);
  sessionToken.current = session?.token ?? null;
  const previousSection = useRef(section);
  const previousJump = useRef(requestJump);

  useEffect(() => {
    let active = true;
    setChallenge(null); setChallengeAnswer(''); setChallengeError(false);
    if (mode === 'register') {
      request('registration-challenge', null, language, undefined, 'GET').then((value) => {
        if (!value || typeof value !== 'object' || !('id' in value) || typeof value.id !== 'string'
            || !('left' in value) || !('right' in value)
            || !Number.isInteger(value.left) || !Number.isInteger(value.right)
            || typeof value.left !== 'number' || value.left < 1 || value.left > 9
            || typeof value.right !== 'number' || value.right < 1 || value.right > 9) {
          throw new Error('Invalid registration challenge');
        }
        if (active) setChallenge({ id: value.id, left: value.left, right: value.right });
      }).catch((cause) => {
        if (active) { console.warn('Registration verification could not be loaded:', cause); setChallengeError(true); }
      });
    }
    return () => { active = false; };
  }, [mode, language, challengeAttempt]);

  useEffect(() => {
    let active = true;
    setOnboarding(null);
    if (session) {
      const token = session.token;
      request('onboarding', null, language, token, 'GET').then((value) => {
        if (!value || typeof value !== 'object' || !('pending' in value) || typeof value.pending !== 'boolean') {
          throw new Error('Invalid onboarding response');
        }
        if (active && value.pending) setOnboarding({ token, status: 'pending' });
      }).catch((error) => {
        console.warn('Account welcome could not be loaded:', error);
        if (active) setOnboarding({ token, status: 'error' });
      });
    }
    return () => { active = false; };
  }, [session, language, onboardingAttempt]);

  async function closeOnboarding() {
    if (!session || !onboarding || onboarding.token !== session.token || onboardingBusy.current) return;
    if (onboarding.status === 'error') {
      setOnboardingAttempt((value) => value + 1);
      return;
    }
    const token = session.token;
    onboardingBusy.current = true;
    try {
      await request('onboarding', null, language, token);
      if (sessionToken.current === token) setOnboarding(null);
    } catch (error) {
      console.warn('Account welcome could not be acknowledged:', error);
      if (sessionToken.current === token) setOnboarding({ token, status: 'error' });
    } finally {
      onboardingBusy.current = false;
    }
  }

  useEffect(() => {
    const openingGroups = section === 'groups' && previousSection.current !== 'groups';
    const openingRequests = requestJump !== previousJump.current;
    previousSection.current = section;
    previousJump.current = requestJump;
    if (session && (openingGroups || openingRequests)) setNavigationAttempt((value) => value + 1);
  }, [section, requestJump, session]);

  useEffect(() => {
    let active = true;
    if (Platform.OS !== 'web') {
      SecureStore.getItemAsync(storageKey).then((value) => {
        if (active && value) setSession(storedSession(value));
      }).catch(() => {
        if (active) setMessage('storageError');
      }).finally(() => {
        if (active) {
          setBusy(false);
          setSessionReady(true);
        }
      });
    }
    const handleUrl = (url: string | null | undefined) => {
      if (active && url && parseLink(url)) {
        setLinkText(url);
        setMode('link');
        onNavigate('account');
      } else if (active && url?.startsWith('walkasjesus://invite?') && invitationToken(url)) {
        setIncomingInvitation(url);
        onNavigate('groups');
      }
    };
    Linking.getInitialURL().then(handleUrl).catch(() => {
      if (active) setMessage('error');
    });
    const subscription = Linking.addEventListener('url', ({ url }) => handleUrl(url));
    return () => { active = false; subscription.remove(); };
  }, []);

  useEffect(() => {
    onSessionChange(session?.token ?? null, sessionReady);
  }, [session, sessionReady, onSessionChange]);

  useEffect(() => {
    if (!pendingSession || offline.expiredToken !== pendingSession.token) return;
    setBusy(true);
    void clearLocalSession(pendingSession.token).finally(() => setBusy(false));
  }, [offline.expiredToken, pendingSession]);

  useEffect(() => {
    setNavigation(null); setMessageCounts(null);
    setNavigationAttempt((value) => value + 1);
  }, [offline.dataRevision]);

  useEffect(() => {
    let active = true;
    if (!session) return;
    apiRequest(session.token, 'accounts/terms/', 'GET', undefined, { language, validate: parseTerms }).then(parseTerms).then((value) => {
      if (active && !value.accepted) setAcceptedToken(null);
    }).catch(() => { if (active) console.warn('Current terms acceptance could not be refreshed.'); });
    return () => { active = false; };
  }, [session?.token, language, offline.dataRevision]);

  useEffect(() => {
    let active = true;
    profileOwner.current = null;
    setProfile(null);
    setProfileError(false);
    setEditingName(false);
    if (!session || mode === 'link') {
      setProfileLoading(false);
      return () => { active = false; };
    }
    setProfileLoading(true);
    request('profile', null, language, session.token, 'GET').then((value) => {
      if (active) {
        profileOwner.current = session.token;
        setProfile(parseProfile(value));
      }
    }).catch((error) => {
      console.warn('Account details could not be loaded:', error);
      if (active) setProfileError(true);
    }).finally(() => {
      if (active) setProfileLoading(false);
    });
    return () => { active = false; };
  }, [session, mode, language, profileAttempt, offline.dataRevision]);

  useEffect(() => {
    let active = true;
    appearanceOwner.current = null;
    setAppearance(null);
    setAppearanceError(false);
    if (session) {
      groupRequest(session.token, 'accounts/appearance/').then(parseAppearance).then((value) => {
        if (active) {
          appearanceOwner.current = session.token;
          setAppearance(value);
        }
      }).catch((cause) => {
        console.warn('Avatar could not be loaded:', cause);
        if (active) setAppearanceError(true);
      });
    }
    return () => { active = false; };
  }, [session, appearanceAttempt, offline.dataRevision]);

  useEffect(() => {
    onAvatarChange(session && profile && appearance && profileOwner.current === session.token &&
      appearanceOwner.current === session.token ? { name: profile.name, appearance } : null);
  }, [session, profile, appearance, onAvatarChange]);

  useEffect(() => {
    let active = true;
    setNavigation(null);
    setNavigationError(false);
    onStatusChange(!!session, null);
    if (!session) return () => { active = false; };
    const token = session.token;
    let latest = 0;
    async function refresh() {
      const requestId = ++latest;
      try {
        const next = parseGroupNavigation(await groupRequest(token, 'groups/navigation/'));
        if (active && requestId === latest) {
          setNavigation(next);
          setNavigationError(false);
          onStatusChange(true, next.pending_count);
          onNavigationLoaded(token, next);
        }
      } catch (error) {
        console.warn('Group navigation could not be refreshed:', error);
        if (active && requestId === latest) {
          setNavigationError(true);
          onStatusChange(true, null);
        }
      }
    }
    void refresh();
    const timer = setInterval(() => void refresh(), 60000);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refresh();
    });
    return () => { active = false; clearInterval(timer); subscription.remove(); };
  }, [session, navigationAttempt, onStatusChange, onNavigationLoaded, welcomeRevision]);

  useEffect(() => {
    let active = true;
    if (!session || !notificationPreferences || !navigation) {
      setMessageCounts(null);
      onMessagesStatusChange(null, false);
      return () => { active = false; };
    }
    const token = session.token;
    const preferences = notificationPreferences;
    let latest = 0;
    async function refresh() {
      const requestId = ++latest;
      try {
        const [channels, privateChats] = await Promise.all([
          preferences.group_messages && navigation?.last_group_id
            ? groupRequest(token, `groups/${navigation.last_group_id}/conversations/`).then(parseConversationList)
            : Promise.resolve(null),
          preferences.private_messages
            ? groupRequest(token, 'private-conversations/').then(parsePrivateConversations)
            : Promise.resolve([]),
        ]);
        if (active && requestId === latest) {
          const counts = {
            channels: channels?.conversations.reduce((sum, item) => sum + item.unread, 0) ?? 0,
            private: privateChats.reduce((sum, item) => sum + item.unread, 0),
          };
          setMessageCounts(counts);
          onMessagesStatusChange(counts.channels + counts.private, false);
        }
      } catch (cause) {
        console.warn('Message notifications could not be refreshed:', cause);
        if (active && requestId === latest) {
          setMessageCounts(null);
          onMessagesStatusChange(null, true);
        }
      }
    }
    void refresh();
    const timer = setInterval(() => void refresh(), 15000);
    const subscription = AppState.addEventListener('change', (state) => { if (state === 'active') void refresh(); });
    return () => { active = false; clearInterval(timer); subscription.remove(); };
  }, [session, navigation?.last_group_id, notificationPreferences?.group_messages,
    notificationPreferences?.private_messages, unreadAttempt, onMessagesStatusChange]);

  async function submit() {
    if (mode === 'register' && !registrationTerms) {
      setMessage('termsRequired');
      return;
    }
    if (mode === 'register' && !name.trim()) {
      setMessage('nameRequired');
      return;
    }
    if (mode === 'register' && (!challenge || !/^\d{1,2}$/.test(challengeAnswer.trim()))) {
      setMessage('humanRequired');
      return;
    }
    setBusy(true);
    setMessage('');
    try {
      if (mode === 'link') {
        const link = parseLink(linkText);
        if (!link) throw new Error('Invalid link');
        await request(link.action === 'verify' ? 'confirm' : 'reset-password', {
          uid: link.uid, token: link.token, ...(link.action === 'reset' ? { password } : {}),
        }, language);
        setMessage(link.action === 'verify' ? 'confirmed' : 'reset');
        if (link.action === 'reset' && session) {
          await clearLocalSession(session.token);
        }
        setLinkText('');
        setPassword('');
        setMode('login');
      } else if (mode === 'login') {
        const result = await request('login', { email, password }, language);
        if (!result || typeof result !== 'object' || !('token' in result) || typeof result.token !== 'string' ||
            !('user_id' in result) || typeof result.user_id !== 'number' ||
            !Number.isInteger(result.user_id) || result.user_id < 1) {
          throw new Error('Invalid login response');
        }
        const nextSession = { token: result.token, userId: result.user_id };
        if (pendingSession && pendingSession.token !== nextSession.token) await clearLocalSession(pendingSession.token);
        offlineClient().beginVerifiedSession(apiBase(), nextSession.token);
        if (Platform.OS !== 'web') await SecureStore.setItemAsync(storageKey, JSON.stringify(nextSession));
        setSession(nextSession);
        setPassword('');
        onNavigate('groups');
      } else {
        const path = mode === 'register' ? 'register' : mode === 'forgot' ? 'forgot-password' : 'resend-confirmation';
        await request(path, { email, ...(mode === 'register' && challenge ? {
          password, name, ...registrationTerms, challenge_id: challenge.id, challenge_answer: Number(challengeAnswer),
        } : {}) }, language);
        setPassword('');
        if (mode === 'register') {
          setRegistrationEmail(email.trim());
          setMessage('registered');
        } else setMessage('sent');
      }
    } catch (error) {
      if (mode === 'register') setChallengeAttempt((value) => value + 1);
      setMessage(error instanceof ConnectionError ? 'connectionError' : 'error');
    } finally {
      setBusy(false);
    }
  }

  async function saveName() {
    if (!session || !profileName.trim()) {
      setMessage('nameRequired');
      return;
    }
    const token = session.token;
    setBusy(true);
    setMessage('');
    try {
      const updated = parseProfile(await request('profile', { name: profileName }, language, token, 'PATCH'));
      if (sessionToken.current === token) {
        profileOwner.current = token;
        setProfile(updated);
        setEditingName(false);
      }
    } catch (error) {
      console.warn('Account name could not be saved:', error);
      if (sessionToken.current === token) setMessage('profileSaveError');
    } finally {
      setBusy(false);
    }
  }

  async function clearLocalSession(token: string) {
    const results = await Promise.allSettled([
      Promise.resolve().then(() => offlineClient().clear(apiBase(), token)),
      Promise.resolve().then(() => Platform.OS === 'web' ? undefined : SecureStore.deleteItemAsync(storageKey)),
    ]);
    if (pendingToken.current === token) {
      pendingToken.current = null;
      setSession(null); setAcceptedToken(null); setProfile(null); setAppearance(null);
    }
    const failed = results.some((result) => result.status === 'rejected');
    if (failed) { console.warn('Local account data could not be completely removed.'); setMessage('storageError'); }
    return !failed;
  }

  async function logout() {
    setBusy(true);
    setMessage('');
    try {
      if (!pendingSession) return;
      let confirmed = true;
      try {
        await request('logout', {}, language, pendingSession.token);
      } catch (error) {
        confirmed = error instanceof AccountRequestError && error.status === 401;
        if (!confirmed) console.warn('Server-side sign-out could not be confirmed.');
      }
      const cleared = await clearLocalSession(pendingSession.token);
      if (cleared && !confirmed) setMessage('localLogout');
    } catch (error) {
      setMessage(error instanceof ConnectionError ? 'connectionError' : 'error');
    } finally {
      setBusy(false);
    }
  }

  const button = (label: string, action: () => void, primary = false) => (
    <Pressable
      onPress={action} disabled={busy} accessibilityRole="button"
      style={({ pressed }) => [styles.button, primary && styles.primaryButton, pressed && styles.pressed]}
    >
      <Text style={primary ? styles.primaryButtonText : styles.buttonText}>{label}</Text>
    </Pressable>
  );
  const input = (label: string, value: string, change: (text: string) => void, secret = false) => (
    <View>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label} value={value} onChangeText={change} secureTextEntry={secret}
        autoCapitalize="none" autoCorrect={false} style={styles.input}
      />
    </View>
  );

  return (
    <>
    {pendingSession && !session ? <TermsAgreement key={pendingSession.token} language={language} token={pendingSession.token}
      onAccepted={() => setAcceptedToken(pendingSession.token)} onDecline={() => void logout()} /> : null}
    <FeedbackDialog language={language} message={session && onboarding?.token === session.token
      ? onboarding.status === 'pending' ? t.onboarding : t.onboardingError : ''} onClose={() => void closeOnboarding()} />
    <View style={[styles.panel, section !== 'account' && styles.hidden]}>
      <Text accessibilityRole="header" style={styles.heading}>
        {session && mode !== 'link' ? t.account : t[mode]}
      </Text>
      <FeedbackDialog language={language}
        message={message === 'registered' ? `${t.registered.replace('{email}', registrationEmail)}${__DEV__ ? `\n\n${t.devMail}` : ''}` : message ? t[message] : ''}
        onClose={() => {
          if (message === 'registered') setMode('link');
          setMessage('');
        }} />
      {__DEV__ && message === 'sent' ? <Text style={styles.description}>{t.devMail}</Text> : null}
      {busy ? <Text>{t.waiting}</Text> : null}
      {session && mode !== 'link' ? (
        <View style={styles.form}>
          <View style={styles.identity}>
            <Text style={[styles.description, { flex: 1 }]}>{t.signedIn}</Text>
            {button(t.logout, logout)}
          </View>
          {profileLoading ? <Text>{t.profileLoading}</Text> : null}
          {profileError ? (
            <View>
              <Text accessibilityRole="alert" style={styles.message}>{t.profileError}</Text>
              {button(t.retry, () => setProfileAttempt((value) => value + 1))}
            </View>
          ) : null}
          {profile ? (
            <>
              {editingName ? (
                <>
                  <Text style={styles.label}>{t.name}</Text>
                  <TextInput accessibilityLabel={t.name} value={profileName} onChangeText={setProfileName}
                    autoCapitalize="words" maxLength={150} style={styles.input} />
                  {button(t.saveName, saveName, true)}
                  {button(t.cancel, () => setEditingName(false))}
                </>
              ) : (
                <View>
                  <Text style={styles.label}>{t.name}</Text>
                  <View style={styles.identity}>
                    <Avatar name={profile.name} data={appearance} size={44} />
                    <Text style={[styles.message, { flex: 1 }]}>{profile.name || t.noName}</Text>
                  </View>
                  {button(profile.name ? t.editName : t.addName, () => {
                    setProfileName(profile.name);
                    setEditingName(true);
                  })}
                </View>
              )}
              <View>
                <Text style={styles.label}>{t.email}</Text>
                <Text style={styles.message}>{profile.email}</Text>
              </View>
            </>
          ) : null}
          {appearanceError ? <View>
            <Text accessibilityRole="alert" style={styles.message}>{t.avatarError}</Text>
            {button(t.retry, () => setAppearanceAttempt((value) => value + 1))}
          </View> : null}
          {profile && appearance ? <AvatarSettings token={session.token} language={language} name={profile.name}
            appearance={appearance} onChange={(value) => {
              if (sessionToken.current === session.token) setAppearance(value);
            }} /> : null}
          {profile ? <ContactSettings token={session.token} language={language} phone={profile.phone}
            onChange={(phone) => {
              if (sessionToken.current === session.token) setProfile((current) => current && { ...current, phone });
            }} /> : null}
          <PrivacySettings token={session.token} language={language} active={section === 'account'} />
          <NotificationSettings language={language} />
          <SongSettings language={language} />
          <VideoConsentSettings language={language} />
          <PersonalExport token={session.token} language={language} />
          <AccountSafety token={session.token} language={language} onDeleted={async (pending) => {
            if (await clearLocalSession(session.token)) setMessage(pending ? 'deletedPending' : 'deleted');
          }} />
          {offline.appAdmin ? <PrivacyAdministration token={session.token} language={language} /> : null}
          <TermsAgreement language={language} readOnly />
        </View>
      ) : (
        <View style={styles.form}>
          <Text style={styles.description}>{t[`${mode}Description`]}</Text>
          {mode === 'register' ? (
            <View>
              <Text style={styles.label}>{t.name}</Text>
              <TextInput accessibilityLabel={t.name} value={name} onChangeText={setName}
                autoCapitalize="words" maxLength={150} style={styles.input} />
            </View>
          ) : null}
          {mode === 'link' ? input(t.linkLabel, linkText, setLinkText) : input(t.email, email, setEmail)}
          {(mode === 'login' || mode === 'register' || (mode === 'link' && parseLink(linkText)?.action === 'reset'))
            ? input(mode === 'link' ? t.newPassword : t.password, password, setPassword, true) : null}
          {mode === 'register' && challenge
            ? input(t.humanQuestion.replace('{left}', String(challenge.left)).replace('{right}', String(challenge.right)),
              challengeAnswer, setChallengeAnswer) : null}
          {mode === 'register' && challengeError ? <View>
            <Text accessibilityRole="alert">{t.humanError}</Text>
            {button(t.retry, () => setChallengeAttempt((value) => value + 1))}
          </View> : null}
          {mode === 'register' ? <TermsAgreement language={language} onConsentChange={setRegistrationTerms} /> : null}
          {button(mode === 'link' ? t.confirm : mode === 'login' ? t.login : mode === 'register' ? t.register : t.send, submit, true)}
          {(mode === 'login' ? ['register', 'forgot'] as const : mode === 'forgot' ? ['login', 'link'] as const :
            ['login', 'register', 'resend', 'link'] as const).filter((item) => item !== mode).map((item) => (
            <View key={item}>{button(t[item], () => { setMode(item); setPassword(''); setMessage(''); })}</View>
          ))}
        </View>
      )}
    </View>
    {section === 'messages' && session ? <MessagesPanel key={`${session.token}:${offline.dataRevision}`} token={session.token}
      replyRequest={replyRequest} onReplyHandled={onReplyHandled}
      groupId={navigation?.last_group_id ?? null} navigationLoading={!navigation && !navigationError}
      navigationError={!navigation && navigationError} onRetryNavigation={() => setNavigationAttempt((value) => value + 1)}
      language={language} active={messagesVisible} unreadCounts={messageCounts}
      onOpenGroups={() => onNavigate('groups')} onRevealMessageThread={onRevealMessageThread}
      onMeasureMessageScreen={onMeasureMessageScreen}
      onUnreadChanged={() => setUnreadAttempt((value) => value + 1)} /> : null}
    <View style={section !== 'groups' && styles.hidden}>
      {incomingInvitation && !session ? (
        <View style={styles.panel}>
          <Text style={styles.description}>{t.invitationLogin}</Text>
          {button(t.login, () => onNavigate('account'), true)}
        </View>
      ) : null}
      {navigationError && session ? (
        <View style={styles.panel}>
          <Text accessibilityRole="alert" style={styles.message}>{t.navigationError}</Text>
          {button(language === 'nl' ? 'Opnieuw proberen' : 'Try again', () => setNavigationAttempt((value) => value + 1))}
        </View>
      ) : null}
      <GroupPanel key={`${session?.token ?? 'public'}:${offline.dataRevision}`} language={language} token={session?.token ?? null}
        userId={session?.userId ?? null} steps={steps} incomingInvitation={session ? incomingInvitation : null}
        onInvitationHandled={() => setIncomingInvitation(null)} onOpenSnapshot={onOpenSnapshot}
        onGroupDrawingChange={onGroupDrawingChange}
        active={section === 'groups'} conversationsActive={groupVisible}
        navigation={session ? navigation : null} onRequireLogin={() => onNavigate('account')}
        onNavigationChanged={() => { setNavigationAttempt((value) => value + 1); onRefreshStepNotices(); }}
        onRevealMessageThread={onRevealMessageThread} onMeasureMessageScreen={onMeasureMessageScreen}
        stepNotices={stepNotices} onReadStepNotices={onReadStepNotices} requestJump={requestJump} welcomeGroup={welcomeGroup} />
    </View>
    </>
  );
}

const styles = StyleSheet.create({
  identity: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  panel: { backgroundColor: theme.surface, borderRadius: 12, borderWidth: 1, borderColor: theme.line, padding: 18, gap: 10 },
  hidden: { display: 'none' },
  heading: { fontSize: 20, fontWeight: '700', color: theme.heading },
  description: { color: theme.muted, lineHeight: 21 },
  message: { color: theme.ink, lineHeight: 21 },
  form: { gap: 10 },
  label: { color: theme.heading, fontWeight: '600', marginBottom: 5 },
  input: { borderWidth: 1, borderColor: '#a99b7c', borderRadius: 7, padding: 10, color: theme.ink, backgroundColor: theme.surface },
  button: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 10, borderRadius: 7 },
  primaryButton: { backgroundColor: theme.gold, alignItems: 'center' },
  pressed: { opacity: 0.75 },
  buttonText: { color: theme.goldDark, letterSpacing: 1 },
  primaryButtonText: { color: theme.charcoal, letterSpacing: 1 },
});
