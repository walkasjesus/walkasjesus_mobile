import { useEffect, useState } from 'react';
import { Linking, Platform, Pressable, StyleSheet, View } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import type { Language, Step } from './catalog';
import GroupPanel from './GroupPanel';
import { invitationToken } from './groups';
import { Text, TextInput } from './ReadableText';
import { theme } from './theme';

type Props = {
  language: Language;
  steps: Step[];
  onOpenSnapshot: (step: Record<Language, Step>) => void;
};
type Mode = 'login' | 'register' | 'forgot' | 'resend' | 'link';
type Link = { action: 'verify' | 'reset'; uid: string; token: string };
type Session = { token: string; userId: number | null };
type Message = '' | 'storageError' | 'error' | 'confirmed' | 'reset' | 'sent' | 'connectionError';

const storageKey = 'walkasjesus-session';
const messages = {
  en: {
    account: 'Your account', email: 'Email', password: 'Password', newPassword: 'New password',
    login: 'Sign in', register: 'Create account', forgot: 'Forgot password', resend: 'Resend confirmation',
    loginDescription: 'Sign in to prepare and walk together.',
    registerDescription: 'Create an account with an email address and a password of at least 8 characters.',
    forgotDescription: 'Enter your email address to receive a password reset link.',
    resendDescription: 'Enter your email address to receive another confirmation link.',
    linkDescription: 'Paste the link from your confirmation or password reset email.',
    link: 'Open account link', linkLabel: 'Paste the confirmation or password reset link',
    send: 'Send', confirm: 'Continue', logout: 'Sign out', signedIn: 'Signed in',
    sent: 'If the account is eligible, an email has been sent.',
    devMail: 'Development: the email appears in the app backend log.',
    confirmed: 'Your email is confirmed. You can now sign in.',
    reset: 'Your password has been changed. You can now sign in.',
    error: 'Could not complete the request. Check the information and try again.',
    connectionError: 'Could not reach the app server. Make sure the development backend is running.',
    storageError: 'Secure session storage is unavailable. Please try again.',
    waiting: 'Working…',
  },
  nl: {
    account: 'Je account', email: 'E-mailadres', password: 'Wachtwoord', newPassword: 'Nieuw wachtwoord',
    login: 'Inloggen', register: 'Account aanmaken', forgot: 'Wachtwoord vergeten', resend: 'Bevestiging opnieuw sturen',
    loginDescription: 'Log in om je samen voor te bereiden en samen op weg te gaan.',
    registerDescription: 'Maak een account met je e-mailadres en een wachtwoord van minimaal 8 tekens.',
    forgotDescription: 'Vul je e-mailadres in om een link voor wachtwoordherstel te ontvangen.',
    resendDescription: 'Vul je e-mailadres in om opnieuw een bevestigingslink te ontvangen.',
    linkDescription: 'Plak de link uit je bevestigingsmail of wachtwoordherstelmail.',
    link: 'Accountlink openen', linkLabel: 'Plak de bevestigingslink of wachtwoordherstellink',
    send: 'Versturen', confirm: 'Doorgaan', logout: 'Uitloggen', signedIn: 'Ingelogd',
    sent: 'Als het account hiervoor in aanmerking komt, is een e-mail verstuurd.',
    devMail: 'Ontwikkelomgeving: de e-mail staat in het log van de appbackend.',
    confirmed: 'Je e-mailadres is bevestigd. Je kunt nu inloggen.',
    reset: 'Je wachtwoord is gewijzigd. Je kunt nu inloggen.',
    error: 'De aanvraag is niet gelukt. Controleer de gegevens en probeer opnieuw.',
    connectionError: 'De appserver is niet bereikbaar. Controleer of de ontwikkelbackend draait.',
    storageError: 'Beveiligde sessieopslag is niet beschikbaar. Probeer het opnieuw.',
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

async function request(path: string, data: object, language: string, token?: string): Promise<unknown> {
  const base = process.env.EXPO_PUBLIC_API_URL;
  if (!base) throw new Error('API URL missing');
  let response: Response;
  try {
    response = await fetch(`${base.replace(/\/$/, '')}/api/v1/accounts/${path}/`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept-Language': language,
        ...(token ? { Authorization: `Token ${token}` } : {}),
      },
      body: JSON.stringify(data),
    });
  } catch (error) {
    if (error instanceof TypeError) throw new ConnectionError('App server unavailable');
    throw error;
  }
  if (!response.ok) throw new AccountRequestError(response.status);
  return response.status === 204 ? null : response.json();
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

export default function AccountPanel({ language, steps, onOpenSnapshot }: Props) {
  const t = messages[language];
  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [linkText, setLinkText] = useState('');
  const [session, setSession] = useState<Session | null>(null);
  const [incomingInvitation, setIncomingInvitation] = useState<string | null>(null);
  const [message, setMessage] = useState<Message>('');
  const [busy, setBusy] = useState(Platform.OS !== 'web');

  useEffect(() => {
    let active = true;
    if (Platform.OS !== 'web') {
      SecureStore.getItemAsync(storageKey).then((value) => {
        if (active && value) setSession(storedSession(value));
      }).catch(() => {
        if (active) setMessage('storageError');
      }).finally(() => {
        if (active) setBusy(false);
      });
    }
    const handleUrl = (url: string | null | undefined) => {
      if (active && url && parseLink(url)) {
        setLinkText(url);
        setMode('link');
      } else if (active && url?.startsWith('walkasjesus://invite?') && invitationToken(url)) {
        setIncomingInvitation(url);
      }
    };
    Linking.getInitialURL().then(handleUrl).catch(() => {
      if (active) setMessage('error');
    });
    const subscription = Linking.addEventListener('url', ({ url }) => handleUrl(url));
    return () => { active = false; subscription.remove(); };
  }, []);

  async function submit() {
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
          if (Platform.OS !== 'web') await SecureStore.deleteItemAsync(storageKey);
          setSession(null);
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
        if (Platform.OS !== 'web') await SecureStore.setItemAsync(storageKey, JSON.stringify(nextSession));
        setSession(nextSession);
        setPassword('');
      } else {
        const path = mode === 'register' ? 'register' : mode === 'forgot' ? 'forgot-password' : 'resend-confirmation';
        await request(path, { email, ...(mode === 'register' ? { password } : {}) }, language);
        setPassword('');
        setMessage('sent');
      }
    } catch (error) {
      setMessage(error instanceof ConnectionError ? 'connectionError' : 'error');
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    setBusy(true);
    setMessage('');
    try {
      if (!session) return;
      try {
        await request('logout', {}, language, session.token);
      } catch (error) {
        if (!(error instanceof AccountRequestError) || error.status !== 401) throw error;
      }
      if (Platform.OS !== 'web') await SecureStore.deleteItemAsync(storageKey);
      setSession(null);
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
    <View style={styles.panel}>
      <Text accessibilityRole="header" style={styles.heading}>
        {session && mode !== 'link' ? t.account : t[mode]}
      </Text>
      {message ? <Text accessibilityRole="alert" style={styles.message}>{t[message]}</Text> : null}
      {__DEV__ && message === 'sent' ? <Text style={styles.description}>{t.devMail}</Text> : null}
      {busy ? <Text>{t.waiting}</Text> : null}
      {session && mode !== 'link' ? (
        <View style={styles.form}>
          <Text style={styles.description}>{t.signedIn}</Text>
          {button(t.logout, logout)}
          <GroupPanel key={session.token} language={language} token={session.token} userId={session.userId}
            steps={steps} incomingInvitation={incomingInvitation} onInvitationHandled={() => setIncomingInvitation(null)}
            onOpenSnapshot={onOpenSnapshot} />
        </View>
      ) : (
        <View style={styles.form}>
          <Text style={styles.description}>{t[`${mode}Description`]}</Text>
          {mode === 'link' ? input(t.linkLabel, linkText, setLinkText) : input(t.email, email, setEmail)}
          {(mode === 'login' || mode === 'register' || (mode === 'link' && parseLink(linkText)?.action === 'reset'))
            ? input(mode === 'link' ? t.newPassword : t.password, password, setPassword, true) : null}
          {button(mode === 'link' ? t.confirm : mode === 'login' ? t.login : mode === 'register' ? t.register : t.send, submit, true)}
          {(['login', 'register', 'forgot', 'resend', 'link'] as const).filter((item) => item !== mode).map((item) => (
            <View key={item}>{button(t[item], () => { setMode(item); setPassword(''); setMessage(''); })}</View>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { backgroundColor: theme.surface, borderRadius: 12, borderWidth: 1, borderColor: theme.line, padding: 18, gap: 10 },
  heading: { fontSize: 20, fontWeight: '700', color: theme.heading },
  description: { color: theme.muted, lineHeight: 21 },
  message: { color: theme.ink, lineHeight: 21 },
  form: { gap: 10 },
  label: { color: theme.heading, fontWeight: '600', marginBottom: 5 },
  input: { borderWidth: 1, borderColor: '#a99b7c', borderRadius: 7, padding: 10, color: theme.ink, backgroundColor: theme.surface },
  button: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 10, borderRadius: 7 },
  primaryButton: { backgroundColor: theme.gold, alignItems: 'center' },
  pressed: { opacity: 0.75 },
  buttonText: { color: theme.goldDark, fontWeight: '600' },
  primaryButtonText: { color: theme.charcoal, fontWeight: '700' },
});
