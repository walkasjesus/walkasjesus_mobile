import test from 'node:test';
import assert from 'node:assert/strict';
import { attendanceCounts, calendarDate, calendarEntriesOnDay, calendarFile, calendarInputTime, calendarMonthDays, calendarPollAttention, createPollSaveQueue,
  localCalendarTime, openCalendarPolls, parseCalendar, planningDefaults, pollNeedsAnswer, pollResponses, shiftCalendarDate, shiftCalendarMonth } from './calendar.ts';

const event = {
  id: 8, group_id: 2, group_name: 'Example group', title: 'Meeting, together; today',
  location: 'Example\nroom', timezone: 'Europe/Amsterdam', step_id: 3,
  step: { en: { title: 'Follow Me', url: 'https://example.org/en/3' }, nl: { title: 'Volg Mij', url: 'https://example.org/nl/3' } },
  kind: 'event', starts_at: '2027-03-28T00:30:00Z', ends_at: '2027-03-28T01:30:00Z',
  cancelled: false, confirmed_option_id: null, attendance: [], options: [], unread: 2, through: 11,
};

test('calendar parses events and polls and rejects invalid intervals and links', () => {
  assert.equal(parseCalendar({ entries: [event], unread: 2 }).entries[0].step.nl.title, 'Volg Mij');
  const poll = { ...event, kind: 'poll', starts_at: null, ends_at: null,
    options: [1, 2].map((id) => ({ id, starts_at: event.starts_at, ends_at: event.ends_at, votes: [] })) };
  assert.equal(parseCalendar({ entries: [poll], unread: 0 }).entries[0].options.length, 2);
  assert.equal(parseCalendar({ entries: [{ ...poll, options: poll.options.slice(0, 1) }], unread: 0 }).entries[0].options.length, 1);
  const optional = { ...event, step_id: null, step: {} };
  assert.equal(parseCalendar({ entries: [optional], unread: 0 }).entries[0].step_id, null);
  assert.ok(!calendarFile(optional, 'nl').includes('URL:'));
  for (const invalid of [
    { ...event, ends_at: event.starts_at }, { ...event, starts_at: '2027-03-28 10:00' },
    { ...event, timezone: 'Invalid/Zone' }, { ...event, step: { en: { title: 'Bad', url: 'javascript:alert(1)' } } },
    { ...poll, options: [] },
  ]) assert.throws(() => parseCalendar({ entries: [invalid], unread: 0 }));
});

test('poll comments and attention counts validate new and older server responses', () => {
  const poll = { ...event, kind: 'poll', starts_at: null, ends_at: null, viewer_id: 1,
    options: [{ id: 1, starts_at: event.starts_at, ends_at: event.ends_at,
      votes: [{ user_id: 1, name: 'Example', answer: 'yes', comment: 'Fictional comment' }] }] };
  assert.equal(parseCalendar({ entries: [poll], unread: 0 }).entries[0].options[0].votes[0].comment, 'Fictional comment');
  poll.options[0].votes[0].comment = '🙂'.repeat(250);
  assert.equal(Array.from(parseCalendar({ entries: [poll], unread: 0 }).entries[0].options[0].votes[0].comment).length, 250);
  poll.options[0].votes[0].comment += 'x';
  assert.throws(() => parseCalendar({ entries: [poll], unread: 0 }));
  assert.equal(calendarPollAttention({ unread: 0 }), null);
  assert.equal(calendarPollAttention({ unread: 0, poll_attention: 2 }), 2);
  for (const count of [-1, 0.5, '2', null]) assert.throws(() => calendarPollAttention({ poll_attention: count }));
});

test('poll saves are serialized and a failed request does not block later changes', async () => {
  const enqueue = createPollSaveQueue();
  const calls = [];
  let release;
  const first = enqueue(async () => { calls.push('first'); await new Promise((resolve) => { release = resolve; }); throw new Error('offline'); });
  const second = enqueue(async () => { calls.push('second'); return 'saved'; });
  await Promise.resolve();
  assert.deepEqual(calls, ['first']);
  release();
  await assert.rejects(first, /offline/);
  assert.equal(await second, 'saved');
  assert.deepEqual(calls, ['first', 'second']);
});

test('month grid includes leap days and adjacent dates without local DST arithmetic', () => {
  const days = calendarMonthDays('2028-02');
  assert.equal(days[0], '2028-01-31');
  assert.ok(days.includes('2028-02-29'));
  assert.equal(days.at(-1), '2028-03-05');
  assert.equal(shiftCalendarDate('2027-03-24', 14), '2027-04-07');
  assert.equal(shiftCalendarMonth('2027-01', -1), '2026-12');
  assert.throws(() => shiftCalendarDate('2027-02-30', 1));
});

test('poll reminders and overview distinguish unanswered, partial and completed responses', () => {
  const poll = parseCalendar({ entries: [{
    ...event, kind: 'poll', starts_at: null, ends_at: null, viewer_id: 1,
    members: [{ id: 1, name: 'Example one' }, { id: 2, name: 'Example two' }, { id: 3, name: 'Example three' }],
    options: [1, 2].map((id) => ({ id, starts_at: event.starts_at, ends_at: event.ends_at,
      votes: [{ user_id: 2, name: 'Example two', answer: 'no' }, ...(id === 1 ? [{ user_id: 1, name: 'Example one', answer: 'yes' }] : [])] })),
  }], unread: 0 }).entries[0];
  assert.equal(pollNeedsAnswer(poll), true);
  assert.deepEqual(pollResponses(poll).map((member) => member.answers), [['yes', null], ['no', 'no'], [null, null]]);
  poll.options[1].votes.push({ user_id: 1, name: 'Example one', answer: 'maybe' });
  assert.equal(pollNeedsAnswer(poll), false);
  assert.equal(pollNeedsAnswer({ ...poll, cancelled: true }), false);
  assert.equal(pollNeedsAnswer({ ...poll, kind: 'event' }), false);
  assert.equal(pollNeedsAnswer({ ...poll, viewer_id: null }), true);
  assert.throws(() => parseCalendar({ entries: [{ ...poll, members: [poll.members[0], poll.members[0]] }], unread: 0 }));
  assert.throws(() => parseCalendar({ entries: [{ ...poll, viewer_id: '1' }], unread: 0 }));
});

test('open poll overview includes answered and unanswered polls in date order without merging groups', () => {
  const poll = { ...event, kind: 'poll', starts_at: null, ends_at: null, viewer_id: 1, members: [],
    options: [{ id: 1, starts_at: '2027-03-30T10:00:00Z', ends_at: '2027-03-30T11:00:00Z', votes: [] }] };
  const earlier = { ...poll, id: 9, group_id: 3,
    options: [{ ...poll.options[0], starts_at: '2027-03-29T10:00:00Z', votes: [{ user_id: 1, name: 'Example', answer: 'yes' }] }] };
  const entries = [poll, earlier, { ...poll, id: 10, cancelled: true }, event];
  assert.deepEqual(openCalendarPolls(entries).map((entry) => entry.id), [9, 8]);
  assert.deepEqual(openCalendarPolls(entries, 2).map((entry) => entry.id), [8]);
  assert.deepEqual(entries.map((entry) => entry.id), [8, 9, 10, 8]);
});

test('month entries use viewer timezone, include overnight meetings and deduplicate poll alternatives', () => {
  const overnight = { ...event, starts_at: '2027-01-15T22:30:00Z', ends_at: '2027-01-16T01:00:00Z' };
  const poll = { ...event, id: 9, kind: 'poll', starts_at: null, ends_at: null,
    options: [1, 2].map((id) => ({ id, starts_at: overnight.starts_at, ends_at: overnight.ends_at, votes: [] })) };
  assert.equal(calendarEntriesOnDay([overnight, poll], '2027-01-16', 'Europe/Amsterdam').length, 2);
  assert.equal(calendarEntriesOnDay([overnight], '2027-01-16', 'America/New_York').length, 0);
  assert.equal(calendarEntriesOnDay([{ ...overnight, ends_at: '2027-01-15T23:00:00Z' }], '2027-01-16', 'Europe/Amsterdam').length, 0);
  assert.equal(calendarDate('2027-03-28T01:30:00Z', 'Europe/Amsterdam'), '2027-03-28');
  assert.deepEqual(attendanceCounts([{ answer: 'yes' }, { answer: 'yes' }, { answer: 'maybe' }, { answer: 'no' }]), { yes: 2, maybe: 1, no: 1 });
});

test('planning defaults follow group rhythm but an explicitly clicked weekday wins', () => {
  const group = { meeting_day: 2, meeting_period: 'evening', meeting_frequency: 3 };
  assert.deepEqual(planningDefaults(group, null, '2027-01-04'), { day: '2027-01-06', start: '19:30', end: '21:30', intervalWeeks: 3 });
  assert.deepEqual(planningDefaults(group, '2027-01-11', '2027-01-04'), { day: '2027-01-11', start: '19:30', end: '21:30', intervalWeeks: 3 });
  assert.equal(planningDefaults({ ...group, meeting_period: 'morning' }, null, '2027-01-06').start, '09:00');
});

test('local time display handles daylight-saving transitions', () => {
  assert.equal(localCalendarTime(event.starts_at, event.timezone), '2027-03-28 01:30');
  assert.equal(localCalendarTime(event.ends_at, event.timezone), '2027-03-28 03:30');
  assert.equal(localCalendarTime('2027-10-31T00:30:00Z', event.timezone), '2027-10-31 02:30');
  assert.equal(localCalendarTime('2027-10-31T01:30:00Z', event.timezone), '2027-10-31 02:30');
  for (const date of ['2027-10-31T00:30:00Z', '2027-10-31T01:30:00Z', '2027-03-28T01:30:21.123Z']) {
    assert.equal(Date.parse(calendarInputTime(date, event.timezone)), Date.parse(date));
  }
});

test('ICS export preserves instants, step links, escaping and UTF-8 line lengths', () => {
  const file = calendarFile(event, 'nl');
  assert.ok(file.includes('DTSTART:20270328T003000Z\r\n'));
  assert.ok(file.includes('DTEND:20270328T013000Z\r\n'));
  assert.ok(file.includes('SUMMARY:Meeting\\, together\\; today\r\n'));
  assert.ok(file.includes('LOCATION:Example\\nroom\r\n'));
  assert.ok(file.includes('URL:https://example.org/nl/3\r\n'));
  assert.ok(file.replace(/\r\n /g, '').includes('Volg Mij\\nhttps://example.org/nl/3'));
  const long = calendarFile({ ...event, title: 'é🙂'.repeat(60) }, 'en');
  for (const line of long.split('\r\n')) assert.ok(Buffer.byteLength(line) <= 75);
  assert.ok(long.replace(/\r\n /g, '').includes('SUMMARY:' + 'é🙂'.repeat(60)));
  assert.throws(() => calendarFile({ ...event, cancelled: true }, 'en'));
  assert.throws(() => calendarFile({ ...event, kind: 'poll' }, 'en'));
});
