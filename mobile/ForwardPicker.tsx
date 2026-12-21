import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import type { Language } from './catalog';
import { parseConversationList } from './conversations';
import type { Conversation } from './conversations';
import { groupRequest, parseGroups } from './groups';
import type { Group } from './groups';
import { interactionStyles } from './interactionStyles';
import { parseGroupMediaImage } from './mediaInteractions';
import { parsePrivateConversations } from './privateChatData';
import type { PrivateConversation } from './privateChatData';
import { usePhotoAgreement } from './Avatar';
import FeedbackDialog from './FeedbackDialog';
import { Text } from './ReadableText';
import { theme } from './theme';

const copy = {
  en: { title: 'Forward to', private: 'Private messages', groups: 'Groups', cancel: 'Cancel',
    loading: 'Loading destinations…', error: 'Could not load destinations or forward this message. Try again.',
    empty: 'No destinations available.', sent: 'Message forwarded.',
    agreement: 'I only share photos I have permission to share and respect the privacy of others.' },
  nl: { title: 'Doorsturen naar', private: 'Privéberichten', groups: 'Groepen', cancel: 'Annuleren',
    loading: 'Bestemmingen laden…', error: 'Bestemmingen laden of bericht doorsturen is niet gelukt. Probeer opnieuw.',
    empty: 'Geen bestemmingen beschikbaar.', sent: 'Bericht doorgestuurd.',
    agreement: 'Ik deel alleen foto’s waarvoor ik toestemming heb en houd rekening met de privacy van anderen.' },
} as const;

export default function ForwardPicker({ token, language, text, imagePath, onClose }: {
  token: string; language: Language; text: string; imagePath?: string; onClose: () => void;
}) {
  const t = copy[language];
  const [groups, setGroups] = useState<Group[]>([]);
  const [privateChats, setPrivateChats] = useState<PrivateConversation[]>([]);
  const [channels, setChannels] = useState<Conversation[] | null>(null);
  const [group, setGroup] = useState<Group | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const [error, setError] = useState(false);
  const [sent, setSent] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const agreement = usePhotoAgreement(token);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(false);
    Promise.all([
      groupRequest(token, 'groups/').then(parseGroups),
      groupRequest(token, 'private-conversations/').then(parsePrivateConversations),
    ]).then(([allGroups, chats]) => {
      if (active) { setGroups(allGroups.mine); setPrivateChats(chats); }
    }).catch((cause) => {
      console.warn('Forward destinations could not be loaded:', cause);
      if (active) setError(true);
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [token, attempt]);
  async function openGroup(value: Group) {
    setBusy(true);
    setError(false);
    try {
      const result = parseConversationList(await groupRequest(token, `groups/${value.id}/conversations/`));
      setGroup(value);
      setChannels(result.can_write ? result.conversations : []);
    } catch (cause) { console.warn('Forward channels could not be loaded:', cause); setError(true); }
    finally { setBusy(false); }
  }
  async function send(path: string) {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError(false);
    try {
      const image = imagePath ? (parseGroupMediaImage(await groupRequest(token, `${imagePath}?forward=1`))).slice('data:image/jpeg;base64,'.length) : null;
      await groupRequest(token, path, 'POST', { text, ...(image ? { image, rights_confirmed: true } : {}) });
      setSent(true);
    } catch (cause) { console.warn('Message could not be forwarded:', cause); setError(true); }
    finally { sending.current = false; setBusy(false); }
  }
  function button(label: string, action: () => void) {
    return <Pressable accessibilityRole="button" disabled={busy} onPress={action} style={interactionStyles.bar}>
      <Text style={interactionStyles.barLabel}>{label}</Text>
    </Pressable>;
  }
  function choose(path: string) {
    if (imagePath) void agreement.request(() => void send(path));
    else void send(path);
  }
  return <View style={styles.container}>
    <Text accessibilityRole="header">{t.title}</Text>
    <FeedbackDialog language={language} message={agreement.confirm ? t.agreement : ''}
      onClose={agreement.cancel} onConfirm={() => void agreement.accept()} />
    {loading ? <ActivityIndicator accessibilityLabel={t.loading} /> : null}
    {error || agreement.error ? <View><Text accessibilityRole="alert" style={styles.error}>{t.error}</Text>
      {button(language === 'nl' ? 'Opnieuw proberen' : 'Try again', () => setAttempt((value) => value + 1))}
    </View> : null}
    {sent ? <Text>{t.sent}</Text> : group && channels ? <>
      {button(t.groups, () => { setGroup(null); setChannels(null); })}
      <Text>{group.name}</Text>
      {!channels.length ? <Text>{t.empty}</Text> : null}
      {channels.map((item) => <View key={item.id}>{button(item.step_id
        ? `${language === 'nl' ? 'Stap' : 'Step'} ${item.step_id}` : item.name,
      () => choose(`groups/${group.id}/conversations/${item.id}/messages/`))}</View>)}
    </> : !loading && !error ? <>
      <Text>{t.private}</Text>
      {privateChats.map((item) => <View key={item.id}>{button(item.other.name || `#${item.other.id}`,
        () => choose(`private-conversations/${item.id}/messages/`))}</View>)}
      <Text>{t.groups}</Text>
      {groups.map((item) => <View key={item.id}>{button(item.name, () => void openGroup(item))}</View>)}
      {!groups.length && !privateChats.length ? <Text>{t.empty}</Text> : null}
    </> : null}
    {button(t.cancel, onClose)}
  </View>;
}

const styles = StyleSheet.create({
  container: { gap: 6, padding: 8, borderWidth: 1, borderColor: theme.line, borderRadius: 8 },
  error: { color: theme.error },
});
