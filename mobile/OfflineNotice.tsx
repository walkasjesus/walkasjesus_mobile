import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { Language } from './catalog';
import { parseLocalizedCatalog } from './catalog';
import { apiBase, apiRequest, offlineClient } from './offline';
import { useOffline } from './useOffline';
import { Text } from './ReadableText';
import { theme } from './theme';
import FeedbackDialog from './FeedbackDialog';

const copy = {
  en: { offline: 'Offline: reading saved copies. Changes require a connection.',
    storage: 'Saved copies could not be read, updated or removed. Secure storage needs attention; do not rely on offline availability.',
    last: 'Last synchronization: {time}', retry: 'Retry connection', error: 'Connection or secure storage is still unavailable.',
    clear: 'Clear saved copies', confirm: 'Clear this account’s saved copies (or the public step cache when signed out)? Server data stays untouched.' },
  nl: { offline: 'Offline: je leest opgeslagen kopieën. Wijzigen vereist een verbinding.',
    storage: 'Opgeslagen kopieën konden niet worden gelezen, bijgewerkt of gewist. Beveiligde opslag heeft aandacht nodig; reken niet op offline beschikbaarheid.',
    last: 'Laatst gesynchroniseerd: {time}', retry: 'Verbinding opnieuw proberen', error: 'Verbinding of beveiligde opslag is nog niet beschikbaar.',
    clear: 'Opgeslagen kopieën wissen', confirm: 'Opgeslagen kopieën van dit account wissen (of de openbare stappencache wanneer je bent uitgelogd)? Servergegevens blijven ongewijzigd.' },
} as const;

export default function OfflineNotice({ language, token }: { language: Language; token: string | null }) {
  const state = useOffline();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const t = copy[language];
  if (!state.offline && !state.storageError) return null;
  async function retry() {
    setBusy(true); setError(false);
    try {
      if (token) await offlineClient().synchronize(apiBase(), token, true);
      else await apiRequest(null, 'catalog/', 'GET', undefined, { validate: parseLocalizedCatalog });
    } catch { setError(true); }
    finally { setBusy(false); }
  }
  return <View style={styles.notice}>
    <FeedbackDialog language={language} message={confirm ? t.confirm : ''} onClose={() => setConfirm(false)} onConfirm={() => {
      setConfirm(false); setBusy(true); setError(false);
      offlineClient().resetStorage(apiBase(), token).catch(() => setError(true)).finally(() => setBusy(false));
    }} />
    {state.offline ? <Text accessibilityRole="alert">{t.offline}</Text> : null}
    {state.storageError ? <Text accessibilityRole="alert">{t.storage}</Text> : null}
    {state.lastSync ? <Text style={styles.small}>{t.last.replace('{time}', new Date(state.lastSync).toLocaleString(language))}</Text> : null}
    {error ? <Text accessibilityRole="alert" style={styles.error}>{t.error}</Text> : null}
    <Pressable accessibilityRole="button" disabled={busy} onPress={() => void retry()} style={styles.button}>
      <Text style={styles.link}>{t.retry}</Text>
    </Pressable>
    {state.storageError ? <Pressable accessibilityRole="button" disabled={busy} onPress={() => setConfirm(true)} style={styles.button}>
      <Text style={styles.link}>{t.clear}</Text></Pressable> : null}
  </View>;
}
const styles = StyleSheet.create({
  notice: { paddingHorizontal: 12, paddingVertical: 6, backgroundColor: theme.softGold, borderBottomWidth: 1, borderColor: theme.line },
  small: { fontSize: 11, color: theme.muted }, error: { color: theme.error },
  button: { minHeight: 44, justifyContent: 'center' }, link: { color: theme.goldDark },
});
