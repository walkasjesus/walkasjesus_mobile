import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { Language } from './catalog';
import FeedbackDialog from './FeedbackDialog';
import { groupRequest } from './groups';
import { interactionStyles } from './interactionStyles';
import { Text, TextInput } from './ReadableText';
import { theme } from './theme';

type Props = { token: string; stepId: number; language: Language };
type Status = 'unsent' | 'failed' | 'pending' | 'approved' | 'rejected';
type Proposal = { id: number; text: string; status: Status; reason: string };
const states: Status[] = ['unsent', 'failed', 'pending', 'approved', 'rejected'];
const copy = {
  en: {
    title: 'Propose a question', hint: 'Your proposal is reviewed before publication.',
    input: 'Your question', submit: 'Send for review', refresh: 'Retry or refresh status',
    confirm: 'Share your question, its language, the step number and your profile name with the website reviewer? Your profile name will not be published automatically. Do not include personal information in the question. No group or chat details are shared. Confirm that you may share the question and permit its review, translation and publication.',
    error: 'The proposal or its status could not be saved or loaded. Check your profile name and try again.',
    empty: 'You have not proposed any questions for this step.', loading: 'Loading proposals…',
    states: { unsent: 'Not yet sent', failed: 'Sending failed', pending: 'Awaiting review', approved: 'Approved', rejected: 'Rejected' },
  },
  nl: {
    title: 'Vraag voorstellen', hint: 'Je voorstel wordt beoordeeld voordat het wordt gepubliceerd.',
    input: 'Je vraag', submit: 'Versturen voor beoordeling', refresh: 'Opnieuw proberen of status verversen',
    confirm: 'Je vraag, de taal, het stapnummer en je profielnaam delen met de websitebeoordelaar? Je profielnaam wordt niet automatisch gepubliceerd. Zet geen persoonlijke gegevens in je vraag. Er worden geen groeps- of chatgegevens gedeeld. Bevestig dat je de vraag mag delen en toestemming geeft voor beoordeling, vertaling en publicatie.',
    error: 'Het voorstel of de status kon niet worden opgeslagen of geladen. Controleer je profielnaam en probeer opnieuw.',
    empty: 'Je hebt voor deze stap nog geen vragen voorgesteld.', loading: 'Voorstellen laden…',
    states: { unsent: 'Nog niet verzonden', failed: 'Verzenden mislukt', pending: 'Wacht op beoordeling', approved: 'Goedgekeurd', rejected: 'Afgewezen' },
  },
} as const;

function parseProposals(value: unknown): Proposal[] {
  if (!Array.isArray(value)) throw new Error('Invalid question proposals');
  return value.map((item: unknown) => {
    if (!item || typeof item !== 'object' || !('id' in item) || typeof item.id !== 'number' ||
        !Number.isSafeInteger(item.id) || item.id < 1 || !('text' in item) || typeof item.text !== 'string' ||
        !('reason' in item) || typeof item.reason !== 'string' || !('status' in item) ||
        typeof item.status !== 'string') throw new Error('Invalid question proposal');
    const status = states.find((value) => value === item.status);
    if (!status) throw new Error('Invalid question proposal status');
    return { id: item.id, text: item.text, status, reason: item.reason };
  });
}

export default function QuestionProposals({ token, stepId, language }: Props) {
  const t = copy[language];
  const path = `steps/${stepId}/question-proposals/`;
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Proposal[] | null>(null);
  const [text, setText] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!open) return;
    let current = true;
    setItems(null);
    groupRequest(token, path).then(parseProposals).then((value) => {
      if (current) setItems(value);
    }).catch((cause) => {
      console.warn('Question proposals could not be loaded:', cause);
      if (current) setError(true);
    });
    return () => { current = false; };
  }, [open, token, path, attempt]);

  async function submit() {
    setConfirm(false);
    setBusy(true);
    setError(false);
    try {
      await groupRequest(token, path, 'POST', { text: text.trim(), language, confirmed: true });
      setText('');
    } catch (cause) {
      console.warn('Question proposal could not be sent:', cause);
      setError(true);
    } finally {
      setBusy(false);
      setAttempt((value) => value + 1);
    }
  }

  async function refresh(id: number) {
    setBusy(true);
    setError(false);
    try {
      await groupRequest(token, `${path}${id}/refresh/`, 'POST');
      setAttempt((value) => value + 1);
    } catch (cause) {
      console.warn('Question proposal status could not be refreshed:', cause);
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return <View style={styles.container}>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }}
      onPress={() => setOpen(!open)} style={interactionStyles.bar}>
      <Text style={interactionStyles.barLabel}>{t.title}</Text>
      <Text style={interactionStyles.barIcon}>{open ? '−' : '+'}</Text>
    </Pressable>
    {open ? <View style={styles.body}>
      <Text style={styles.text}>{t.hint}</Text>
      <TextInput accessibilityLabel={t.input} placeholder={t.input} value={text}
        onChangeText={setText} multiline maxLength={256} style={styles.input} />
      <Pressable accessibilityRole="button" disabled={busy || !text.trim()} style={interactionStyles.bar}
        onPress={() => setConfirm(true)}>
        <Text style={interactionStyles.barLabel}>{t.submit}</Text>
      </Pressable>
      {error ? <Pressable accessibilityRole="button" onPress={() => { setError(false); setAttempt((value) => value + 1); }}>
        <Text accessibilityRole="alert" style={styles.error}>{t.error}</Text>
      </Pressable> : null}
      {items === null && !error ? <Text style={styles.text}>{t.loading}</Text> : null}
      {items?.length === 0 ? <Text style={styles.text}>{t.empty}</Text> : null}
      {items?.map((item) => <View key={item.id} style={styles.item}>
        <Text style={styles.text}>{item.text}</Text>
        <Text style={styles.text}>{t.states[item.status]}{item.reason ? `: ${item.reason}` : ''}</Text>
        {item.status !== 'approved' && item.status !== 'rejected' ? <Pressable accessibilityRole="button"
          disabled={busy} onPress={() => refresh(item.id)}>
          <Text style={styles.link}>{t.refresh}</Text>
        </Pressable> : null}
      </View>)}
    </View> : null}
    <FeedbackDialog language={language} message={confirm ? t.confirm : ''} onClose={() => setConfirm(false)}
      onConfirm={submit} />
  </View>;
}

const styles = StyleSheet.create({
  container: { marginTop: 12 },
  body: { paddingVertical: 12, gap: 10 },
  text: { color: theme.ink },
  input: { borderWidth: 1, borderColor: theme.line, borderRadius: 8, padding: 10, minHeight: 65, color: theme.ink },
  item: { paddingVertical: 8, gap: 5, borderBottomWidth: 1, borderBottomColor: theme.line },
  link: { color: theme.goldDark, paddingVertical: 6 },
  error: { color: theme.error },
});
