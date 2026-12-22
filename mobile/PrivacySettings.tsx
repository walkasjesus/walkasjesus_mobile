import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { Language } from './catalog';
import { groupRequest } from './groups';
import { Text } from './ReadableText';
import { theme } from './theme';
import { CheckIndicator } from './StatusIndicators';

const copy = {
  en: {
    title: 'Private messages', label: 'Allow new private messages from people outside my groups',
    help: 'They must know your exact email address. Existing conversations remain available after leaving a group.',
    loading: 'Loading privacy settings…', error: 'Privacy settings could not be loaded or saved.', retry: 'Try again',
  },
  nl: {
    title: 'Privéberichten', label: 'Nieuwe privéberichten toestaan van mensen buiten mijn groepen',
    help: 'Zij moeten je exacte e-mailadres kennen. Bestaande gesprekken blijven beschikbaar na het verlaten van een groep.',
    loading: 'Privacyinstellingen laden…', error: 'Privacyinstellingen konden niet worden geladen of opgeslagen.', retry: 'Opnieuw proberen',
  },
} as const;

function parsePrivacy(value: unknown): boolean {
  if (!value || typeof value !== 'object' || !('allow_private_from_non_group' in value) ||
      typeof value.allow_private_from_non_group !== 'boolean') throw new Error('Invalid privacy settings');
  return value.allow_private_from_non_group;
}

export default function PrivacySettings({ token, language, active }: { token: string; language: Language; active: boolean }) {
  const t = copy[language];
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const currentToken = useRef(token);
  currentToken.current = token;

  useEffect(() => {
    let current = true;
    setAllowed(null);
    setError(false);
    if (!active) return () => { current = false; };
    groupRequest(token, 'accounts/privacy/').then(parsePrivacy).then((value) => {
      if (current) setAllowed(value);
    }).catch((cause) => {
      console.warn('Privacy settings could not be loaded:', cause);
      if (current) setError(true);
    });
    return () => { current = false; };
  }, [token, active, attempt]);

  async function update() {
    if (busy || allowed === null) return;
    setBusy(true);
    setError(false);
    try {
      const value = parsePrivacy(await groupRequest(token, 'accounts/privacy/', 'PATCH', {
        allow_private_from_non_group: !allowed,
      }));
      if (currentToken.current === token) setAllowed(value);
    } catch (cause) {
      console.warn('Privacy settings could not be saved:', cause);
      if (currentToken.current === token) setError(true);
    } finally {
      if (currentToken.current === token) setBusy(false);
    }
  }

  return <View style={styles.container}>
    <Text accessibilityRole="header" style={styles.heading}>{t.title}</Text>
    <Text style={styles.help}>{t.help}</Text>
    {allowed === null && !error ? <Text>{t.loading}</Text> : null}
    {error ? <View><Text accessibilityRole="alert" style={styles.error}>{t.error}</Text>
      <Pressable accessibilityRole="button" onPress={() => setAttempt((value) => value + 1)} style={styles.option}>
        <Text>{t.retry}</Text>
      </Pressable>
    </View> : null}
    {allowed !== null ? <Pressable accessibilityRole="switch" accessibilityLabel={t.label}
      accessibilityState={{ checked: allowed, disabled: busy }} aria-checked={allowed}
      disabled={busy} onPress={() => void update()} style={styles.option}>
      <CheckIndicator checked={allowed} /><Text style={styles.optionLabel}>{t.label}</Text>
    </Pressable> : null}
  </View>;
}

const styles = StyleSheet.create({
  container: { gap: 8 },
  heading: { color: theme.heading, fontWeight: '700', fontSize: 18 },
  help: { color: theme.muted },
  error: { color: theme.error },
  option: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 },
  optionLabel: { flex: 1, color: theme.heading },
});
