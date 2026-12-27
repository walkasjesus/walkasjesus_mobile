import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { Language } from './catalog';
import { attendanceCounts, pollResponses } from './calendar';
import type { CalendarAnswer, CalendarEntry } from './calendar';
import { Text } from './ReadableText';
import { theme } from './theme';

const copy = {
  en: {
    help: 'Choose your availability for every date, then save all answers together.',
    yes: 'Yes', maybe: 'Maybe', no: 'No', missing: 'No answer', save: 'Save answers',
    overview: 'Who can attend?', complete: 'All dates answered', partial: 'Partly answered', none: 'Not responded yet',
    incomplete: 'Choose Yes, Maybe or No for every date before saving.', you: 'You', member: 'Member {id}',
    responseSummary: '{complete} completed · {partial} partly answered · {none} not responded',
    oldServer: 'Update the app server to show your saved answers and members who have not responded.',
  },
  nl: {
    help: 'Geef voor elke datum aan of je kunt. Sla daarna alle antwoorden samen op.',
    yes: 'Ja', maybe: 'Misschien', no: 'Nee', missing: 'Geen antwoord', save: 'Antwoorden opslaan',
    overview: 'Wie kan wanneer?', complete: 'Alle datums ingevuld', partial: 'Deels ingevuld', none: 'Nog niet gereageerd',
    incomplete: 'Kies voor elke datum Ja, Misschien of Nee voordat je opslaat.', you: 'Jij', member: 'Lid {id}',
    responseSummary: '{complete} volledig · {partial} deels ingevuld · {none} nog niet gereageerd',
    oldServer: 'Werk de appserver bij om je opgeslagen antwoorden en leden die nog niet gereageerd hebben te tonen.',
  },
} as const;

export default function CalendarPoll({ entry, language, busy, onSave }: {
  entry: CalendarEntry; language: Language; busy: boolean;
  onSave: (answers: { option_id: number; answer: CalendarAnswer['answer'] }[]) => Promise<boolean>;
}) {
  const t = copy[language];
  const [draft, setDraft] = useState<Record<number, CalendarAnswer['answer']>>(() =>
    Object.fromEntries(entry.options.flatMap((option) => {
      const vote = option.votes.find((item) => item.user_id === entry.viewer_id);
      return vote ? [[option.id, vote.answer]] : [];
    })));
  const complete = entry.options.every((option) => draft[option.id]);
  const responses = pollResponses(entry);
  const counts = responses.map((member) => member.answers.filter((answer) => answer !== null).length);
  const date = (value: string) => new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
  return <View style={styles.container}>
    {!entry.cancelled ? <Text>{t.help}</Text> : null}
    {entry.viewer_id === null ? <Text accessibilityRole="alert">{t.oldServer}</Text> : null}
    {entry.options.map((option, index) => {
      const counts = attendanceCounts(option.votes);
      return <View key={option.id} style={styles.slot}>
        <Text style={styles.heading}>{index + 1}. {date(option.starts_at)} – {date(option.ends_at)}</Text>
        <Text>{t.yes}: {counts.yes} · {t.maybe}: {counts.maybe} · {t.no}: {counts.no}</Text>
        {!entry.cancelled ? <View style={styles.row} accessibilityRole="radiogroup" accessibilityLabel={date(option.starts_at)}>
          {(['yes', 'maybe', 'no'] as const).map((answer) => <Pressable key={answer}
            accessibilityRole="radio" accessibilityLabel={`${date(option.starts_at)}: ${t[answer]}`}
            accessibilityState={{ checked: draft[option.id] === answer, disabled: busy }} disabled={busy}
            onPress={() => setDraft((value) => ({ ...value, [option.id]: answer }))}
            style={[styles.button, draft[option.id] === answer && styles.selected]}>
            <Text style={styles.buttonText}>{draft[option.id] === answer ? '✓ ' : ''}{t[answer]}</Text>
          </Pressable>)}
        </View> : null}
      </View>;
    })}
    {!entry.cancelled ? <>
      {!complete ? <Text style={styles.muted}>{t.incomplete}</Text> : null}
      <Pressable accessibilityRole="button" accessibilityState={{ disabled: busy || !complete }}
        disabled={busy || !complete} style={[styles.button, styles.selected]}
        onPress={() => void onSave(entry.options.map((option) => ({ option_id: option.id, answer: draft[option.id] })))}>
        <Text style={styles.buttonText}>{t.save}</Text>
      </Pressable>
    </> : null}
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
        {member.answers.map((answer, index) => <Text key={entry.options[index].id}>
          {index + 1}. {date(entry.options[index].starts_at)}: {answer === null ? t.missing : t[answer]}
        </Text>)}
      </View>;
    })}
  </View>;
}

const styles = StyleSheet.create({
  container: { gap: 12 }, slot: { gap: 8, paddingTop: 10, borderTopWidth: 1, borderTopColor: theme.line },
  heading: { color: theme.heading, fontWeight: '600' }, muted: { color: theme.muted },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  button: { minHeight: 44, padding: 10, borderWidth: 1, borderColor: theme.goldDark, borderRadius: 7, justifyContent: 'center' },
  selected: { backgroundColor: theme.softGold, borderWidth: 2 },
  buttonText: { color: theme.goldDark },
});
