import { Pressable, StyleSheet, View } from 'react-native';
import type { Language } from './catalog';
import type { CalendarEntry } from './calendar';
import { attendanceCounts, calendarEntriesByDay, calendarMonthDays, shiftCalendarMonth } from './calendar';
import { Text } from './ReadableText';
import { theme } from './theme';

type Props = {
  language: Language; month: string; selected: string | null; timezone: string;
  entries?: CalendarEntry[]; disabled?: boolean;
  onMonth: (month: string) => void; onSelect: (date: string) => void; onOpen?: (entry: CalendarEntry) => void;
};

export default function CalendarMonth({ language, month, selected, timezone, entries = [], disabled = false, onMonth, onSelect, onOpen }: Props) {
  const label = new Intl.DateTimeFormat(language, { month: 'long', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(`${month}-01T12:00:00Z`));
  const days = useMemo(() => calendarMonthDays(month), [month]);
  const byDay = useMemo(() => calendarEntriesByDay(entries, days, timezone), [entries, days, timezone]);
  const dateLabel = (day: string) => new Intl.DateTimeFormat(language, { dateStyle: 'full', timeZone: 'UTC' }).format(new Date(`${day}T12:00:00Z`));
  const t = language === 'nl' ? { prev: 'Vorige maand', next: 'Volgende maand', yes: 'ja', maybe: 'misschien', no: 'nee',
    poll: 'Datumprikker', cancelled: 'Geannuleerd', updates: 'Nieuwe updates' } :
    { prev: 'Previous month', next: 'Next month', yes: 'yes', maybe: 'maybe', no: 'no',
      poll: 'Date poll', cancelled: 'Cancelled', updates: 'New updates' };
  return <View style={styles.calendar}>
    <View style={styles.toolbar}>
      <Pressable accessibilityRole="button" accessibilityLabel={t.prev} disabled={disabled}
        onPress={() => onMonth(shiftCalendarMonth(month, -1))} style={styles.arrow}><Text style={styles.arrowText}>‹</Text></Pressable>
      <Text accessibilityRole="header" style={styles.heading}>{label}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={t.next} disabled={disabled}
        onPress={() => onMonth(shiftCalendarMonth(month, 1))} style={styles.arrow}><Text style={styles.arrowText}>›</Text></Pressable>
    </View>
    <View style={styles.week}>
      {days.slice(0, 7).map((day) => <View key={day} style={styles.cell}>
        <Text style={styles.weekday}>{new Intl.DateTimeFormat(language, { weekday: 'short', timeZone: 'UTC' }).format(new Date(`${day}T12:00:00Z`))}</Text>
      </View>)}
    </View>
    {Array.from({ length: days.length / 7 }, (_, week) => <View key={week} style={styles.week}>
      {days.slice(week * 7, week * 7 + 7).map((day) => <View key={day} style={[styles.cell, styles.day, selected === day && styles.selected]}>
        <Pressable accessibilityRole="button" accessibilityLabel={dateLabel(day)} accessibilityState={{ selected: selected === day, disabled }}
          disabled={disabled} onPress={() => onSelect(day)} style={styles.dayButton}>
          <Text style={[styles.number, !day.startsWith(month) && styles.otherMonth]}>{Number(day.slice(-2))}</Text>
        </Pressable>
        {byDay.get(day)?.map((entry) => {
          const counts = attendanceCounts(entry.attendance);
          const status = entry.cancelled ? t.cancelled : entry.kind === 'poll' ? t.poll :
            `${counts.yes} ${t.yes}, ${counts.maybe} ${t.maybe}, ${counts.no} ${t.no}`;
          return <Pressable key={entry.id} accessibilityRole="button" disabled={disabled}
            accessibilityLabel={`${entry.title}, ${dateLabel(day)}, ${status}${entry.unread ? `, ${t.updates}: ${entry.unread}` : ''}`}
            onPress={() => onOpen?.(entry)} style={styles.marker}>
            {entry.unread > 0 ? <View style={styles.unread} /> : null}
            {entry.cancelled || entry.kind === 'poll' ? <Text style={styles.poll} allowFontScaling={false}>{entry.cancelled ? '×' : '?'}</Text> :
              <View style={styles.counts}>
                {(['yes', 'maybe', 'no'] as const).map((answer, index) => <View key={answer}
                  style={[styles.count, styles[answer], { zIndex: 3 - index }, index > 0 && styles.overlap]} />)}
                {(['yes', 'maybe', 'no'] as const).map((answer, index) =>
                  <Text key={answer} style={[styles.countText, { left: index === 0 ? 1 : 8 + index * 10, width: index === 0 ? 18 : 10 }]}
                    allowFontScaling={false} adjustsFontSizeToFit>{counts[answer]}</Text>)}
              </View>}
          </Pressable>;
        })}
      </View>)}
    </View>)}
  </View>;
}

const styles = StyleSheet.create({
  calendar: { borderWidth: 1, borderColor: theme.line, borderRadius: 10, overflow: 'hidden', backgroundColor: theme.surface },
  toolbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 4 },
  heading: { color: theme.heading, fontSize: 19, fontWeight: '700', flexShrink: 1, textAlign: 'center' },
  arrow: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  arrowText: { color: theme.goldDark, fontSize: 28 },
  week: { flexDirection: 'row' },
  cell: { flex: 1, minWidth: 0, alignItems: 'center' },
  weekday: { color: theme.muted, fontSize: 11, paddingVertical: 5 },
  day: { minHeight: 72, borderTopWidth: 1, borderTopColor: theme.line, paddingBottom: 4 },
  selected: { backgroundColor: theme.softGold, borderWidth: 1, borderColor: theme.goldDark },
  dayButton: { width: '100%', minHeight: 34, alignItems: 'center', justifyContent: 'center' },
  number: { color: theme.heading, fontWeight: '600' },
  otherMonth: { color: theme.muted, opacity: 0.6 },
  marker: { minHeight: 30, width: '100%', alignItems: 'center', justifyContent: 'center' },
  counts: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 1, position: 'relative' },
  count: { minWidth: 18, height: 18, borderRadius: 9, borderWidth: 1, borderColor: theme.surface,
    alignItems: 'center', justifyContent: 'center', paddingHorizontal: 2 },
  overlap: { marginLeft: -8 },
  yes: { backgroundColor: '#24713c' },
  maybe: { backgroundColor: '#a35900' },
  no: { backgroundColor: '#a82f2f' },
  countText: { color: '#ffffff', fontWeight: '700', fontSize: 9, position: 'absolute', top: 0,
    lineHeight: 18, textAlign: 'center', zIndex: 4, fontVariant: ['tabular-nums'] },
  unread: { position: 'absolute', top: 0, right: 0, width: 7, height: 7, borderRadius: 4, backgroundColor: theme.error },
  poll: { color: theme.goldDark, fontWeight: '700', borderWidth: 1, borderColor: theme.goldDark,
    borderRadius: 9, minWidth: 18, height: 18, textAlign: 'center', fontSize: 12 },
});
import { useMemo } from 'react';
