import { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import type { Language } from './catalog';
import { discussionRequest, markMessagesRead } from './mediaInteractions';
import type { Discussion, InteractionContext } from './mediaInteractions';
import Avatar, { useAvatars } from './Avatar';
import { Text, TextInput } from './ReadableText';
import { theme } from './theme';
import { MessageActions } from './MessagePresentation';
import FeedbackDialog from './FeedbackDialog';
import { interactionStyles } from './interactionStyles';
import { offlineClient } from './offline';
import ReportContribution from './ReportContribution';
import { useOffline } from './useOffline';
import type { ReportTarget } from './privacyData';

const copy = {
  en: { actions: 'Question actions', edit: 'Edit', remove: 'Delete', removeQuestion: 'Delete question', save: 'Save', cancel: 'Cancel',
    input: 'Edit question', confirm: 'Delete this question? Former members may retain their permitted historical version.' },
  nl: { actions: 'Vraagacties', edit: 'Bewerken', remove: 'Verwijderen', removeQuestion: 'Vraag verwijderen', save: 'Opslaan', cancel: 'Annuleren',
    input: 'Vraag bewerken', confirm: 'Deze vraag verwijderen? Oud-leden kunnen hun toegestane historische versie behouden.' },
} as const;

export default function GroupQuestions({ context, language, revision, unread, onRead }: {
  context: InteractionContext; language: Language; revision: number; unread: number; onRead: (unread: number) => void;
}) {
  const [items, setItems] = useState<Discussion['messages']>([]);
  const offline = useOffline();
  const [report, setReport] = useState<ReportTarget | null>(null);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [actions, setActions] = useState<Discussion['messages'][number] | null>(null);
  const [editing, setEditing] = useState<Discussion['messages'][number] | null>(null);
  const [text, setText] = useState('');
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const t = copy[language];
  const callback = useRef(onRead);
  callback.current = onRead;
  const avatars = useAvatars(context.token, items.map((item) => item.user_id), attempt);
  const { token, groupId, treatmentId } = context;
  useEffect(() => {
    let active = true;
    setError(false);
    setLoading(true);
    discussionRequest({ token, groupId, treatmentId }, null).then(async (value) => {
      if (!active) return;
      const questions = value.messages.filter((item) => item.reply_to === null && item.kind === 'question');
      setItems(questions);
      if (offlineClient().getState().offline) return;
      const result = await markMessagesRead({ token, groupId, treatmentId }, null, questions.filter((item) => !item.own).map((item) => item.id));
      if (active) callback.current(result.unread);
    }).catch((cause) => { console.warn('Group questions could not be loaded:', cause); if (active) setError(true); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [token, groupId, treatmentId, revision, unread, attempt]);
  async function change(id: number, method: 'PATCH' | 'DELETE') {
    setBusy(true); setError(false);
    try {
      await discussionRequest(context, null, { id, ...(method === 'PATCH' ? { text: text.trim() } : {}) }, method);
      setEditing(null); setDeleteId(null); setAttempt((value) => value + 1);
    } catch (cause) {
      console.warn('Group question could not be changed:', cause); setError(true);
    } finally { setBusy(false); }
  }
  return <View style={styles.list}>
    {report ? <ReportContribution token={token} language={language} target={report} onClose={() => setReport(null)} /> : null}
    <Text accessibilityRole="header" style={styles.title}>{language === 'nl' ? 'Vragen van de groep' : 'Group questions'}</Text>
    {loading ? <Text>{language === 'nl' ? 'Groepsvragen laden…' : 'Loading group questions…'}</Text> :
      !error && !items.length ? <Text>{language === 'nl' ? 'Nog geen vragen gedeeld.' : 'No questions shared yet.'}</Text> : null}
    {error || avatars.error ? <Pressable accessibilityRole="button" onPress={() => setAttempt((value) => value + 1)}>
      <Text accessibilityRole="alert" style={styles.error}>{language === 'nl' ? 'Groepsvragen of avatars laden mislukt. Opnieuw proberen.' : 'Questions or avatars could not be loaded. Try again.'}</Text>
    </Pressable> : null}
    {items.map((item) => <View key={item.id} style={styles.question}>
      <Pressable style={styles.questionContent} disabled={busy}
        accessibilityRole="button" accessibilityLabel={`${item.text}. ${t.actions}`}
        onLongPress={() => setActions(item)} onAccessibilityAction={() => setActions(item)}
        accessibilityActions={[{ name: 'activate', label: t.actions }]}
        onPress={(event) => { if ('detail' in event.nativeEvent && event.nativeEvent.detail === 0) setActions(item); }}>
        <Avatar name={item.name} data={avatars.values[item.user_id]} />
        <View style={styles.content}><Text style={styles.author}>{item.name || (language === 'nl' ? 'Groepslid' : 'Group member')}</Text>
          <Text>{item.text}</Text></View>
      </Pressable>
      {item.can_delete && !offline.offline ? <Pressable accessibilityRole="button"
        accessibilityLabel={`${t.removeQuestion}: ${item.text}`} accessibilityState={{ disabled: busy }}
        disabled={busy} style={styles.remove} onPress={() => setDeleteId(item.id)}>
        <Text style={styles.removeText} accessible={false}>×</Text>
      </Pressable> : null}
    </View>)}
    {actions ? <MessageActions language={language} onClose={() => setActions(null)} actions={[
      ...(actions.own && !offline.offline ? [{ label: t.edit, onPress: () => { setEditing(actions); setText(actions.text); setActions(null); } }] : []),
      ...(actions.can_delete && !offline.offline ? [{ label: t.remove, onPress: () => { setDeleteId(actions.id); setActions(null); } }] : []),
      { label: language === 'nl' ? 'Melden' : 'Report', onPress: () => {
        setReport({ kind: 'media', id: actions.id, text: actions.text }); setActions(null);
      } },
    ]} /> : null}
    <Modal visible={editing !== null} transparent onRequestClose={() => { if (!busy) setEditing(null); }}>
      <View style={styles.backdrop}><View style={styles.editor}>
        <TextInput value={text} onChangeText={setText} accessibilityLabel={t.input} maxLength={256} multiline style={styles.input} />
        {error ? <Text accessibilityRole="alert" style={styles.error}>{language === 'nl' ? 'Opslaan mislukt. Probeer opnieuw.' : 'Saving failed. Try again.'}</Text> : null}
        <Pressable accessibilityRole="button" disabled={busy || !text.trim()} style={interactionStyles.bar}
          onPress={() => { if (editing) void change(editing.id, 'PATCH'); }}><Text>{t.save}</Text></Pressable>
        <Pressable accessibilityRole="button" disabled={busy} style={interactionStyles.bar}
          onPress={() => setEditing(null)}><Text>{t.cancel}</Text></Pressable>
      </View></View>
    </Modal>
    <FeedbackDialog language={language} message={deleteId !== null ? t.confirm : ''}
      onClose={() => { if (!busy) setDeleteId(null); }}
      onConfirm={() => { if (deleteId !== null && !busy) void change(deleteId, 'DELETE'); }} />
  </View>;
}

const styles = StyleSheet.create({
  list: { gap: 10 }, title: { color: theme.heading, fontWeight: '700' },
  question: { flexDirection: 'row', gap: 10, paddingVertical: 8, borderBottomWidth: 1, borderColor: theme.line },
  questionContent: { flex: 1, minWidth: 0, flexDirection: 'row', gap: 10 },
  remove: { width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', alignSelf: 'flex-start' },
  removeText: { color: theme.error, fontSize: 26, fontWeight: '700' },
  content: { flex: 1, minWidth: 0 }, author: { color: theme.muted, fontSize: 12 }, error: { color: theme.error },
  backdrop: { flex: 1, justifyContent: 'center', padding: 20, backgroundColor: 'rgba(0,0,0,0.35)' },
  editor: { padding: 15, backgroundColor: theme.surface, borderRadius: 10, gap: 10 },
  input: { borderWidth: 1, borderColor: theme.line, borderRadius: 7, minHeight: 80, padding: 10 },
});
