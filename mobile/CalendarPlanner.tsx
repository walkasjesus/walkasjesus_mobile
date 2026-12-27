import { useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import type { Language, Step } from './catalog';
import { searchSteps } from './catalog';
import type { CalendarEntry } from './calendar';
import { calendarDate, calendarInputTime, calendarStep, localCalendarTime, planningDefaults, shiftCalendarDate } from './calendar';
import type { Group } from './groups';
import CalendarMonth from './CalendarMonth';
import { Text, TextInput } from './ReadableText';
import { theme } from './theme';
import { CheckIndicator } from './StatusIndicators';

export type CalendarPlan = { entry: CalendarEntry | null; day: string | null; kind: 'event' | 'poll' };
type Slot = { day: string; endDay: string; start: string; end: string };
const copy = {
  en: {
    event: 'Meeting', poll: 'Date poll', title: 'Title', location: 'Location', date: 'Date', endDate: 'End date', start: 'Start', end: 'End',
    step: 'Step (optional)', noStep: 'No step', search: 'Search step number or title', noResults: 'No matching steps.',
    stepHelp: 'A selected step is also proposed to the group leaders.', save: 'Save', close: 'Close',
    option: 'Date option', add: 'Add an alternative date', remove: 'Remove option', repeat: 'Plan a series',
    count: 'Number of meetings (1–52)', interval: 'Repeat every … weeks (1–52)', preview: 'Planned dates',
    seriesHelp: 'Each meeting has its own poll and is confirmed separately.',
    editHelp: 'You are editing only this meeting. Changing its time clears attendance responses.',
    invalid: 'Check the title, location, dates and times. Use a valid time such as 19:30; the end must follow the start.',
  },
  nl: {
    event: 'Afspraak', poll: 'Datumprikker', title: 'Titel', location: 'Locatie', date: 'Datum', endDate: 'Einddatum', start: 'Begin', end: 'Einde',
    step: 'Stap (optioneel)', noStep: 'Geen stap', search: 'Zoek op stapnummer of titel', noResults: 'Geen stappen gevonden.',
    stepHelp: 'Een gekozen stap wordt ook voorgedragen aan de groepsleiders.', save: 'Opslaan', close: 'Sluiten',
    option: 'Datumoptie', add: 'Alternatieve datum toevoegen', remove: 'Optie verwijderen', repeat: 'Een reeks plannen',
    count: 'Aantal bijeenkomsten (1–52)', interval: 'Herhaal iedere … weken (1–52)', preview: 'Geplande datums',
    seriesHelp: 'Elke bijeenkomst krijgt een eigen datumprikker en wordt apart bevestigd.',
    editHelp: 'Je wijzigt alleen deze afspraak. Bij een andere tijd vervallen de aanwezigheidsreacties.',
    invalid: 'Controleer titel, locatie, datums en tijden. Gebruik een geldige tijd zoals 19:30; het einde moet na het begin liggen.',
  },
} as const;

export default function CalendarPlanner({ plan, group, steps, language, busy, error, onSave, onClose }: {
  plan: CalendarPlan; group: Group; steps: Step[]; language: Language; busy: boolean; error: string;
  onSave: (body: object) => Promise<void>; onClose: () => void;
}) {
  const t = copy[language];
  const zone = useRef(Intl.DateTimeFormat().resolvedOptions().timeZone).current;
  const defaults = planningDefaults(group, plan.day, calendarDate(new Date().toISOString(), zone));
  const entry = plan.entry;
  const [kind, setKind] = useState(plan.kind);
  const [title, setTitle] = useState(entry?.title ?? group.name);
  const [location, setLocation] = useState(entry?.location ?? group.city);
  const [step, setStep] = useState<number | null>(entry?.step_id ?? null);
  const [query, setQuery] = useState('');
  const [chooseStep, setChooseStep] = useState(false);
  const [repeat, setRepeat] = useState(false);
  const [count, setCount] = useState('10');
  const [interval, setInterval] = useState(String(defaults.intervalWeeks));
  const [invalid, setInvalid] = useState(false);
  const [datePicker, setDatePicker] = useState<{ index: number; end: boolean } | null>(null);
  const [pickerMonth, setPickerMonth] = useState(defaults.day.slice(0, 7));
  const [slots, setSlots] = useState<Slot[]>(() => entry?.starts_at && entry.ends_at ? [{
    day: calendarDate(entry.starts_at, zone),
    endDay: calendarDate(entry.ends_at, zone),
    start: localCalendarTime(entry.starts_at, zone).slice(11),
    end: localCalendarTime(entry.ends_at, zone).slice(11),
  }] : [{ day: defaults.day, endDay: defaults.day, start: defaults.start, end: defaults.end }]);
  // This is a per-form retry key, not an authentication credential.
  const requestKey = useRef(`${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`).current;
  const time = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
  const countValue = repeat ? Number(count) : 1;
  const intervalValue = repeat ? Number(interval) : 1;
  const validSeries = Number.isInteger(countValue) && countValue >= 1 && countValue <= 52 &&
    Number.isInteger(intervalValue) && intervalValue >= 1 && intervalValue <= 52;
  const dateLabel = (day: string) => new Intl.DateTimeFormat(language, { dateStyle: 'full', timeZone: 'UTC' }).format(new Date(`${day}T12:00:00Z`));
  const filtered = /^\d+$/.test(query.trim()) ? steps.filter((item) => String(item.id).includes(query.trim())) : searchSteps(steps, query);
  const selectedStep = entry && entry.step_id === step ? calendarStep(entry, language) : steps.find((item) => item.id === step);
  function updateSlot(index: number, patch: Partial<Slot>) {
    setSlots((current) => current.map((slot, i) => i === index ? { ...slot, ...patch } : slot));
  }
  async function save() {
    const activeSlots = kind === 'poll' ? slots : slots.slice(0, 1);
    if (!title.trim() || !location.trim() || !validSeries || activeSlots.some((slot) =>
      !time.test(slot.start) || !time.test(slot.end))) {
      setInvalid(true); return;
    }
    setInvalid(false);
    const encoded = activeSlots.map((slot) => {
      const preserve = (value: string | null | undefined, local: string) =>
        value && localCalendarTime(value, zone) === local ? calendarInputTime(value, zone) : local;
      return { starts_at: preserve(entry?.starts_at, `${slot.day} ${slot.start}`),
        ends_at: preserve(entry?.ends_at, `${slot.endDay} ${slot.end}`) };
    });
    await onSave({
      title: title.trim(), location: location.trim(), timezone: zone, step_id: step, kind,
      ...(kind === 'poll' ? { options: encoded } : encoded[0]),
      ...(!entry ? { request_key: requestKey, ...(repeat ? { recurrence: { count: countValue, interval_weeks: intervalValue } } : {}) } : {}),
    });
  }
  const button = (label: string, action: () => void, selected = false) => <Pressable accessibilityRole="button"
    accessibilityState={{ disabled: busy, selected }} disabled={busy} onPress={action} style={[styles.button, selected && styles.selected]}>
    <Text style={styles.buttonText}>{label}</Text>
  </Pressable>;
  const input = (label: string, value: string, change: (value: string) => void, numeric = false) => <View style={styles.field}>
    <Text style={styles.label}>{label}</Text><TextInput accessibilityLabel={label} value={value}
      onChangeText={change} editable={!busy} style={styles.input} inputMode={numeric ? 'numeric' : 'text'} />
  </View>;
  return <View style={styles.form}>
    <Text accessibilityRole="header" style={styles.heading}>{t[kind]}</Text>
    {!entry ? <View style={styles.row}>{button(t.event, () => setKind('event'), kind === 'event')}
      {button(t.poll, () => setKind('poll'), kind === 'poll')}</View> : <Text style={styles.help}>{t.editHelp}</Text>}
    {error || invalid ? <Text accessibilityRole="alert" style={styles.error}>{error || t.invalid}</Text> : null}
    {input(t.title, title, setTitle)}
    {input(t.location, location, setLocation)}
    <Text style={styles.label}>{t.step}</Text>
    {button(selectedStep ? `${step} - ${selectedStep.title}` : t.noStep, () => setChooseStep((value) => !value))}
    {chooseStep ? <View style={styles.field}>
      {input(t.search, query, setQuery)}
      <ScrollView style={styles.stepList} nestedScrollEnabled keyboardShouldPersistTaps="handled">
        {button(t.noStep, () => { setStep(null); setChooseStep(false); })}
        {filtered.map((item) => <Pressable key={item.id} accessibilityRole="button"
          accessibilityLabel={`${item.id} - ${item.title}`} disabled={busy}
          onPress={() => { setStep(item.id); setChooseStep(false); }} style={[styles.button, styles.stepChoice]}>
          <Text style={styles.stepNumber}>{item.id} -</Text>
          <Text style={[styles.buttonText, styles.stepTitle]}>{item.title}</Text>
        </Pressable>)}
        {!filtered.length ? <Text>{t.noResults}</Text> : null}
      </ScrollView>
    </View> : null}
    {step !== null ? <Text style={styles.help}>{t.stepHelp}</Text> : null}
    {(kind === 'poll' ? slots : slots.slice(0, 1)).map((slot, index) => <View key={index} style={styles.slot}>
      {kind === 'poll' ? <Text style={styles.label}>{t.option} {index + 1}</Text> : null}
      {button(`${t.date}: ${dateLabel(slot.day)}`, () => {
        setDatePicker(datePicker?.index === index && !datePicker.end ? null : { index, end: false }); setPickerMonth(slot.day.slice(0, 7));
      })}
      {datePicker?.index === index && !datePicker.end ? <CalendarMonth language={language} month={pickerMonth} selected={slot.day} timezone={zone}
        disabled={busy} onMonth={setPickerMonth} onSelect={(day) => {
          const offset = Math.round((Date.parse(`${slot.endDay}T12:00:00Z`) - Date.parse(`${slot.day}T12:00:00Z`)) / 86400000);
          updateSlot(index, { day, endDay: shiftCalendarDate(day, offset) }); setDatePicker(null);
        }} /> : null}
      {input(`${t.start}${kind === 'poll' ? ` ${index + 1}` : ''}`, slot.start, (start) => updateSlot(index, { start }))}
      {button(`${t.endDate}: ${dateLabel(slot.endDay)}`, () => {
        setDatePicker(datePicker?.index === index && datePicker.end ? null : { index, end: true }); setPickerMonth(slot.endDay.slice(0, 7));
      })}
      {datePicker?.index === index && datePicker.end ? <CalendarMonth language={language} month={pickerMonth} selected={slot.endDay} timezone={zone}
        disabled={busy} onMonth={setPickerMonth} onSelect={(endDay) => { updateSlot(index, { endDay }); setDatePicker(null); }} /> : null}
      {input(`${t.end}${kind === 'poll' ? ` ${index + 1}` : ''}`, slot.end, (end) => updateSlot(index, { end }))}
      {kind === 'poll' && slots.length > 1 ? button(`${t.remove} ${index + 1}`, () => setSlots((current) => current.filter((_, i) => i !== index))) : null}
    </View>)}
    {kind === 'poll' && slots.length < 20 ? button(t.add, () => setSlots((current) => {
      const last = current[current.length - 1];
      return [...current, { ...last, day: shiftCalendarDate(last.day, 1), endDay: shiftCalendarDate(last.endDay, 1) }];
    })) : null}
    {!entry ? <>
      <Pressable accessibilityRole="switch" accessibilityLabel={t.repeat} accessibilityState={{ checked: repeat, disabled: busy }}
        aria-checked={repeat} disabled={busy} onPress={() => setRepeat((value) => !value)} style={[styles.button, styles.stepChoice]}>
        <CheckIndicator checked={repeat} /><Text style={[styles.buttonText, styles.stepTitle]}>{t.repeat}</Text>
      </Pressable>
      {repeat ? <>
        {input(t.count, count, setCount, true)}
        {input(t.interval, interval, setInterval, true)}
        {kind === 'poll' ? <Text style={styles.help}>{t.seriesHelp}</Text> : null}
        {validSeries ? <View style={styles.field}><Text style={styles.label}>{t.preview}</Text>
          <ScrollView style={styles.preview} nestedScrollEnabled>{Array.from({ length: countValue }, (_, i) =>
            <Text key={i} style={styles.help}>{dateLabel(shiftCalendarDate(slots[0].day, i * intervalValue * 7))} · {slots[0].start}–{slots[0].end}</Text>)}</ScrollView>
        </View> : null}
      </> : null}
    </> : null}
    <View style={styles.row}>{button(t.save, () => void save())}{button(t.close, onClose)}</View>
  </View>;
}

const styles = StyleSheet.create({
  form: { gap: 10 },
  heading: { color: theme.heading, fontSize: 22, fontWeight: '700' },
  label: { color: theme.heading, fontWeight: '600' },
  help: { color: theme.muted, lineHeight: 21 },
  error: { color: theme.error },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  field: { gap: 5 },
  input: { borderWidth: 1, borderColor: '#a99b7c', borderRadius: 7, padding: 10, color: theme.ink, backgroundColor: theme.surface, minHeight: 44 },
  button: { minHeight: 44, padding: 10, borderWidth: 1, borderColor: theme.goldDark, borderRadius: 7, justifyContent: 'center' },
  buttonText: { color: theme.goldDark },
  selected: { backgroundColor: theme.softGold, borderWidth: 2 },
  stepList: { maxHeight: 220 },
  stepChoice: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  stepNumber: { color: theme.goldDark, fontWeight: '700', minWidth: 30 },
  stepTitle: { flex: 1, minWidth: 0 },
  preview: { maxHeight: 150 },
  slot: { paddingTop: 10, gap: 8, borderTopWidth: 1, borderTopColor: theme.line },
});
