import { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import type { Language } from './catalog';
import { GroupRequestError, groupRequest, parsePreparation } from './groups';
import { Text } from './ReadableText';
import { theme } from './theme';
import FeedbackDialog from './FeedbackDialog';
import { interactionStyles } from './interactionStyles';
import KeyboardAwareView from './KeyboardAwareView';
import CompletionControls from './CompletionControls';
import { getProgress, setProgress as saveProgress } from './mediaInteractions';
import type { Progress } from './mediaInteractions';
import NotesEditor from './NotesEditor';
import { notesText, parseNotes, plainNotes } from './richNotes';
import type { NotesDocument } from './richNotes';
import { useOffline } from './useOffline';
import { offlineClient } from './offline';

const copy = {
  en: {
    title: 'Private preparation', help: 'Only you can see your notes.',
    loading: 'Loading preparation…', notes: 'Private notes',
    readOnly: 'Archive: read-only.',
    save: 'Save preparation', saved: 'Preparation saved.', retry: 'Try again',
    error: 'Could not load or save your preparation. Please try again.',
    forbidden: 'You no longer have access to this group.',
    allViewed: 'All viewed', allSkipped: 'All skipped',
    allHelp: 'Apply to all media and Bible references in this step.',
    progressLoading: 'Loading progress…', progressError: 'Could not load or save progress. Please try again.',
    unavailableMedia: 'Some older media cannot be marked because their identity is unavailable.',
    cancel: 'Cancel', editorError: 'The notes editor could not be used, or your notes exceed 20000 characters. Reopen it to try again.',
  },
  nl: {
    title: 'Privé notities', help: 'Alleen jij kunt je notities zien.',
    loading: 'Voorbereiding laden…', notes: 'Mijn aantekeningen',
    readOnly: 'Archief: alleen lezen.',
    save: 'Voorbereiding opslaan', saved: 'Voorbereiding opgeslagen.', retry: 'Opnieuw proberen',
    error: 'Je voorbereiding kon niet worden geladen of opgeslagen. Probeer opnieuw.',
    forbidden: 'Je hebt geen toegang meer tot deze groep.',
    allViewed: 'Alles bekeken', allSkipped: 'Alles geskipped',
    allHelp: 'Pas toe op alle media en Bijbelverwijzingen van deze stap.',
    progressLoading: 'Voortgang laden…', progressError: 'Je voortgang kon niet worden geladen of opgeslagen. Probeer opnieuw.',
    unavailableMedia: 'Sommige oudere media kunnen niet worden gemarkeerd omdat hun identiteit ontbreekt.',
    cancel: 'Annuleren', editorError: 'De notitie-editor werkt niet of je aantekeningen bevatten meer dan 20000 tekens. Open opnieuw om het nogmaals te proberen.',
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
  const offline = useOffline();
  const path = `groups/${groupId}/treatments/${treatmentId}/preparation/`;
  const [notes, setNotes] = useState('');
  const [document, setDocument] = useState<NotesDocument | null>(null);
  const [draftDocument, setDraftDocument] = useState<NotesDocument | null>(null);
  const [editing, setEditing] = useState(false);
  const [editorError, setEditorError] = useState(false);
  const [prepared, setPrepared] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [fresh, setFresh] = useState(false);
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
  const canWrite = currentProgress?.can_write === true && !offline.offline && fresh;

  useEffect(() => {
    let active = true;
    setBusy(true);
    setFresh(false);
    setError('');
    groupRequest(token, path, 'GET', undefined, { validate: parsePreparation }).then((value) => {
      const data = parsePreparation(value);
      if (active) {
        const latestDocument = data.notes_document === null ? plainNotes(data.notes) : parseNotes(data.notes_document);
        setNotes(data.notes);
        setDocument(latestDocument);
        setDraftDocument(latestDocument);
        setPrepared(data.prepared);
        setLoaded(true);
        setFresh(!offlineClient().isOfflineCopy(value));
      }
    }).catch((cause) => {
      if (active) {
        console.warn('Preparation could not be loaded');
        setError(cause instanceof GroupRequestError && (cause.status === 403 || cause.status === 404) ? 'forbidden' : 'error');
      }
    }).finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [token, path, attempt, offline.offline]);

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

  async function save(value: NotesDocument) {
    setBusy(true);
    setError('');
    setSaved(false);
    try {
      const result = parsePreparation(await groupRequest(token, path, 'PUT', { notes: notesText(value), prepared, notes_document: value },
        { cacheResponse: true, validate: parsePreparation }));
      setNotes(result.notes);
      setPrepared(result.prepared);
      setDocument(result.notes_document === null ? plainNotes(result.notes) : parseNotes(result.notes_document));
      setEditing(false);
      setSaved(true);
      setFeedback('saved');
    } catch (cause) {
      console.warn('Preparation could not be saved');
      const message = cause instanceof GroupRequestError && (cause.status === 403 || cause.status === 404) ? 'forbidden' : 'error';
      setError(message);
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
      {currentProgress && !currentProgress.can_write ? <Text style={styles.description}>{t.readOnly}</Text> : null}
      <Text style={styles.description}>{t.allHelp}</Text>
      {bulkError ? <>
        <Text accessibilityRole="alert" style={styles.error}>{t.progressError}</Text>
        <Pressable accessibilityRole="button" onPress={() => setBulkAttempt((value) => value + 1)} style={interactionStyles.bar}>
          <Text style={interactionStyles.barLabel}>{t.retry}</Text>
        </Pressable>
      </> : !currentProgress ? <Text style={styles.description}>{t.progressLoading}</Text> : null}
      {currentProgress ? <>
        <CompletionControls progress={{ ...currentProgress, can_write: canWrite }}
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
          <Pressable accessibilityRole="button" disabled={busy} onPress={() => {
            setDraftDocument(document); setEditorError(false); setEditing(true); setSaved(false);
          }} style={interactionStyles.bar}>
            <Text style={interactionStyles.barLabel}>{t.notes}</Text>
          </Pressable>
          {notes ? <Text numberOfLines={3} style={styles.description}>{notes}</Text> : null}
          <Modal visible={editing} animationType="slide" onRequestClose={() => { if (!busy) setEditing(false); }}>
            <KeyboardAwareView style={styles.editor}>
              <Text accessibilityRole="header" style={styles.heading}>{t.notes}</Text>
              <View style={styles.editorActions}>
                <Pressable accessibilityRole="button" disabled={busy} style={styles.editorButton} onPress={() => setEditing(false)}><Text>{t.cancel}</Text></Pressable>
                {canWrite ? <Pressable accessibilityRole="button" disabled={busy || editorError || !draftDocument} style={styles.editorButton}
                  onPress={() => { if (draftDocument) void save(draftDocument); }}><Text>{t.save}</Text></Pressable> : null}
              </View>
              {editorError ? <Text accessibilityRole="alert" style={styles.error}>{t.editorError}</Text> : null}
              {error ? <Text accessibilityRole="alert" style={styles.error}>{t[error]}</Text> : null}
              {editing && document ? <NotesEditor initial={document} language={language} readOnly={!canWrite} onChange={(value) => {
                setDraftDocument(value); setEditorError(false);
              }} onError={() => setEditorError(true)} /> : null}
            </KeyboardAwareView>
          </Modal>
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
  editor: { flex: 1, paddingTop: 40, backgroundColor: theme.surface },
  editorActions: { flexDirection: 'row', justifyContent: 'space-between', padding: 8, gap: 8 },
  editorButton: { minHeight: 44, flexShrink: 1, justifyContent: 'center', padding: 8 },
  panel: { borderWidth: 1, borderColor: theme.line, borderRadius: 8, padding: 12, gap: 8 },
  heading: { color: theme.heading, fontWeight: '700' },
  description: { color: theme.muted, lineHeight: 21 },
  error: { color: theme.error, lineHeight: 21 },
});
