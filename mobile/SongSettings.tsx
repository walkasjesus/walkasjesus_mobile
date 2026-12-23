import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet, View } from 'react-native';
import type { Language } from './catalog';
import { readSetting, writeSetting } from './deviceSettings';
import { groupRequest } from './groups';
import { offlineClient } from './offline';
import { Text } from './ReadableText';
import { parseGuestMusicSettings, parseMediaPreferences } from './songs';
import type { GuestMusicSettings, MediaPreferences, SongProvider } from './songs';
import { CheckIndicator } from './StatusIndicators';
import { theme } from './theme';

type Settings = {
  values: Pick<MediaPreferences, 'song_provider'> | null; allowed: boolean; authenticated: boolean; error: boolean; saving: boolean;
  refresh: () => void; select: (provider: SongProvider) => Promise<void>;
  setSpotifyAllowed?: (allowed: boolean) => Promise<void>;
};
const SongSettingsContext = createContext<Settings | null>(null);
export const SongSettingsProvider = SongSettingsContext.Provider;

export function useSongSettings() {
  const settings = useContext(SongSettingsContext);
  if (!settings) throw new Error('Song settings provider missing');
  return settings;
}

function useGuestSongSettings(enabled: boolean): Settings {
  const [values, setValues] = useState<GuestMusicSettings | null>(null);
  const [error, setError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const current = useRef(enabled);
  current.current = enabled;
  const revision = useRef(0);
  const busy = useRef(false);
  const key = 'waj.guest-music.v1';
  useEffect(() => {
    let active = true;
    const start = ++revision.current;
    setValues(null); setError(false); setSaving(false); busy.current = false;
    if (enabled) readSetting(key).then(parseGuestMusicSettings).then((value) => {
      if (active && start === revision.current) setValues(value);
    }).catch((cause) => {
      if (active && start === revision.current) {
        console.warn('Device music settings could not be loaded:', cause);
        setValues(parseGuestMusicSettings(null));
        setError(true);
      }
    });
    return () => { active = false; };
  }, [enabled, attempt]);
  async function update(changes: Partial<GuestMusicSettings>) {
    if (!values || busy.current || !enabled) return;
    const next = { ...values, ...changes };
    const start = ++revision.current;
    busy.current = true;
    setSaving(true); setError(false);
    if (changes.spotify_allowed === false) setValues(next);
    try {
      await writeSetting(key, JSON.stringify(next));
      if (current.current && start === revision.current) setValues(next);
    } catch (cause) {
      console.warn('Device music settings could not be saved:', cause);
      if (current.current && start === revision.current) setError(true);
    } finally {
      if (current.current && start === revision.current) { busy.current = false; setSaving(false); }
    }
  }
  return { values, allowed: !!values?.spotify_allowed, authenticated: false, error, saving,
    refresh: () => setAttempt((value) => value + 1), select: (song_provider) => update({ song_provider }),
    setSpotifyAllowed: (spotify_allowed) => update({ spotify_allowed }) };
}

export function useAccountSongSettings(token: string | null): Settings {
  const guest = useGuestSongSettings(!token);
  const [stored, setStored] = useState<{ token: string; values: MediaPreferences; confirmed: boolean } | null>(null);
  const [error, setError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const currentToken = useRef(token);
  currentToken.current = token;
  const revision = useRef(0);
  const busy = useRef(false);
  const refresh = useCallback(() => setAttempt((value) => value + 1), []);

  useEffect(() => {
    let active = true;
    setStored(null); setError(false); setSaving(false); busy.current = false;
    const start = ++revision.current;
    if (token) groupRequest(token, 'accounts/media-preferences/').then((value) => {
      const values = parseMediaPreferences(value);
      if (active && start === revision.current) {
        setStored({ token, values, confirmed: !offlineClient().isOfflineCopy(value) });
      }
    }).catch((cause) => {
      if (active && start === revision.current) {
        console.warn('Song preferences could not be loaded:', cause);
        setError(true);
      }
    });
    return () => { active = false; };
  }, [token, attempt]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => { if (state === 'active' && !busy.current) refresh(); });
    return () => subscription.remove();
  }, [refresh]);

  const select = useCallback(async (provider: SongProvider) => {
    if (!token || busy.current) return;
    busy.current = true;
    const start = ++revision.current;
    setSaving(true); setError(false);
    try {
      const values = parseMediaPreferences(await groupRequest(token, 'accounts/media-preferences/', 'PATCH', { song_provider: provider }));
      if (token === currentToken.current && start === revision.current) setStored({ token, values, confirmed: true });
    } catch (cause) {
      console.warn('Song preference could not be saved:', cause);
      if (token === currentToken.current && start === revision.current) setError(true);
    } finally {
      if (token === currentToken.current && start === revision.current) { busy.current = false; setSaving(false); }
    }
  }, [token]);
  const own = stored?.token === token ? stored : null;
  return token ? { values: own?.values ?? null, allowed: !!own?.confirmed, authenticated: true, error, saving, refresh, select } : guest;
}

const copy = {
  en: { title: 'Preferred playback service', help: 'Used for songs and podcasts available on both services. Saved in your account for all devices.',
    loading: 'Loading playback settings…', error: 'Playback settings could not be loaded or saved.', retry: 'Try again',
    consent: 'Loading Spotify connects this device to Spotify and may share your IP address and use Spotify cookies. No app account or group information is sent. Your permission and preferred service are remembered on this device.',
    allow: 'Allow Spotify on this device', revoke: 'Withdraw Spotify permission on this device' },
  nl: { title: 'Voorkeursdienst voor afspelen', help: 'Voor liederen en podcasts die op beide diensten beschikbaar zijn. Opgeslagen bij je account voor al je toestellen.',
    loading: 'Afspeelinstellingen laden…', error: 'Afspeelinstellingen konden niet worden geladen of opgeslagen.', retry: 'Opnieuw proberen',
    consent: 'Door Spotify te laden maakt dit apparaat verbinding met Spotify. Daarbij kan je IP-adres worden gedeeld en kan Spotify cookies gebruiken. Er worden geen appaccount- of groepsgegevens verstuurd. Je toestemming en voorkeursdienst worden op dit apparaat onthouden.',
    allow: 'Spotify toestaan op dit apparaat', revoke: 'Spotify-toestemming op dit apparaat intrekken' },
};

export function GuestSpotifyPermission({ language, active = true, action }: {
  language: Language; active?: boolean; action?: 'allow' | 'withdraw';
}) {
  const settings = useSongSettings();
  const t = copy[language];
  if (settings.authenticated || !settings.setSpotifyAllowed || (!active && !settings.allowed)) return null;
  if ((action === 'allow' && settings.allowed) || (action === 'withdraw' && !settings.allowed)) return null;
  return <View style={styles.permission}>
    {!settings.allowed ? <Text style={styles.help}>{t.consent}</Text> : null}
    <Pressable accessibilityRole="button" disabled={settings.saving}
      style={[styles.permissionButton, settings.allowed && styles.revoke]}
      onPress={() => void settings.setSpotifyAllowed?.(!settings.allowed)}>
      <Text style={settings.allowed ? styles.help : styles.permissionLabel}>{settings.allowed ? t.revoke : t.allow}</Text>
    </Pressable>
  </View>;
}

export function SongSettingsFeedback({ language }: { language: Language }) {
  const settings = useSongSettings();
  const t = copy[language];
  return settings.error ? <View><Text accessibilityRole="alert" style={styles.error}>{t.error}</Text>
    <Pressable accessibilityRole="button" onPress={settings.refresh} style={styles.option}><Text>{t.retry}</Text></Pressable>
  </View> : null;
}

export function SongSettings({ language }: { language: Language }) {
  const settings = useSongSettings();
  const t = copy[language];
  return <View style={styles.section}>
    <Text accessibilityRole="header" style={styles.heading}>{t.title}</Text>
    <Text style={styles.help}>{t.help}</Text>
    <SongSettingsFeedback language={language} />
    {!settings.values && !settings.error ? <Text>{t.loading}</Text> : null}
    {settings.values ? (['youtube', 'spotify'] as const).map((provider) =>
      <Pressable key={provider} accessibilityRole="radio" aria-checked={settings.values?.song_provider === provider}
        accessibilityState={{ checked: settings.values?.song_provider === provider, disabled: settings.saving }}
        disabled={settings.saving} onPress={() => void settings.select(provider)} style={styles.option}>
        <CheckIndicator checked={settings.values?.song_provider === provider} round />
        <Text style={styles.heading}>{provider === 'spotify' ? 'Spotify' : 'YouTube'}</Text>
      </Pressable>) : null}
  </View>;
}

const styles = StyleSheet.create({
  section: { gap: 8 }, heading: { color: theme.heading, fontSize: 16, fontWeight: '600' },
  help: { color: theme.muted }, error: { color: theme.error },
  permission: { gap: 8, padding: 8 },
  permissionButton: { backgroundColor: theme.charcoal, borderRadius: 6, minHeight: 44, padding: 10, justifyContent: 'center' },
  permissionLabel: { color: theme.surface, fontWeight: '600' }, revoke: { backgroundColor: 'transparent', paddingHorizontal: 0 },
  option: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 },
});
