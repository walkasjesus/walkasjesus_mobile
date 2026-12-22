import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet, View } from 'react-native';
import type { Language } from './catalog';
import { groupRequest } from './groups';
import { Text } from './ReadableText';
import { theme } from './theme';
import { CheckIndicator } from './StatusIndicators';

export const notificationCategories = [
  'group_messages', 'private_messages', 'group_media', 'questions', 'reactions',
  'membership_requests', 'invitations', 'group_steps', 'calendar',
] as const;
export type NotificationCategory = typeof notificationCategories[number];
export type NotificationPreferences = Record<NotificationCategory, boolean>;

export function parseNotificationPreferences(value: unknown): NotificationPreferences {
  if (!value || typeof value !== 'object') throw new Error('Invalid notification preferences');
  const record = value as Record<string, unknown>;
  const result = {} as NotificationPreferences;
  for (const key of notificationCategories) {
    if (typeof record[key] !== 'boolean') throw new Error('Invalid notification preference');
    result[key] = record[key];
  }
  return result;
}

type Settings = {
  values: NotificationPreferences | null;
  error: boolean;
  saving: boolean;
  refresh: () => void;
  update: (key: NotificationCategory, enabled: boolean) => Promise<void>;
};

const NotificationContext = createContext<Settings | null>(null);
export const NotificationProvider = NotificationContext.Provider;

export function useNotificationSettings() {
  const value = useContext(NotificationContext);
  if (!value) throw new Error('Notification settings provider missing');
  return value;
}

export function useAccountNotifications(token: string | null): Settings {
  const [stored, setStored] = useState<{ token: string; values: NotificationPreferences } | null>(null);
  const [error, setError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const revision = useRef(0);
  const savingRef = useRef(false);
  const currentToken = useRef(token);
  currentToken.current = token;

  useEffect(() => {
    let active = true;
    setError(false);
    setSaving(false);
    savingRef.current = false;
    setStored(null);
    if (!token) return () => { active = false; };
    const accountToken = token;
    async function refresh() {
      if (savingRef.current) return;
      const start = revision.current;
      try {
        const values = parseNotificationPreferences(await groupRequest(accountToken, 'accounts/notification-preferences/'));
        if (active && currentToken.current === accountToken && start === revision.current) {
          setStored({ token: accountToken, values });
          setError(false);
        }
      } catch (cause) {
        console.warn('Notification preferences could not be loaded:', cause);
        if (active && currentToken.current === accountToken && start === revision.current) setError(true);
      }
    }
    void refresh();
    const timer = setInterval(() => void refresh(), 60000);
    const subscription = AppState.addEventListener('change', (state) => { if (state === 'active') void refresh(); });
    return () => { active = false; clearInterval(timer); subscription.remove(); };
  }, [token, attempt]);

  const update = useCallback(async (key: NotificationCategory, enabled: boolean) => {
    if (!token || savingRef.current) return;
    savingRef.current = true;
    const start = ++revision.current;
    setSaving(true);
    setError(false);
    try {
      const values = parseNotificationPreferences(await groupRequest(token, 'accounts/notification-preferences/', 'PATCH', { [key]: enabled }));
      if (currentToken.current === token && start === revision.current) setStored({ token, values });
    } catch (cause) {
      console.warn('Notification preferences could not be saved:', cause);
      if (currentToken.current === token && start === revision.current) setError(true);
    } finally {
      if (currentToken.current === token && start === revision.current) {
        savingRef.current = false;
        setSaving(false);
      }
    }
  }, [token]);

  return {
    values: stored?.token === token ? stored.values : null,
    error, saving, refresh: () => setAttempt((value) => value + 1), update,
  };
}

const copy = {
  en: {
    title: 'Notifications', help: 'Choose which notification badges you want to see. Your choices apply across devices.',
    unavailable: 'Push notifications are not available yet.',
    loading: 'Loading notification settings…', error: 'Notification settings could not be loaded or saved.',
    retry: 'Try again', group_messages: 'Group messages', private_messages: 'Private messages',
    group_media: 'Group media', questions: 'Questions', reactions: 'Comments',
    membership_requests: 'Membership requests', invitations: 'Invitations', group_steps: 'Group steps', calendar: 'Calendar',
  },
  nl: {
    title: 'Meldingen', help: 'Kies welke meldingsaantallen je wilt zien. Je keuze geldt op al je toestellen.',
    unavailable: 'Pushmeldingen zijn nog niet beschikbaar.',
    loading: 'Meldingsinstellingen laden…', error: 'Meldingsinstellingen konden niet worden geladen of opgeslagen.',
    retry: 'Opnieuw proberen', group_messages: 'Groepsberichten', private_messages: 'Privéberichten',
    group_media: 'Groepsmedia', questions: 'Vragen', reactions: 'Reacties',
    membership_requests: 'Lidmaatschapsaanvragen', invitations: 'Uitnodigingen', group_steps: 'Groepsstappen', calendar: 'Agenda',
  },
} as const;

export function NotificationSettings({ language }: { language: Language }) {
  const t = copy[language];
  const { values, error, saving, refresh, update } = useNotificationSettings();
  return <View style={styles.container}>
    <Text accessibilityRole="header" style={styles.heading}>{t.title}</Text>
    <Text style={styles.help}>{t.help}</Text>
    <Text style={styles.help}>{t.unavailable}</Text>
    {!values && !error ? <Text>{t.loading}</Text> : null}
    {error ? <View><Text accessibilityRole="alert" style={styles.error}>{t.error}</Text>
      <Pressable accessibilityRole="button" onPress={refresh} style={styles.option}><Text>{t.retry}</Text></Pressable>
    </View> : null}
    {values ? notificationCategories.map((key) => <Pressable key={key} accessibilityRole="switch"
      accessibilityLabel={t[key]} accessibilityState={{ checked: values[key], disabled: saving }} aria-checked={values[key]}
      disabled={saving} onPress={() => void update(key, !values[key])} style={styles.option}>
      <CheckIndicator checked={values[key]} /><Text style={styles.optionLabel}>{t[key]}</Text>
    </Pressable>) : null}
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
