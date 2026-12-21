import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { Language } from './catalog';
import { GroupRequestError, groupRequest, parsePreparation } from './groups';
import { Text, TextInput } from './ReadableText';
import { theme } from './theme';
import FeedbackDialog from './FeedbackDialog';
import { interactionStyles } from './interactionStyles';
import CompletionControls from './CompletionControls';
import { getProgress, setProgress as saveProgress } from './mediaInteractions';
import type { Progress } from './mediaInteractions';

const copy = {
  en: {
    title: 'Private preparation', help: 'Only you can see your notes.',
    loading: 'Loading preparation…', notes: 'Private notes',
    save: 'Save preparation', saved: 'Preparation saved.', retry: 'Try again',
    error: 'Could not load or save your preparation. Please try again.',
    forbidden: 'You no longer have access to this group.',
    allViewed: 'All viewed', allSkipped: 'All skipped',
    allHelp: 'Apply to all media and Bible references in this step.',
    progressLoading: 'Loading progress…', progressError: 'Could not load or save progress. Please try again.',
    unavailableMedia: 'Some older media cannot be marked because their identity is unavailable.',
  },
  nl: {
    title: 'Privévoorbereiding', help: 'Alleen jij kunt je notities zien.',
    loading: 'Voorbereiding laden…', notes: 'Privénotities',
    save: 'Voorbereiding opslaan', saved: 'Voorbereiding opgeslagen.', retry: 'Opnieuw proberen',
    error: 'Je voorbereiding kon niet worden geladen of opgeslagen. Probeer opnieuw.',
    forbidden: 'Je hebt geen toegang meer tot deze groep.',
    allViewed: 'Alles bekeken', allSkipped: 'Alles geskipped',
    allHelp: 'Pas toe op alle media en Bijbelverwijzingen van deze stap.',
    progressLoading: 'Voortgang laden…', progressError: 'Je voortgang kon niet worden geladen of opgeslagen. Probeer opnieuw.',
    unavailableMedia: 'Sommige oudere media kunnen niet worden gemarkeerd omdat hun identiteit ontbreekt.',
  },
} as const;

type Props = {
  language: Language; token: string; groupId: number; treatmentId: number; hasReferences: boolean;
  progress?: Progress; progressBusy?: boolean;
  onChangeProgress?: (keys: string[], status: 'viewed' | 'skipped' | 'pending') => void;
};

export default function PreparationPanel({ language, token, groupId, treatmentId, hasReferences,
  progress, progressBusy = false, onChangeProgress }: Props) {
  const t = copy[language];
  const path = `groups/${groupId}/treatments/${treatmentId}/preparation/`;
  const [notes, setNotes] = useState('');
  const [prepared, setPrepared] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState<'' | 'error' | 'forbidden'>('');
  const [saved, setSaved] = useState(false);
  const [feedback, setFeedback] = useState<'' | 'saved' | 'error' | 'forbidden'>('');
  const [ownProgress, setOwnProgress] = useState<Progress | null>(null);
  const [bulkError, setBulkError] = useState(false);
  const [bulkFeedback, setBulkFeedback] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkAttempt, setBulkAttempt] = useState(0);
  const externalProgress = progress !== undefined;
  const currentProgress = progress ?? ownProgress;

  useEffect(() => {
    let active = true;
    setBusy(true);
    setError('');
    groupRequest(token, path).then((value) => {
      const data = parsePreparation(value);
      if (active) {
        setNotes(data.notes);
        setPrepared(data.prepared);
        setLoaded(true);
      }
    }).catch((cause) => {
      if (active) {
        console.warn('Preparation could not be loaded');
        setError(cause instanceof GroupRequestError && (cause.status === 403 || cause.status === 404) ? 'forbidden' : 'error');
      }
    }).finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [token, path, attempt]);

  useEffect(() => {
    if (externalProgress) return;
    let active = true;
    setOwnProgress(null);
    setBulkError(false);
    getProgress({ token, groupId, treatmentId }).then((result) => {
      if (active) setOwnProgress(result);
    }).catch(() => {
      if (active) {
        console.warn('Preparation progress could not be loaded');
        setBulkError(true);
      }
    });
    return () => { active = false; };
  }, [token, groupId, treatmentId, externalProgress, bulkAttempt]);

  async function changeAll(keys: string[], status: 'viewed' | 'skipped' | 'pending') {
    if (onChangeProgress) {
      onChangeProgress(keys, status);
      return;
    }
    if (bulkBusy) return;
    setBulkBusy(true);
    setBulkError(false);
    try {
      setOwnProgress(await saveProgress({ token, groupId, treatmentId }, keys, status));
    } catch {
      console.warn('Preparation progress could not be saved');
      setBulkError(true);
      setBulkFeedback(true);
    } finally {
      setBulkBusy(false);
    }
  }

  async function save() {
    setBusy(true);
    setError('');
    setSaved(false);
    try {
      const result = parsePreparation(await groupRequest(token, path, 'PUT', { notes, prepared }));
      setNotes(result.notes);
      setPrepared(result.prepared);
      setSaved(true);
      setFeedback('saved');
    } catch (cause) {
      console.warn('Preparation could not be saved');
      const message = cause instanceof GroupRequestError && (cause.status === 403 || cause.status === 404) ? 'forbidden' : 'error';
      setError(message);
      setFeedback(message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.panel}>
      <Text accessibilityRole="header" style={styles.heading}>{t.title}</Text>
      <FeedbackDialog language={language} message={feedback ? t[feedback] : ''} onClose={() => setFeedback('')} />
      <FeedbackDialog language={language} message={bulkFeedback ? t.progressError : ''} onClose={() => setBulkFeedback(false)} />
      <Text style={styles.description}>{t.help}</Text>
      <Text style={styles.description}>{t.allHelp}</Text>
      {bulkError ? <>
        <Text accessibilityRole="alert" style={styles.error}>{t.progressError}</Text>
        <Pressable accessibilityRole="button" onPress={() => setBulkAttempt((value) => value + 1)} style={interactionStyles.bar}>
          <Text style={interactionStyles.barLabel}>{t.retry}</Text>
        </Pressable>
      </> : !currentProgress ? <Text style={styles.description}>{t.progressLoading}</Text> : null}
      {currentProgress ? <>
        <CompletionControls progress={currentProgress}
          keys={[...(hasReferences ? ['bible'] : []), ...currentProgress.media.flatMap((item) => item.id ? [item.id] : [])]}
          viewedLabel={t.allViewed} skippedLabel={t.allSkipped} busy={bulkBusy || progressBusy}
          onChange={(keys, status) => void changeAll(keys, status)} />
        {currentProgress.media.some((item) => item.id === null) ? <Text style={styles.description}>{t.unavailableMedia}</Text> : null}
      </> : null}
      {busy ? <Text style={styles.description}>{t.loading}</Text> : null}
      {error ? <Text accessibilityRole="alert" style={styles.error}>{t[error]}</Text> : null}
      {saved ? <Text style={styles.description}>{t.saved}</Text> : null}
      {loaded ? (
        <>
          <Text style={styles.label}>{t.notes}</Text>
          <TextInput accessibilityLabel={t.notes} value={notes} onChangeText={(value) => { setNotes(value); setSaved(false); }}
            editable={!busy} multiline maxLength={20000} style={styles.input} />
          <Pressable accessibilityRole="button" disabled={busy} onPress={() => void save()} style={interactionStyles.bar}>
            <Text style={interactionStyles.barLabel}>{t.save}</Text>
          </Pressable>
        </>
      ) : error ? (
        <Pressable accessibilityRole="button" disabled={busy} onPress={() => setAttempt((value) => value + 1)} style={interactionStyles.bar}>
          <Text style={interactionStyles.barLabel}>{t.retry}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { borderWidth: 1, borderColor: theme.line, borderRadius: 8, padding: 12, gap: 8 },
  heading: { color: theme.heading, fontWeight: '700' },
  label: { color: theme.heading, fontWeight: '600' },
  description: { color: theme.muted, lineHeight: 21 },
  error: { color: theme.error, lineHeight: 21 },
  input: { borderWidth: 1, borderColor: '#a99b7c', borderRadius: 7, padding: 10, minHeight: 100,
    textAlignVertical: 'top', color: theme.ink, backgroundColor: theme.surface },
});
