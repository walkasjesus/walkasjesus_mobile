import { createContext, useContext, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { Language } from './catalog';
import { readSetting, writeSetting } from './deviceSettings';
import { Text } from './ReadableText';
import { useSongSettings } from './SongSettings';
import { theme } from './theme';
import { CheckIndicator } from './StatusIndicators';

const copy = {
  en: {
    title: 'External video settings',
    help: 'Allow TikTok and Instagram players to load automatically? These services receive your IP address and video identifier and may use cookies under their own privacy policies. No account or group information is sent. Your choice is remembered on this device and can be changed here.',
    toggle: 'Load TikTok and Instagram players automatically',
    error: 'Your video permission could not be loaded or saved.', retry: 'Try again',
  },
  nl: {
    title: 'Instellingen voor externe video’s',
    help: 'Mogen TikTok- en Instagram-players automatisch laden? Deze diensten ontvangen je IP-adres en video-ID en kunnen cookies gebruiken volgens hun eigen privacybeleid. Er worden geen account- of groepsgegevens verstuurd. Je keuze wordt op dit apparaat onthouden en kan hier worden gewijzigd.',
    toggle: 'TikTok- en Instagram-players automatisch laden',
    error: 'Je videotoestemming kon niet worden geladen of opgeslagen.', retry: 'Opnieuw proberen',
  },
};
type Consent = { allowed: boolean; ready: boolean; decided: boolean; error: boolean; saving: boolean;
  select: (allowed: boolean) => Promise<void>; retry: () => void };
const Context = createContext<Consent | null>(null);
const key = 'waj.external-video-consent.v2';

export function VideoConsentProvider({ children }: { children: ReactNode }) {
  const settings = useSongSettings();
  const [decision, setDecision] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const busy = useRef(false);
  useEffect(() => {
    let active = true;
    setReady(false); setError(false);
    readSetting(key).then((value) => {
      if (active) { setDecision(value === 'allowed' || value === 'denied' ? value : null); setReady(true); }
    }).catch((cause) => {
      console.warn('Video permission could not be loaded:', cause);
      if (active) setError(true);
    });
    return () => { active = false; };
  }, [attempt]);
  async function select(allowed: boolean) {
    if (busy.current) return;
    busy.current = true;
    setSaving(true); setError(false);
    if (!allowed) setDecision('denied');
    try {
      await writeSetting(key, allowed ? 'allowed' : 'denied');
      setDecision(allowed ? 'allowed' : 'denied');
    } catch (cause) {
      console.warn('Video permission could not be saved:', cause);
      setError(true);
    } finally { busy.current = false; setSaving(false); }
  }
  const accountAllowed = settings.authenticated && settings.allowed;
  return <Context.Provider value={{
    allowed: ready && !error && decision !== 'denied' && (accountAllowed || decision === 'allowed'),
    ready, decided: decision !== null || settings.authenticated, error, saving, select,
    retry: () => setAttempt((value) => value + 1),
  }}>{children}</Context.Provider>;
}

export function useVideoConsent() {
  const value = useContext(Context);
  if (!value) throw new Error('Video consent provider missing');
  return value;
}

export function VideoConsentSettings({ language }: { language: Language }) {
  const consent = useVideoConsent();
  const t = copy[language];
  return <View style={styles.section}>
    <Text accessibilityRole="header" style={styles.heading}>{t.title}</Text>
    <Text>{t.help}</Text>
    {consent.error ? <Text accessibilityRole="alert" style={styles.error}>{t.error}</Text> : null}
    {consent.error && !consent.ready ? <Pressable accessibilityRole="button" onPress={consent.retry}
      style={styles.button}><Text>{t.retry}</Text></Pressable> : null}
    {consent.ready ? <Pressable accessibilityRole="switch" aria-checked={consent.allowed}
      accessibilityLabel={t.toggle}
      accessibilityState={{ checked: consent.allowed, disabled: consent.saving }}
      disabled={consent.saving} style={styles.toggle}
      onPress={() => void consent.select(!consent.allowed)}>
      <CheckIndicator checked={consent.allowed} /><Text>{t.toggle}</Text>
    </Pressable> : null}
  </View>;
}
const styles = StyleSheet.create({
  section: { gap: 8, padding: 12, backgroundColor: theme.surface },
  heading: { color: theme.heading, fontWeight: '600' }, error: { color: theme.error },
  button: { minHeight: 44, paddingVertical: 8, justifyContent: 'center' },
  toggle: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
});
