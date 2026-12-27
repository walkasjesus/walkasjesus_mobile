import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import type { Language } from './catalog';
import { attendanceCounts, pollResponses } from './calendar';
import type { CalendarAnswer, CalendarEntry, CalendarSlot } from './calendar';
import { Text } from './ReadableText';
import { theme } from './theme';

const copy = {
  en: {
    help: 'Choose your availability for each date. Your answers are saved automatically.',
    yes: 'Yes', maybe: 'Maybe', no: 'No', missing: 'No answer',
    overview: 'Who can attend?', complete: 'All dates answered', partial: 'Partly answered', none: 'Not responded yet',
    you: 'You', member: 'Member {id}', showOverview: 'Show responses', hideOverview: 'Hide responses',
    comment: 'Optional comment', visibility: 'Current group members can see your comment. Select an answer first.',
    unsaved: 'Comment not saved yet. Leave the field to save it.', saving: 'Saving…',
    failed: 'Could not save. Check your connection and try again.', retry: 'Try again', discard: 'Discard comment changes',
    responseSummary: '{complete} completed · {partial} partly answered · {none} not responded',
    oldServer: 'Update the app server to show your saved answers and members who have not responded.',
  },
  nl: {
    help: 'Geef voor elke datum aan of je kunt. Je antwoorden worden automatisch opgeslagen.',
    yes: 'Ja', maybe: 'Misschien', no: 'Nee', missing: 'Geen antwoord',
    overview: 'Wie kan wanneer?', complete: 'Alle datums ingevuld', partial: 'Deels ingevuld', none: 'Nog niet gereageerd',
    you: 'Jij', member: 'Lid {id}', showOverview: 'Reacties tonen', hideOverview: 'Reacties verbergen',
    comment: 'Optionele opmerking', visibility: 'Huidige groepsleden kunnen je opmerking zien. Kies eerst een antwoord.',
    unsaved: 'Opmerking nog niet opgeslagen. Verlaat het veld om op te slaan.', saving: 'Opslaan…',
    failed: 'Opslaan is mislukt. Controleer je verbinding en probeer het opnieuw.', retry: 'Opnieuw proberen', discard: 'Wijzigingen in opmerking weggooien',
    responseSummary: '{complete} volledig · {partial} deels ingevuld · {none} nog niet gereageerd',
    oldServer: 'Werk de appserver bij om je opgeslagen antwoorden en leden die nog niet gereageerd hebben te tonen.',
  },
} as const;

type Vote = { option_id: number; answer: CalendarAnswer['answer']; comment?: string };
type Save = (vote: Vote) => Promise<boolean>;
type Dirty = (key: string, dirty: boolean, lost?: boolean) => void;

function PollOption({ entry, option, index, language, busy, onSave, onDirty }: {
  entry: CalendarEntry; option: CalendarSlot; index: number; language: Language; busy: boolean; onSave: Save; onDirty: Dirty;
}) {
  const t = copy[language];
  const own = option.votes.find((vote) => vote.user_id === entry.viewer_id);
  const [answer, setAnswer] = useState<CalendarAnswer['answer'] | null>(own?.answer ?? null);
  const [comment, setComment] = useState(own?.comment ?? '');
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const draft = useRef(comment);
  const baseline = useRef(comment);
  const dirtyRef = useRef(false);
  const savingRef = useRef(false);
  const dirtyCallback = useRef(onDirty);
  dirtyCallback.current = onDirty;
  const key = `${entry.id}:${option.id}`;
  const date = (value: string) => new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
  useEffect(() => {
    setAnswer(own?.answer ?? null);
    if (!dirtyRef.current) {
      baseline.current = own?.comment ?? '';
      draft.current = baseline.current;
      setComment(baseline.current);
    }
  }, [own?.answer, own?.comment]);
  useEffect(() => () => {
    if (dirtyRef.current) dirtyCallback.current(key, false, true);
  }, [key]);
  function markDirty(value: boolean) {
    dirtyRef.current = value;
    setDirty(value);
    onDirty(key, value);
  }
  async function saveComment() {
    if (!dirtyRef.current || savingRef.current || !answer) return;
    savingRef.current = true;
    setSaving(true);
    setFailed(false);
    const text = draft.current;
    const success = await onSave({ option_id: option.id, answer, comment: text });
    savingRef.current = false;
    setSaving(false);
    if (success) {
      baseline.current = text;
      markDirty(draft.current !== text);
    } else setFailed(true);
  }
  const counts = attendanceCounts(option.votes);
  return <View style={styles.slot}>
    <Text style={styles.heading}>{index + 1}. {date(option.starts_at)} – {date(option.ends_at)}</Text>
    <Text>{t.yes}: {counts.yes} · {t.maybe}: {counts.maybe} · {t.no}: {counts.no}</Text>
    {!entry.cancelled || dirty ? <>
      <View style={styles.row} accessibilityRole="radiogroup" accessibilityLabel={date(option.starts_at)}>
        {(['yes', 'maybe', 'no'] as const).map((value) => <Pressable key={value}
          accessibilityRole="radio" accessibilityLabel={`${date(option.starts_at)}: ${t[value]}`}
          accessibilityState={{ checked: answer === value, disabled: busy || dirty || saving || entry.cancelled || entry.viewer_id === null }}
          disabled={busy || dirty || saving || entry.cancelled || entry.viewer_id === null}
          onPress={() => {
            setFailed(false);
            void onSave({ option_id: option.id, answer: value }).then((success) => {
              if (success) setAnswer(value); else setFailed(true);
            });
          }} style={[styles.button, answer === value && styles.selected]}>
          <Text style={styles.buttonText}>{answer === value ? '✓ ' : ''}{t[value]}</Text>
        </Pressable>)}
      </View>
      <TextInput accessibilityLabel={`${t.comment}: ${date(option.starts_at)}`} placeholder={t.comment}
        value={comment} maxLength={250} editable={!!answer && !busy && !saving && !entry.cancelled}
        onChangeText={(text) => { draft.current = text; setComment(text); setFailed(false); markDirty(text !== baseline.current); }}
        onBlur={() => void saveComment()} onSubmitEditing={() => void saveComment()} style={styles.input} />
      {saving ? <Text accessibilityRole="status">{t.saving}</Text> : dirty ? <Text>{t.unsaved}</Text> : null}
      {failed ? <Text accessibilityRole="alert">{t.failed}</Text> : null}
      {failed && dirty && !entry.cancelled ? <Pressable accessibilityRole="button" onPress={() => void saveComment()} style={styles.button}>
        <Text style={styles.buttonText}>{t.retry}</Text>
      </Pressable> : null}
      {dirty && !saving && (failed || entry.cancelled) ? <Pressable accessibilityRole="button" onPress={() => {
        draft.current = baseline.current; setComment(baseline.current); setFailed(false); markDirty(false);
      }} style={styles.button}><Text style={styles.buttonText}>{t.discard}</Text></Pressable> : null}
    </> : null}
  </View>;
}

export default function CalendarPoll({ entry, language, busy, onSave, onDirty, compact = false }: {
  entry: CalendarEntry; language: Language; busy: boolean; onSave: Save; onDirty: Dirty; compact?: boolean;
}) {
  const t = copy[language];
  const [showOverview, setShowOverview] = useState(!compact);
  const responses = showOverview ? pollResponses(entry) : [];
  const counts = responses.map((member) => member.answers.filter((answer) => answer !== null).length);
  const date = (value: string) => new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
  return <View style={styles.container}>
    {!entry.cancelled && !compact ? <Text>{t.help}</Text> : null}
    {!entry.cancelled && !compact ? <Text style={styles.muted}>{t.visibility}</Text> : null}
    {entry.viewer_id === null ? <Text accessibilityRole="alert">{t.oldServer}</Text> : null}
    {entry.options.map((option, index) => <PollOption key={option.id} entry={entry} option={option} index={index}
      language={language} busy={busy} onSave={onSave} onDirty={onDirty} />)}
    {compact ? <Pressable accessibilityRole="button" accessibilityState={{ expanded: showOverview }}
      onPress={() => setShowOverview((value) => !value)} style={styles.button}>
      <Text style={styles.buttonText}>{showOverview ? t.hideOverview : t.showOverview}</Text>
    </Pressable> : null}
    {showOverview ? <>
      <Text accessibilityRole="header" style={styles.heading}>{t.overview}</Text>
      <Text>{t.responseSummary.replace('{complete}', String(counts.filter((count) => count === entry.options.length).length))
        .replace('{partial}', String(counts.filter((count) => count > 0 && count < entry.options.length).length))
        .replace('{none}', String(counts.filter((count) => count === 0).length))}</Text>
      {responses.map((member) => {
        const count = member.answers.filter((answer) => answer !== null).length;
        return <View key={member.id} style={styles.slot}>
          <Text style={styles.heading}>{member.name || t.member.replace('{id}', String(member.id))}
            {member.id === entry.viewer_id ? ` (${t.you})` : ''}</Text>
          <Text style={styles.muted}>{count === 0 ? t.none : count === entry.options.length ? t.complete : t.partial}</Text>
          {member.answers.map((answer, index) => {
            const option = entry.options[index];
            const comment = option.votes.find((vote) => vote.user_id === member.id)?.comment;
            return <Text key={option.id}>{index + 1}. {date(option.starts_at)}: {answer === null ? t.missing : t[answer]}
              {comment ? ` — ${comment}` : ''}</Text>;
          })}
        </View>;
      })}
    </> : null}
  </View>;
}

const styles = StyleSheet.create({
  container: { gap: 12 }, slot: { gap: 8, paddingTop: 10, borderTopWidth: 1, borderTopColor: theme.line },
  heading: { color: theme.heading, fontWeight: '600' }, muted: { color: theme.muted },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  button: { minHeight: 44, padding: 10, borderWidth: 1, borderColor: theme.goldDark, borderRadius: 7, justifyContent: 'center' },
  selected: { backgroundColor: theme.softGold, borderWidth: 2 },
  buttonText: { color: theme.goldDark },
  input: { minHeight: 44, padding: 10, borderWidth: 1, borderColor: theme.line, borderRadius: 7, color: theme.heading },
});
