import test from 'node:test';
import assert from 'node:assert/strict';
import { groupFilterQuery, invitationToken, parseGroupDetail, parseGroups, parseTreatments } from './groups.ts';

const group = {
  id: 1, name: 'Group', city: '', language: 'nl', description: '', meeting_time: '',
  audience: '', participant_count: '', goal: '', favorite_step: null,
  meeting_frequency: null, meeting_day: null, meeting_period: '',
  discoverable: true, open_for_members: true, created_at: '2026-01-01T00:00:00Z',
};
const step = {
  id: 1,
  translations: { en: { title: 'Saved title', fallback: false }, nl: { title: 'Bewaarde titel', fallback: false } },
  references: [], questions: [], media: [],
  urls: { en: 'https://example.org/step/1', nl: 'https://example.org/stap/1' },
};

test('accepts only a valid invitation code or app link', () => {
  const code = 'abcdef12-3456-7890-abcd-ef1234567890';
  assert.equal(invitationToken(`walkasjesus://invite?token=${code}`), code);
  assert.equal(invitationToken(code.toUpperCase()), code);
  assert.equal(invitationToken(`https://example.org/?token=${code}`), null);
  assert.equal(invitationToken(`walkasjesus://invite?token=${code}&extra=1`), null);
  assert.equal(invitationToken('invalid'), null);
});

test('builds filters including Monday and omits unset values', () => {
  assert.equal(groupFilterQuery({ meeting_frequency: 2, meeting_day: 0, meeting_period: 'evening' }),
    '?meeting_frequency=2&meeting_day=0&meeting_period=evening');
  assert.equal(groupFilterQuery({ meeting_frequency: null, meeting_day: null, meeting_period: '' }), '');
});

test('validates group membership information', () => {
  assert.equal(parseGroups({ mine: [group], discoverable: [] }).mine[0].name, 'Group');
  assert.deepEqual(parseGroupDetail({
    group, leader: false, members: [{ id: 2, leader: false, email: 'member@example.com' }, { id: 3, leader: true }],
  }).members[1], { id: 3, leader: true });
  assert.throws(() => parseGroupDetail({ group, leader: false, members: [{ id: 2, leader: 'yes' }] }));
});

test('preserves both localized snapshots and rejects mismatched steps', () => {
  const result = parseTreatments([{ id: 4, step_id: 1, completed_at: null, content: step }]);
  assert.equal(result[0].content.en.title, 'Saved title');
  assert.equal(result[0].content.nl.title, 'Bewaarde titel');
  assert.throws(() => parseTreatments([{ id: 4, step_id: 2, completed_at: null, content: step }]));
  assert.throws(() => parseTreatments([{ id: 4, step_id: 1, completed_at: null, content: { ...step, translations: {} } }]));
});
