import type { Language } from './catalog';
import type { Group } from './groups';

export type CalendarAnswer = { user_id: number; name: string; answer: 'yes' | 'maybe' | 'no'; comment?: string };
export type CalendarSlot = { id: number; starts_at: string; ends_at: string; votes: CalendarAnswer[] };
export type CalendarEntry = {
  id: number; group_id: number; group_name: string; title: string; location: string; timezone: string;
  step_id: number | null; step: Record<string, { title: string; url: string }>; kind: 'event' | 'poll';
  starts_at: string | null; ends_at: string | null; cancelled: boolean; confirmed_option_id: number | null;
  attendance: CalendarAnswer[]; options: CalendarSlot[]; unread: number; through: number | null;
  viewer_id: number | null; members: { id: number; name: string }[];
};
export type CalendarData = { entries: CalendarEntry[]; unread: number };

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function integer(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}
function date(value: unknown): value is string {
  return typeof value === 'string' && /(?:Z|[+-]\d{2}:\d{2})$/.test(value) && Number.isFinite(Date.parse(value));
}
function answers(value: unknown): CalendarAnswer[] {
  if (!Array.isArray(value)) throw new Error('Invalid calendar answers');
  return value.map((item: unknown) => {
    if (!object(item) || !integer(item.user_id) || typeof item.name !== 'string' ||
        (item.answer !== 'yes' && item.answer !== 'maybe' && item.answer !== 'no') ||
        (item.comment !== undefined && (typeof item.comment !== 'string' || Array.from(item.comment).length > 250))) {
      throw new Error('Invalid calendar answer');
    }
    return { user_id: item.user_id, name: item.name, answer: item.answer, ...(item.comment === undefined ? {} : { comment: item.comment }) };
  });
}
export function calendarPollAttention(value: unknown): number | null {
  if (!object(value)) throw new Error('Invalid calendar response');
  if (value.poll_attention === undefined) return null;
  if (typeof value.poll_attention !== 'number' || !Number.isSafeInteger(value.poll_attention) || value.poll_attention < 0) {
    throw new Error('Invalid calendar poll notification count');
  }
  return value.poll_attention;
}
export function createPollSaveQueue() {
  let previous: Promise<void> = Promise.resolve();
  return function enqueue<T>(action: () => Promise<T>): Promise<T> {
    const result = previous.then(action);
    previous = result.then(() => undefined, () => undefined);
    return result;
  };
}
export function parseCalendarEntry(value: unknown): CalendarEntry {
  if (!object(value) || !integer(value.id) || !integer(value.group_id) || typeof value.group_name !== 'string' ||
      typeof value.title !== 'string' || typeof value.location !== 'string' || typeof value.timezone !== 'string' ||
      !(value.step_id === null || (integer(value.step_id) && value.step_id <= 77)) || !object(value.step) ||
      (value.kind !== 'event' && value.kind !== 'poll') || typeof value.cancelled !== 'boolean' ||
      !(value.confirmed_option_id === null || integer(value.confirmed_option_id)) ||
      !(value.through === null || integer(value.through)) || !Number.isSafeInteger(value.unread) ||
      typeof value.unread !== 'number' || value.unread < 0 || !Array.isArray(value.options)) throw new Error('Invalid calendar entry');
  const startsAt = value.starts_at, endsAt = value.ends_at;
  if ((startsAt !== null && !date(startsAt)) || (endsAt !== null && !date(endsAt)) ||
      (value.kind === 'event' ? startsAt === null || endsAt === null : startsAt !== null || endsAt !== null)) {
    throw new Error('Invalid calendar time');
  }
  try { new Intl.DateTimeFormat('en', { timeZone: value.timezone }); }
  catch { throw new Error('Invalid calendar timezone'); }
  const step: CalendarEntry['step'] = {};
  for (const [language, text] of Object.entries(value.step)) {
    if (!object(text) || typeof text.title !== 'string' || typeof text.url !== 'string' ||
        !/^https?:\/\/[^\s/?#]+/i.test(text.url)) throw new Error('Invalid calendar step');
    step[language] = { title: text.title, url: text.url };
  }
  if (value.step_id === null ? Object.keys(step).length !== 0 : !step.en || !step.nl) throw new Error('Invalid calendar step translation');
  const options = value.options.map((item: unknown) => {
    if (!object(item) || !integer(item.id) || !date(item.starts_at) || !date(item.ends_at) ||
        Date.parse(item.ends_at) <= Date.parse(item.starts_at)) throw new Error('Invalid poll option');
    return { id: item.id, starts_at: item.starts_at, ends_at: item.ends_at, votes: answers(item.votes) };
  });
  if (value.kind === 'event' && Date.parse(String(value.ends_at)) <= Date.parse(String(value.starts_at))) {
    throw new Error('Invalid event interval');
  }
  if (value.kind === 'poll' && options.length < 1) throw new Error('Missing poll options');
  if (value.viewer_id !== undefined && !integer(value.viewer_id)) throw new Error('Invalid calendar viewer');
  const members = value.members === undefined ? [] : value.members;
  if (!Array.isArray(members)) throw new Error('Invalid calendar members');
  const memberIds = new Set<number>();
  const parsedMembers = members.map((member: unknown) => {
    if (!object(member) || !integer(member.id) || typeof member.name !== 'string' || memberIds.has(member.id)) {
      throw new Error('Invalid calendar member');
    }
    memberIds.add(member.id);
    return { id: member.id, name: member.name };
  });
  return { id: value.id, group_id: value.group_id, group_name: value.group_name, title: value.title,
    location: value.location, timezone: value.timezone, step_id: value.step_id, step, kind: value.kind,
    starts_at: startsAt, ends_at: endsAt, cancelled: value.cancelled,
    confirmed_option_id: value.confirmed_option_id, attendance: answers(value.attendance), options,
    unread: value.unread, through: value.through, viewer_id: value.viewer_id ?? null, members: parsedMembers };
}

export function pollResponses(entry: CalendarEntry) {
  return entry.members.map((member) => ({
    ...member,
    answers: entry.options.map((option) => option.votes.find((vote) => vote.user_id === member.id)?.answer ?? null),
  }));
}

export function pollNeedsAnswer(entry: CalendarEntry) {
  return entry.kind === 'poll' && !entry.cancelled &&
    (entry.viewer_id === null || entry.options.some((option) => !option.votes.some((vote) => vote.user_id === entry.viewer_id)));
}

export function openCalendarPolls(entries: CalendarEntry[], groupId?: number): CalendarEntry[] {
  return entries.filter((entry) => entry.kind === 'poll' && !entry.cancelled &&
    (groupId === undefined || entry.group_id === groupId))
    .sort((a, b) => Math.min(...a.options.map((option) => Date.parse(option.starts_at))) -
      Math.min(...b.options.map((option) => Date.parse(option.starts_at))) || a.id - b.id);
}
export function parseCalendar(value: unknown): CalendarData {
  if (!object(value) || !Array.isArray(value.entries) || typeof value.unread !== 'number' ||
      !Number.isSafeInteger(value.unread) || value.unread < 0) throw new Error('Invalid calendar');
  return { entries: value.entries.map(parseCalendarEntry), unread: value.unread };
}

export function calendarStep(entry: CalendarEntry, language: Language) {
  return entry.step_id === null ? null : entry.step[language] ?? entry.step.en;
}

export function calendarDate(value: string, zone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(new Date(value));
  const part = (key: string) => parts.find((item) => item.type === key)?.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function shiftCalendarDate(day: string, days: number): string {
  const date = new Date(`${day}T12:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== day) {
    throw new Error('Invalid calendar day');
  }
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function calendarMonthDays(month: string): string[] {
  const first = `${month}-01`;
  shiftCalendarDate(first, 0);
  const weekday = (new Date(`${first}T12:00:00Z`).getUTCDay() + 6) % 7;
  const next = new Date(`${first}T12:00:00Z`);
  next.setUTCMonth(next.getUTCMonth() + 1);
  const length = Math.round((next.getTime() - Date.parse(`${first}T12:00:00Z`)) / 86400000);
  return Array.from({ length: Math.ceil((weekday + length) / 7) * 7 }, (_, index) => shiftCalendarDate(first, index - weekday));
}

export function shiftCalendarMonth(month: string, amount: number): string {
  const date = new Date(`${month}-01T12:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + amount);
  return date.toISOString().slice(0, 7);
}

export function calendarEntriesOnDay(entries: CalendarEntry[], day: string, zone: string): CalendarEntry[] {
  return calendarEntriesByDay(entries, [day], zone).get(day) ?? [];
}

export function calendarEntriesByDay(entries: CalendarEntry[], days: string[], zone: string): Map<string, CalendarEntry[]> {
  const result = new Map<string, CalendarEntry[]>(days.map((day) => [day, []]));
  for (const entry of entries) {
    const slots = entry.kind === 'event' ? (entry.starts_at && entry.ends_at ? [{ starts_at: entry.starts_at, ends_at: entry.ends_at }] : []) : entry.options;
    const ranges = slots.map((slot) => [calendarDate(slot.starts_at, zone), calendarDate(new Date(Date.parse(slot.ends_at) - 1).toISOString(), zone)]);
    for (const [day, matches] of result) {
      if (ranges.some(([start, end]) => day >= start && day <= end)) matches.push(entry);
    }
  }
  return result;
}

export function attendanceCounts(answers: CalendarAnswer[]) {
  return answers.reduce((counts, answer) => ({ ...counts, [answer.answer]: counts[answer.answer] + 1 }), { yes: 0, maybe: 0, no: 0 });
}

export function planningDefaults(group: Pick<Group, 'meeting_day' | 'meeting_period' | 'meeting_frequency'>, selected: string | null, today: string) {
  const weekday = (new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7;
  const day = selected ?? shiftCalendarDate(today, group.meeting_day === null ? 0 : (group.meeting_day - weekday + 7) % 7);
  const times = group.meeting_period === 'morning' ? ['09:00', '11:00'] :
    group.meeting_period === 'afternoon' ? ['14:00', '16:00'] : ['19:30', '21:30'];
  return { day, start: times[0], end: times[1], intervalWeeks: group.meeting_frequency ?? 1 };
}

export function localCalendarTime(value: string, zone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit',
    day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(value));
  const part = (key: string) => parts.find((item) => item.type === key)?.value;
  return `${part('year')}-${part('month')}-${part('day')} ${part('hour')}:${part('minute')}`;
}

export function calendarInputTime(value: string, zone: string): string {
  const instant = new Date(value);
  const local = localCalendarTime(value, zone);
  const minute = Math.floor(instant.getTime() / 60000) * 60000;
  const offset = (Date.parse(`${local.replace(' ', 'T')}:00Z`) - minute) / 60000;
  const sign = offset < 0 ? '-' : '+';
  const seconds = `:${String(instant.getUTCSeconds()).padStart(2, '0')}.${String(instant.getUTCMilliseconds()).padStart(3, '0')}`;
  return `${local}${seconds}${sign}${String(Math.floor(Math.abs(offset) / 60)).padStart(2, '0')}:${String(Math.abs(offset) % 60).padStart(2, '0')}`;
}

export function calendarFile(entry: CalendarEntry, language: Language): string {
  if (entry.kind !== 'event' || entry.cancelled || !entry.starts_at || !entry.ends_at) throw new Error('No active event to export');
  const escape = (text: string) => text.replace(/\\/g, '\\\\').replace(/\r\n|\r|\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
  const stamp = (value: string) => new Date(value).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  const step = calendarStep(entry, language);
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Walk as Jesus//Group calendar//EN', 'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT', `UID:group-${entry.group_id}-event-${entry.id}@walkasjesus.app`, `DTSTAMP:${stamp(new Date().toISOString())}`,
    `DTSTART:${stamp(entry.starts_at)}`, `DTEND:${stamp(entry.ends_at)}`, `SUMMARY:${escape(entry.title)}`,
    `LOCATION:${escape(entry.location)}`,
    `DESCRIPTION:${escape([entry.group_name, ...(step ? [`${entry.step_id}: ${step.title}`, step.url] : []), entry.timezone].join('\n'))}`,
    ...(step ? [`URL:${step.url}`] : []), 'END:VEVENT', 'END:VCALENDAR',
  ];
  // RFC 5545 limits content lines to 75 UTF-8 octets, including continuation spaces.
  return lines.map((line) => {
    let result = '', bytes = 0;
    for (const char of line) {
      const size = new TextEncoder().encode(char).length;
      if (bytes + size > 75) { result += '\r\n '; bytes = 1; }
      result += char; bytes += size;
    }
    return result;
  }).join('\r\n') + '\r\n';
}
