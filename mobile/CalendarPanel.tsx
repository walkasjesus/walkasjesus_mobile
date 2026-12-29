import { useEffect, useMemo, useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import { ActivityIndicator, Linking, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import type { Language, Step } from './catalog';
import { calendarDate, calendarEntriesOnDay, calendarFile, calendarStep, createPollSaveQueue, openCalendarPolls, parseCalendarEntry, pollNeedsAnswer } from './calendar';
import type { CalendarAnswer, CalendarData, CalendarEntry } from './calendar';
import { GroupRequestError, groupRequest, parseGroups } from './groups';
import type { Group } from './groups';
import { useNotificationSettings } from './notifications';
import { Text } from './ReadableText';
import { theme } from './theme';
import CalendarMonth from './CalendarMonth';
import CalendarPlanner from './CalendarPlanner';
import type { CalendarPlan } from './CalendarPlanner';
import { CornerBadge } from './StatusIndicators';
import KeyboardAwareView from './KeyboardAwareView';
import CalendarPoll from './CalendarPoll';
import { revealScrollPosition } from './scrollPosition';

const copy = {
  en: {
    title: 'Calendar', help: 'Plan a meeting or find a date together. All current group members can manage the calendar.',
    loading: 'Loading calendar…', retry: 'Try again', error: 'The calendar action failed. Check your connection and try again.',
    invalid: 'Check the title, location, optional step and dates. End times must follow start times. Poll dates must differ.',
    exportHelp: 'Export is a one-time copy. Changes and cancellations must also be updated in your phone calendar.',
    noGroups: 'Join a group to use the calendar.',
    group: 'Group', event: 'Meeting', poll: 'Date poll', create: 'Plan something', close: 'Close',
    option: 'Date option', yes: 'Yes', maybe: 'Maybe', no: 'No',
    attendance: 'Are you coming?', votes: 'Availability', confirm: 'Choose this date', confirmAction: 'Confirm', confirmHelp: 'This closes the poll and creates the meeting. Attendance must then be confirmed separately.',
    cancel: 'Cancel meeting', cancelConfirm: 'Cancel this meeting for the whole group?', confirmCancel: 'Yes, cancel meeting',
    cancelled: 'Cancelled', edit: 'Edit', export: 'Add to phone calendar', unread: 'New updates',
    noAnswers: 'No responses yet.', done: 'Saved.', downloaded: 'Calendar file downloaded.', exportOpened: 'Calendar form opened.',
    permission: 'Calendar access was not allowed. You can enable it in your phone settings.',
    exportError: 'The phone calendar could not be opened. Check your calendar app and try again.',
    conflict: 'This poll or planning request has already changed. Check the refreshed calendar.',
    unavailable: 'This item is no longer available, or you no longer have access to this group.',
    unsavedLost: 'The poll is no longer available. Your unsaved comment could not be kept.',
    past: 'Past meetings', upcoming: 'Upcoming', showPast: 'Show cancelled meetings', hidePast: 'Hide cancelled meetings',
    dayEmpty: 'Nothing planned on this day.', newEvent: 'New meeting', newPoll: 'New date poll',
    pendingPolls: 'Date polls waiting for your answers', openPolls: 'Open date polls', chooseDate: 'Confirm a date',
    pollHelp: 'Choose Yes, Maybe or No for each date. Your answers are saved automatically. Current group members can see your optional comments.',
    pollPending: 'Not fully answered', pollDone: 'Answered', pollDetails: 'Manage this poll', backToPolls: 'Back to polls',
    noPolls: 'There are no open polls.',
  },
  nl: {
    title: 'Agenda', help: 'Plan een ontmoeting of prik samen een datum. Alle huidige groepsleden kunnen de agenda beheren.',
    loading: 'Agenda laden…', retry: 'Opnieuw proberen', error: 'De agenda-actie is mislukt. Controleer je verbinding en probeer het opnieuw.',
    invalid: 'Controleer titel, locatie, eventuele stap en datums. De eindtijd moet na de begintijd liggen. De begintijden van de datumprikker moeten verschillen.',
    exportHelp: 'Exporteren maakt een eenmalige kopie. Wijzigingen en annuleringen moet je ook zelf in je telefoonagenda aanpassen.',
    noGroups: 'Word lid van een groep om de agenda te gebruiken.',
    group: 'Groep', event: 'Afspraak', poll: 'Datumprikker', create: 'Iets plannen', close: 'Sluiten',
    option: 'Datumoptie', yes: 'Ja', maybe: 'Misschien', no: 'Nee',
    attendance: 'Ben je erbij?', votes: 'Beschikbaarheid', confirm: 'Deze datum kiezen', confirmAction: 'Bevestigen', confirmHelp: 'Dit sluit de datumprikker en maakt de afspraak. Aanwezigheid geef je daarna apart aan.',
    cancel: 'Afspraak annuleren', cancelConfirm: 'Deze afspraak annuleren voor de hele groep?', confirmCancel: 'Ja, afspraak annuleren',
    cancelled: 'Geannuleerd', edit: 'Wijzigen', export: 'Toevoegen aan telefoonagenda', unread: 'Nieuwe updates',
    noAnswers: 'Nog geen reacties.', done: 'Opgeslagen.', downloaded: 'Agendabestand gedownload.', exportOpened: 'Agendaformulier geopend.',
    permission: 'Agendatoegang is niet toegestaan. Je kunt dit inschakelen in de instellingen van je telefoon.',
    exportError: 'De telefoonagenda kon niet worden geopend. Controleer je agenda-app en probeer opnieuw.',
    conflict: 'Deze datumprikker of planning is al gewijzigd. Controleer de vernieuwde agenda.',
    unavailable: 'Dit item is niet meer beschikbaar, of je hebt geen toegang meer tot deze groep.',
    unsavedLost: 'De datumprikker is niet meer beschikbaar. Je niet-opgeslagen opmerking kon niet worden bewaard.',
    past: 'Eerdere afspraken', upcoming: 'Binnenkort', showPast: 'Geannuleerde afspraken tonen', hidePast: 'Geannuleerde afspraken verbergen',
    dayEmpty: 'Er staat nog niets gepland op deze dag.', newEvent: 'Nieuwe afspraak', newPoll: 'Nieuwe datumprikker',
    pendingPolls: 'Datumprikkers die je nog moet invullen', openPolls: 'Open datumprikkers', chooseDate: 'Een datum vastleggen',
    pollHelp: 'Kies voor elke datum Ja, Misschien of Nee. Je antwoorden worden automatisch opgeslagen. Huidige groepsleden kunnen je optionele opmerkingen zien.',
    pollPending: 'Nog niet volledig ingevuld', pollDone: 'Ingevuld', pollDetails: 'Deze datumprikker beheren', backToPolls: 'Terug naar datumprikkers',
    noPolls: 'Er zijn geen open datumprikkers.',
  },
} as const;
class CalendarPermissionError extends Error {}
class CalendarExportError extends Error {}
type Props = {
  token: string; language: Language; steps: Step[]; data: CalendarData | null; error: boolean; refresh: () => void;
};

function Button({ label, action, disabled = false, selected = false }: {
  label: string; action: () => void; disabled?: boolean; selected?: boolean;
}) {
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled, selected }} disabled={disabled}
    onPress={action} style={({ pressed }) => [styles.button, selected && styles.selected, pressed && styles.pressed]}>
    <Text style={styles.buttonText}>{label}</Text>
  </Pressable>;
}

export default function CalendarPanel({ token, language, steps, data, error, refresh }: Props) {
  const t = copy[language];
  const { values: preferences } = useNotificationSettings();
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [groupId, setGroupId] = useState<number | null>(null);
  const [groupAttempt, setGroupAttempt] = useState(0);
  const [groupError, setGroupError] = useState(false);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const dirtyPolls = useRef(new Set<string>());
  const [pollDirty, setPollDirty] = useState(false);
  const pollQueue = useRef(createPollSaveQueue());
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const [message, setMessage] = useState<'' | 'error' | 'done' | 'invalid' | 'downloaded' | 'exportOpened' | 'exportError' | 'permission' | 'conflict' | 'unavailable' | 'unsavedLost'>('');
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const [month, setMonth] = useState(() => calendarDate(new Date().toISOString(), zone).slice(0, 7));
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [choosingDay, setChoosingDay] = useState(false);
  const [opened, setOpened] = useState<number | null>(null);
  const [pollOverview, setPollOverview] = useState<'all' | 'group' | null>(null);
  const [plan, setPlan] = useState<CalendarPlan | null>(null);
  const dialogScroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const dateConfirmation = useRef<ComponentRef<typeof View>>(null);
  const cancelConfirmation = useRef<ComponentRef<typeof View>>(null);
  const [confirmOption, setConfirmOption] = useState<{ entry: number; option: number } | null>(null);
  const [cancelEntry, setCancelEntry] = useState<number | null>(null);
  const pendingConfirmation = useRef<string | null>(null);
  const [showPast, setShowPast] = useState(false);

  useEffect(() => {
    let current = true;
    setGroupError(false);
    groupRequest(token, 'groups/').then((value) => {
      const next = parseGroups(value).mine;
      if (current) { setGroups(next); setGroupId((id) => next.some((group) => group.id === id) ? id : next[0]?.id ?? null); }
    }).catch((cause) => {
      console.warn('Calendar groups could not be loaded:', cause);
      if (current) { setGroups(null); setGroupError(true); }
    });
    return () => { current = false; };
  }, [token, groupAttempt]);

  async function perform(action: () => Promise<void>, success: 'done' | 'downloaded' | 'exportOpened' = 'done') {
    if (pending.current) return false;
    pending.current = true; setBusy(true); setMessage('');
    try {
      await action();
      if (mounted.current) { setMessage(success); refresh(); }
      return true;
    } catch (cause) {
      console.warn('Calendar action failed:', cause);
      if (mounted.current) {
        setMessage(cause instanceof CalendarPermissionError ? 'permission' : cause instanceof CalendarExportError ? 'exportError' :
          cause instanceof GroupRequestError && cause.status === 400 ? 'invalid' :
            cause instanceof GroupRequestError && cause.status === 409 ? 'conflict' :
              cause instanceof GroupRequestError && [401, 403, 404].includes(cause.status) ? 'unavailable' : 'error');
        refresh();
      }
      return false;
    } finally {
      pending.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  const path = (entry: CalendarEntry) => `groups/${entry.group_id}/calendar/${entry.id}/`;
  function begin(entry: CalendarEntry | null, kind: 'event' | 'poll' = 'event') {
    setPlan({ entry, day: selectedDay, kind }); setChoosingDay(false); setOpened(null); setPollOverview(null); setMessage('');
  }
  async function save(body: object) {
    if (groupId === null || !plan) return;
    const success = await perform(async () => {
      const saved = parseCalendarEntry(await groupRequest(token, plan.entry ? path(plan.entry) : `groups/${groupId}/calendar/`, plan.entry ? 'PUT' : 'POST', body));
      const day = calendarDate(saved.starts_at ?? saved.options[0].starts_at, zone);
      if (mounted.current) { setMonth(day.slice(0, 7)); setSelectedDay(day); }
    });
    if (success && mounted.current) setPlan(null);
  }
  function action(entry: CalendarEntry, body: object) {
    void perform(async () => { await groupRequest(token, path(entry), 'POST', body); setConfirmOption(null); setCancelEntry(null); });
  }
  function answer(entry: CalendarEntry, value: CalendarAnswer['answer'], optionId?: number) {
    void perform(async () => { await groupRequest(token, path(entry) + 'answer/', 'POST',
      { answer: value, ...(optionId === undefined ? {} : { option_id: optionId }),
        ...(entry.through === null ? {} : { through: entry.through }) }); });
  }
  function setPollOptionDirty(key: string, dirty: boolean, lost = false) {
    if (dirty) dirtyPolls.current.add(key); else dirtyPolls.current.delete(key);
    if (mounted.current) {
      setPollDirty(dirtyPolls.current.size > 0);
      if (lost) setMessage('unsavedLost');
    }
  }
  function savePoll(entry: CalendarEntry, vote: { option_id: number; answer: CalendarAnswer['answer']; comment?: string }) {
    return pollQueue.current(() => perform(async () => {
      const saved = parseCalendarEntry(await groupRequest(token, path(entry) + 'answer/', 'POST', {
        ...vote, ...(entry.through === null ? {} : { through: entry.through }),
      }));
      const actual = saved.options.find((option) => option.id === vote.option_id)?.votes.find((item) => item.user_id === saved.viewer_id);
      if (!actual || actual.answer !== vote.answer || (vote.comment !== undefined && (actual.comment ?? '') !== vote.comment)) {
        throw new Error('The server did not save the poll answer or comment');
      }
    }));
  }
  function open(entry: CalendarEntry) {
    setGroupId(entry.group_id);
    setOpened(entry.id); setChoosingDay(false); setMessage('');
    if (entry.cancelled && entry.through !== null) action(entry, { action: 'read', through: entry.through });
  }
  async function exportEntry(entry: CalendarEntry) {
    await perform(async () => {
      if (!entry.starts_at || !entry.ends_at) throw new Error('Missing calendar times');
      if (Platform.OS === 'web') {
        const url = URL.createObjectURL(new Blob([calendarFile(entry, language)], { type: 'text/calendar;charset=utf-8' }));
        const link = document.createElement('a');
        link.href = url; link.download = `walk-as-jesus-${entry.id}.ics`; document.body.appendChild(link);
        link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
      } else {
        try {
          // A synchronous, statically resolved require keeps the native module in the Metro bundle.
          const Calendar: typeof import('expo-calendar/legacy') = require('expo-calendar/legacy');
          if (Platform.OS === 'ios' && Number.parseInt(String(Platform.Version), 10) < 17) {
            const permission = await Calendar.requestCalendarPermissionsAsync();
            if (!permission.granted) throw new CalendarPermissionError('Calendar permission was denied');
          }
          const selectedStep = calendarStep(entry, language);
          await Calendar.createEventInCalendarAsync({
            title: entry.title, startDate: new Date(entry.starts_at), endDate: new Date(entry.ends_at),
            timeZone: entry.timezone, location: entry.location, ...(selectedStep ? { url: selectedStep.url } : {}),
            notes: [entry.group_name, ...(selectedStep ? [`${entry.step_id}: ${selectedStep.title}`, selectedStep.url] : [])].join('\n'),
          });
        } catch (cause) {
          if (cause instanceof CalendarPermissionError) throw cause;
          console.warn('Phone calendar could not be opened:', cause);
          throw new CalendarExportError('Phone calendar could not be opened');
        }
      }
    }, Platform.OS === 'web' ? 'downloaded' : 'exportOpened');
  }
  const responseList = (items: CalendarAnswer[]) => <Text style={styles.help}>{items.length
    ? items.map((item) => `${item.name}: ${t[item.answer]}`).join(' · ') : t.noAnswers}</Text>;
  const answerButtons = (entry: CalendarEntry, optionId?: number) => <View style={styles.row}>
    {(['yes', 'maybe', 'no'] as const).map((value) => <Button key={value} label={t[value]} disabled={busy}
      action={() => answer(entry, value, optionId)} />)}
  </View>;
  const visible = data?.entries.filter((entry) => entry.group_id === groupId) ?? [];
  const past = (entry: CalendarEntry) => entry.cancelled || (entry.ends_at !== null && Date.parse(entry.ends_at) < Date.now());
  const entries = useMemo(() => (data?.entries ?? []).filter((entry) => entry.group_id === groupId &&
    (showPast || !entry.cancelled || (preferences?.calendar && entry.unread > 0)))
    .map((entry) => preferences?.calendar ? entry : { ...entry, unread: 0 }), [data, groupId, showPast, preferences?.calendar]);
  const dayEntries = selectedDay ? calendarEntriesOnDay(entries, selectedDay, zone) : [];
  const group = groups?.find((item) => item.id === groupId);
  const allPolls = useMemo(() => openCalendarPolls(data?.entries ?? []), [data]);
  const groupPolls = useMemo(() => groupId === null ? [] : openCalendarPolls(data?.entries ?? [], groupId), [data, groupId]);
  const pendingCount = allPolls.filter(pollNeedsAnswer).length;
  const failure = ['error', 'invalid', 'permission', 'exportError', 'conflict', 'unavailable', 'unsavedLost'].includes(message) ? t[message || 'error'] : '';
  const dateTime = (value: string) => new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short', timeZone: zone }).format(new Date(value));
  const close = () => { if (!pending.current && !dirtyPolls.current.size) { pendingConfirmation.current = null; setPlan(null); setChoosingDay(false); setOpened(null); setPollOverview(null); setMessage(''); setConfirmOption(null); setCancelEntry(null); } };
  useEffect(() => { dialogScroll.current?.scrollTo({ y: 0, animated: false }); }, [plan, opened, choosingDay, pollOverview, failure]);

  function revealConfirmation(key: string, view: ComponentRef<typeof View> | null) {
    if (pendingConfirmation.current !== key || !view) return;
    requestAnimationFrame(() => view.measureInWindow((_x, y, width, height) => {
      dialogScroll.current?.measureInWindow((_sx, top, scrollWidth, scrollHeight) => {
        dialogScroll.current?.getInnerViewRef()?.measureInWindow((_cx, contentTop) => {
          if (pendingConfirmation.current !== key || width <= 0 || height <= 0 || scrollWidth <= 0 || scrollHeight <= 0) return;
          pendingConfirmation.current = null;
          const alignBottom = height <= scrollHeight - 16;
          const position = alignBottom ? y + height : y;
          if (y < top || y + height > top + scrollHeight) {
            dialogScroll.current?.scrollTo({
              y: revealScrollPosition(top - contentTop, position, top, scrollHeight, alignBottom), animated: true,
            });
          }
        });
      });
    }));
  }
  useEffect(() => {
    const key = pendingConfirmation.current;
    if (key) revealConfirmation(key, key.startsWith('date:') ? dateConfirmation.current : cancelConfirmation.current);
  }, [confirmOption, cancelEntry]);

  return <View style={styles.panel}>
    <Text accessibilityRole="header" style={styles.heading}>{t.title}</Text>
    <Text style={styles.help}>{t.help}</Text>
    {busy ? <ActivityIndicator accessibilityLabel={t.loading} /> : null}
    {message ? <Text accessibilityRole={failure ? 'alert' : 'status'}
      style={failure ? styles.error : styles.help}>{t[message]}</Text> : null}
    {error || groupError ? <View><Text accessibilityRole="alert" style={styles.error}>{t.error}</Text>
      <Button label={t.retry} action={() => { refresh(); setGroupAttempt((value) => value + 1); }} /></View> : null}
    {(!data || !groups) && !error && !groupError ? <ActivityIndicator accessibilityLabel={t.loading} /> : null}
    {groups?.length === 0 ? <Text>{t.noGroups}</Text> : null}
    {groups?.length ? <Text style={styles.label}>{t.group}</Text> : null}
    <View style={styles.row}>{groups?.map((group) => <Button key={group.id} label={`${group.name}${
      preferences?.calendar && data ? ` (${data.entries.filter((entry) => entry.group_id === group.id).reduce((sum, entry) => sum + entry.unread, 0)})` : ''}`}
      selected={group.id === groupId} disabled={busy || plan !== null} action={() => { setGroupId(group.id); setMessage(''); setSelectedDay(null); setOpened(null); }} />)}</View>
    {!error && !groupError && pendingCount ? <View style={[styles.card, styles.pollNotice]}>
      <Button label={`${t.pendingPolls} (${pendingCount})`} disabled={busy}
        action={() => { setPollOverview('all'); setMessage(''); }} />
    </View> : null}
    {groupId !== null && !error && !groupError ? <>
      {groupPolls.length ? <View style={styles.card}>
        <Button label={`${t.openPolls} (${groupPolls.length})`} disabled={busy}
          action={() => { setPollOverview('group'); setMessage(''); }} />
      </View> : null}
      <CalendarMonth language={language} month={month} selected={selectedDay} timezone={zone}
        entries={entries}
        disabled={busy} onMonth={(next) => { setMonth(next); setSelectedDay(null); }}
        onSelect={(day) => { setSelectedDay(day); setMonth(day.slice(0, 7)); setChoosingDay(true); setMessage(''); }}
        onOpen={open} />
      {preferences?.calendar && entries.some((entry) => entry.unread > 0) ? <View style={styles.card}>
        <Text style={styles.label}>{t.unread}</Text>
        {entries.filter((entry) => entry.unread > 0).map((entry) => <Button key={entry.id}
          label={`${entry.title} · ${dateTime(entry.starts_at ?? entry.options[0].starts_at)} (${entry.unread})`}
          disabled={busy} action={() => open(entry)} />)}
      </View> : null}
      <Button label={t.create} action={() => begin(null)} disabled={busy} />
      <Button label={showPast ? t.hidePast : t.showPast} action={() => setShowPast((value) => !value)} />
    </> : null}
    <Modal visible={opened !== null || plan !== null || choosingDay || pollOverview !== null} transparent animationType="fade" onRequestClose={close}
      onShow={() => dialogScroll.current?.scrollTo({ y: 0, animated: false })}>
      <KeyboardAwareView style={styles.overlay}>
        <View style={styles.dialog} accessibilityViewIsModal>
          <Button label={t.close} action={close} disabled={busy || pollDirty} />
          {pollOverview && opened !== null ? <Button label={t.backToPolls} disabled={busy || pollDirty}
            action={() => { pendingConfirmation.current = null; setOpened(null); setMessage(''); setConfirmOption(null); setCancelEntry(null); }} /> : null}
          <ScrollView ref={dialogScroll} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" contentContainerStyle={styles.dialogContent}>
            {busy ? <ActivityIndicator accessibilityLabel={t.loading} /> : null}
            {choosingDay && selectedDay ? <View style={styles.card}>
              <Text accessibilityRole="header" style={styles.subheading}>{new Intl.DateTimeFormat(language, { dateStyle: 'full', timeZone: 'UTC' })
                .format(new Date(`${selectedDay}T12:00:00Z`))}</Text>
              <View style={styles.row}><Button label={t.newEvent} action={() => begin(null)} disabled={busy} />
                <Button label={t.newPoll} action={() => begin(null, 'poll')} disabled={busy} /></View>
              {dayEntries.map((entry) => <Button key={entry.id} label={`${entry.title} · ${entry.cancelled ? t.cancelled : t[entry.kind]}${
                preferences?.calendar && entry.unread ? ` · ${t.unread}: ${entry.unread}` : ''}`} disabled={busy}
                action={() => open(entry)} />)}
              {!dayEntries.length ? <Text style={styles.help}>{t.dayEmpty}</Text> : null}
            </View> : null}
            {plan && group ? <CalendarPlanner plan={plan} group={group} steps={steps} language={language}
              busy={busy} error={failure} onSave={save} onClose={close} /> : null}
            {failure && !plan ? <Text accessibilityRole="alert" style={styles.error}>{failure}</Text> : null}
            {message && !failure && !plan ? <Text accessibilityRole="status" style={styles.help}>{t[message]}</Text> : null}
            {pollOverview ? <View style={[styles.pollList, opened !== null && styles.hidden]}>
              <Text accessibilityRole="header" style={styles.subheading}>{pollOverview === 'all' ? t.pendingPolls : t.openPolls}</Text>
              <Text style={styles.help}>{t.pollHelp}</Text>
              {(pollOverview === 'all' ? allPolls : groupPolls).map((entry) => {
                const pending = pollNeedsAnswer(entry);
                return <View key={entry.id} style={[styles.card, pending ? styles.pollPending : styles.pollDone]}>
                  <Text accessibilityRole="header" style={styles.label}>{entry.group_name} · {entry.title}</Text>
                  <Text style={styles.label}>{pending ? t.pollPending : t.pollDone}</Text>
                  <CalendarPoll entry={entry} language={language} busy={busy} compact
                    onSave={(vote) => savePoll(entry, vote)} onDirty={setPollOptionDirty} />
                  <Button label={t.pollDetails} disabled={busy || pollDirty} action={() => open(entry)} />
                </View>;
              })}
              {!(pollOverview === 'all' ? allPolls : groupPolls).length ? <Text>{t.noPolls}</Text> : null}
            </View> : null}
            {opened !== null && !visible.some((entry) => entry.id === opened) ?
              <Text accessibilityRole="alert" style={styles.error}>{t.unavailable}</Text> : null}
            {visible.filter((entry) => entry.id === opened).map((entry) => {
        const selectedStep = calendarStep(entry, language);
        return <View key={entry.id} style={styles.card}>
          <Text style={styles.help}>{entry.cancelled ? t.cancelled : entry.kind === 'poll' ? t.poll : past(entry) ? t.past : t.upcoming}</Text>
          <View style={styles.row}><Text accessibilityRole="header" style={styles.subheading}>{entry.title}</Text>
          </View>
          {preferences?.calendar ? <CornerBadge count={entry.unread} label={`${t.unread}: ${entry.unread}`} /> : null}
          <Text>{entry.location}</Text>
          {selectedStep ? <Pressable accessibilityRole="link" onPress={() => void perform(async () => { await Linking.openURL(selectedStep.url); })}>
            <Text style={styles.link}>{entry.step_id}: {selectedStep.title} ↗</Text>
          </Pressable> : null}
          {entry.starts_at && entry.ends_at ? <Text>{dateTime(entry.starts_at)} – {dateTime(entry.ends_at)}</Text> : null}
          {!entry.cancelled && entry.kind === 'event' ? <>
            <Text style={styles.label}>{t.attendance}</Text>{responseList(entry.attendance)}
            {answerButtons(entry)}
            <Text style={styles.help}>{t.exportHelp}</Text>
            <View style={styles.row}><Button label={t.export} disabled={busy} action={() => void exportEntry(entry)} />
              <Button label={t.edit} disabled={busy} action={() => begin(entry)} /></View>
          </> : null}
          {entry.kind === 'poll' ? <CalendarPoll key={entry.id} entry={entry} language={language} busy={busy}
            onSave={(vote) => savePoll(entry, vote)} onDirty={setPollOptionDirty} /> : null}
          {entry.kind === 'poll' && !entry.cancelled ? <>
            <Text style={styles.label}>{t.chooseDate}</Text>
            {entry.options.map((option) => <View key={option.id} style={styles.slot}>
              <Button label={`${t.confirm}: ${dateTime(option.starts_at)}`} disabled={busy || pollDirty}
                action={() => {
                  const key = `date:${entry.id}:${option.id}`;
                  pendingConfirmation.current = key;
                  if (confirmOption?.entry === entry.id && confirmOption.option === option.id) revealConfirmation(key, dateConfirmation.current);
                  else setConfirmOption({ entry: entry.id, option: option.id });
                }} />
              {confirmOption?.entry === entry.id && confirmOption.option === option.id ? <View ref={dateConfirmation} collapsable={false} style={styles.slot}>
                <Text>{t.confirmHelp}</Text><View style={styles.row}>
                  <Button label={t.confirmAction} disabled={busy || pollDirty} action={() => action(entry, { action: 'confirm', option_id: option.id })} />
                  <Button label={t.close} disabled={busy} action={() => { pendingConfirmation.current = null; setConfirmOption(null); }} />
                </View></View> : null}
          </View>)}</> : null}
          {!entry.cancelled ? <Button label={t.cancel} disabled={busy || pollDirty} action={() => {
            const key = `cancel:${entry.id}`;
            pendingConfirmation.current = key;
            if (cancelEntry === entry.id) revealConfirmation(key, cancelConfirmation.current);
            else setCancelEntry(entry.id);
          }} /> : null}
          {cancelEntry === entry.id ? <View ref={cancelConfirmation} collapsable={false} style={styles.slot}><Text>{t.cancelConfirm}</Text>
            <View style={styles.row}><Button label={t.confirmCancel} disabled={busy || pollDirty} action={() => action(entry, { action: 'cancel' })} />
              <Button label={t.close} disabled={busy} action={() => { pendingConfirmation.current = null; setCancelEntry(null); }} /></View></View> : null}
        </View>;
            })}
          </ScrollView>
        </View>
      </KeyboardAwareView>
    </Modal>
  </View>;
}

const styles = StyleSheet.create({
  panel: { gap: 12, width: '100%', maxWidth: 820, alignSelf: 'center' },
  heading: { color: theme.heading, fontSize: 24, fontWeight: '700' },
  subheading: { color: theme.heading, fontSize: 19, fontWeight: '700', flexShrink: 1 },
  help: { color: theme.muted, lineHeight: 21 },
  label: { color: theme.heading, fontWeight: '600' },
  error: { color: theme.error },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  card: { position: 'relative', padding: 14, gap: 10, backgroundColor: theme.surface, borderRadius: 12, borderWidth: 1, borderColor: theme.line },
  pollNotice: { backgroundColor: theme.softGold, borderColor: theme.goldDark },
  pollList: { gap: 12 },
  hidden: { display: 'none' },
  pollPending: { backgroundColor: '#fffaf1', borderColor: '#d9bb78' },
  pollDone: { backgroundColor: '#f4faf5', borderColor: '#a7c3ad' },
  slot: { paddingTop: 10, gap: 8, borderTopWidth: 1, borderTopColor: theme.line },
  button: { minHeight: 44, paddingVertical: 9, paddingHorizontal: 13, borderRadius: 7, borderWidth: 1,
    borderColor: theme.goldDark, backgroundColor: theme.surface, justifyContent: 'center', maxWidth: '100%' },
  selected: { backgroundColor: theme.softGold, borderWidth: 2 },
  pressed: { opacity: 0.75 },
  buttonText: { color: theme.goldDark, letterSpacing: 1, flexShrink: 1 },
  link: { color: theme.goldDark, textDecorationLine: 'underline', paddingVertical: 8 },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', alignItems: 'center', justifyContent: 'center', padding: 10 },
  dialog: { width: '100%', maxWidth: 820, maxHeight: '92%', backgroundColor: theme.background, borderRadius: 12, padding: 12, gap: 8 },
  dialogContent: { gap: 10, padding: 10, paddingBottom: 14 },
});
