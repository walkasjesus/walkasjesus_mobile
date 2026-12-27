import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import type { Language } from './catalog';
import { groupRequest } from './groups';
import { interactionStyles } from './interactionStyles';
import MessageThread from './MessageThread';
import { useNotificationSettings } from './notifications';
import { parsePrivateConversation, parsePrivateConversations, parsePrivateRecipients } from './privateChatData';
import type { PrivateConversation, PrivateRecipient } from './privateChatData';
import { Text, TextInput } from './ReadableText';
import { theme } from './theme';
import { CornerBadge } from './StatusIndicators';
import Avatar, { useAvatars } from './Avatar';
import type { PrivateReplyRequest } from './PrivateReplyNavigation';

const copy = {
  en: {
    heading: 'Private messages', empty: 'No private conversations yet.',
    loading: 'Loading private messages…', error: 'Could not load or update private messages. Try again.',
    unavailable: 'This recipient is unavailable or has not allowed a new private conversation.',
    retry: 'Try again', new: 'New private message', members: 'Group members',
    memberError: 'Group members could not be loaded. Existing conversations and email remain available.',
    email: 'Exact email address', start: 'Start conversation', member: 'Member {id}',
    unreadOne: '1 unread message', unread: '{count} unread messages', avatarError: 'Some avatars could not be loaded.',
  },
  nl: {
    heading: 'Privéberichten', empty: 'Nog geen privégesprekken.',
    loading: 'Privéberichten laden…', error: 'Privéberichten konden niet worden geladen of gewijzigd. Probeer opnieuw.',
    unavailable: 'Deze ontvanger is niet beschikbaar of heeft een nieuw privégesprek niet toegestaan.',
    retry: 'Opnieuw proberen', new: 'Nieuw privébericht', members: 'Groepsleden',
    memberError: 'Groepsleden konden niet worden geladen. Bestaande gesprekken en e-mail blijven beschikbaar.',
    email: 'Exact e-mailadres', start: 'Gesprek starten', member: 'Lid {id}',
    unreadOne: '1 ongelezen bericht', unread: '{count} ongelezen berichten', avatarError: 'Sommige avatars konden niet worden geladen.',
  },
} as const;

type Props = {
  token: string; groupId: number | null; language: Language; active: boolean; onUnreadChanged: () => void;
  onRevealThread?: (y: number, alignment?: 'bottom') => void;
  onThreadChange?: (open: boolean) => void;
  replyRequest: PrivateReplyRequest | null; onReplyHandled: (request: PrivateReplyRequest) => void;
  onMeasureScreen: (callback: (top: number, bottom: number) => void) => void;
};

export default function PrivateConversations({ token, groupId, language, active, onUnreadChanged, onRevealThread, onMeasureScreen, onThreadChange,
  replyRequest, onReplyHandled }: Props) {
  const t = copy[language];
  const { values: preferences } = useNotificationSettings();
  const [conversations, setConversations] = useState<PrivateConversation[] | null>(null);
  const [recipients, setRecipients] = useState<PrivateRecipient[]>([]);
  const [recipientError, setRecipientError] = useState(false);
  const [recipientAttempt, setRecipientAttempt] = useState(0);
  const [selected, setSelected] = useState<PrivateConversation | null>(null);
  const [creating, setCreating] = useState(false);
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const base = 'private-conversations/';
  const avatars = useAvatars(token, [...(conversations?.map((item) => item.other.id) ?? []), ...recipients.map((item) => item.id),
    ...(selected ? [selected.other.id] : [])]);

  useEffect(() => {
    if (!replyRequest) return;
    let current = true;
    setSelected(null);
    setBusy(true);
    setUnavailable(false);
    groupRequest(token, base, 'POST', { user_id: replyRequest.userId }).then(parsePrivateConversation).then((value) => {
      if (current) { setSelected(value); setCreating(false); onUnreadChanged(); }
    }).catch((cause) => {
      console.warn('Private reply could not be opened:', cause);
      if (current) setUnavailable(true);
    }).finally(() => {
      if (current) { setBusy(false); onReplyHandled(replyRequest); }
    });
    return () => { current = false; };
  }, [replyRequest, token]);

  useEffect(() => {
    onThreadChange?.(selected !== null);
    return () => onThreadChange?.(false);
  }, [selected !== null, onThreadChange]);

  useEffect(() => {
    if (!active || selected) { setLoading(false); return; }
    let current = true;
    let running = false;
    async function refresh(initial = false) {
      if (running) return;
      running = true;
      if (initial) setLoading(true);
      try {
        const items = parsePrivateConversations(await groupRequest(token, base));
        if (current) { setConversations(items); setError(false); }
      } catch (cause) {
        console.warn('Private conversations could not be loaded:', cause);
        if (current) { setConversations(null); setError(true); }
      } finally {
        running = false;
        if (current && initial) setLoading(false);
      }
    }
    void refresh(true);
    const timer = setInterval(() => void refresh(), 15000);
    return () => { current = false; clearInterval(timer); };
  }, [active, selected, token, attempt]);

  useEffect(() => {
    let current = true;
    setRecipients([]);
    setRecipientError(false);
    if (active && creating && groupId) {
      groupRequest(token, `groups/${groupId}/private-recipients/`).then(parsePrivateRecipients).then((members) => {
        if (current) setRecipients(members);
      }).catch((cause) => {
        console.warn('Private recipients could not be loaded:', cause);
        if (current) setRecipientError(true);
      });
    }
    return () => { current = false; };
  }, [active, creating, groupId, token, recipientAttempt]);

  async function create(recipient: { user_id: number } | { email: string }) {
    if (busy) return;
    setBusy(true);
    setUnavailable(false);
    try {
      const conversation = parsePrivateConversation(await groupRequest(token, base, 'POST', recipient));
      setSelected(conversation);
      setCreating(false);
      setEmail('');
      onUnreadChanged();
    } catch (cause) {
      console.warn('Private recipient could not be opened:', cause);
      setUnavailable(true);
    } finally { setBusy(false); }
  }

  function button(label: string, action: () => void, disabled = false) {
    return <Pressable accessibilityRole="button" disabled={busy || disabled} onPress={action}
      style={[interactionStyles.bar, (busy || disabled) && styles.disabled]}>
      <Text style={interactionStyles.barLabel}>{label}</Text>
    </Pressable>;
  }
  const name = (person: PrivateRecipient) => person.name.trim() || t.member.replace('{id}', String(person.id));

  return <View style={styles.container}>
    {!selected ? <Text accessibilityRole="header" style={styles.heading}>{t.heading}</Text> : null}
    {replyRequest && busy ? <ActivityIndicator accessibilityLabel={t.loading} color={theme.goldDark} /> : null}
    {loading ? <ActivityIndicator accessibilityLabel={t.loading} color={theme.goldDark} /> : null}
    {error ? <View><Text accessibilityRole="alert" style={styles.error}>{t.error}</Text>
      {button(t.retry, () => setAttempt((value) => value + 1))}
    </View> : null}
    {unavailable ? <Text accessibilityRole="alert" style={styles.error}>{t.unavailable}</Text> : null}
    {avatars.error ? <Text accessibilityRole="alert" style={styles.error}>{t.avatarError}</Text> : null}
    {selected ? <>
      <MessageThread key={selected.id} token={token} path={`${base}${selected.id}/messages/`} language={language}
        heading={{ title: name(selected.other), avatar: <Avatar name={selected.other.name} data={avatars.values[selected.other.id]} />,
          onBack: () => { setSelected(null); setUnavailable(false); },
        }}
        active={active} firstUnread={selected.first_unread} privateChat privatePeerId={selected.other.id} onUnreadChanged={onUnreadChanged}
        onReveal={onRevealThread} onMeasureScreen={onMeasureScreen} />
    </> : <>
      {conversations && !conversations.length ? <Text style={styles.muted}>{t.empty}</Text> : null}
      {conversations?.map((item) => {
        const unread = preferences?.private_messages ? item.unread : 0;
        return <Pressable key={item.id} accessibilityRole="button" onPress={() => setSelected(item)}
          accessibilityLabel={`${name(item.other)}${unread ? `, ${unread === 1 ? t.unreadOne : t.unread.replace('{count}', String(unread))}` : ''}`}
          style={[interactionStyles.bar, styles.row]}>
          <Avatar name={item.other.name} data={avatars.values[item.other.id]} />
          <Text style={[interactionStyles.barLabel, styles.name]}>{name(item.other)}</Text>
          <CornerBadge count={unread} />
        </Pressable>;
      })}
      {button(`${t.new} ${creating ? '−' : '+'}`, () => { setCreating(!creating); setUnavailable(false); })}
      {creating ? <>
        {recipientError ? <View><Text accessibilityRole="alert" style={styles.error}>{t.memberError}</Text>
          {button(t.retry, () => setRecipientAttempt((value) => value + 1))}
        </View> : null}
        {recipients.length ? <Text style={styles.title}>{t.members}</Text> : null}
        {recipients.map((person) => <View key={person.id}>{button(name(person), () => void create({ user_id: person.id }))}</View>)}
        <TextInput accessibilityLabel={t.email} placeholder={t.email} value={email} onChangeText={setEmail}
          autoCapitalize="none" autoCorrect={false} keyboardType="email-address" maxLength={254} style={styles.input} />
        {button(t.start, () => void create({ email: email.trim() }), !email.trim())}
      </> : null}
    </>}
  </View>;
}

const styles = StyleSheet.create({
  container: { gap: 10 },
  heading: { fontSize: 22, fontWeight: '700', color: theme.ink },
  title: { fontSize: 18, fontWeight: '700', color: theme.ink },
  muted: { color: theme.muted },
  error: { color: theme.error },
  input: { borderWidth: 1, borderColor: theme.line, borderRadius: 8, padding: 10, color: theme.ink, backgroundColor: theme.surface },
  row: { position: 'relative', flexDirection: 'row', alignItems: 'center', gap: 10, paddingRight: 22 },
  name: { flex: 1 },
  disabled: { opacity: 0.5 },
});
