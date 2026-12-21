import test from 'node:test';
import assert from 'node:assert/strict';
import { groupFilterQuery, invitationToken, parseArchivedGroups, parseGroupDetail, parseGroupNavigation, parseGroups, parsePreparation, parseTreatments, selectTreatment } from './groups.ts';
import { groupDiscussionMessages, parseDiscussion, parseProgress } from './mediaInteractions.ts';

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

test('validates media progress and discussion responses', () => {
  const id = '12345678-1234-5678-9234-567812345678';
  const progress = { media: [{ index: 0, id }, { index: 1, id: null }], completed: [id, 'bible'],
    statuses: { [id]: 'skipped', bible: 'viewed' },
    summaries: { [id]: { reactions: { '🎉': 2 }, own_reaction: '🎉', unread: 1 } }, can_write: true };
  assert.deepEqual(parseProgress(progress), progress);
  assert.throws(() => parseProgress({ ...progress, completed: ['other'] }));
  assert.throws(() => parseProgress({ ...progress, media: [{ index: 1, id }] }));
  assert.throws(() => parseProgress({ ...progress, statuses: { [id]: 'unknown', bible: 'viewed' } }));
  assert.throws(() => parseProgress({ ...progress, summaries: { [id]: { reactions: {}, own_reaction: '', unread: -1 } } }));
  const discussion = { messages: [{ id: 1, user_id: 1, own: true, kind: 'question', text: 'Why?', reply_to: null,
    created_at: '2026-01-01' }], reactions: [{ user_id: 1, emoji: '👍' }], own_reaction: '👍' };
  assert.deepEqual(parseDiscussion(discussion), discussion);
  assert.throws(() => parseDiscussion({ ...discussion, reactions: [{ user_id: 1, emoji: 'unexpected' }] }));
  assert.throws(() => parseDiscussion({ ...discussion, messages: [{ ...discussion.messages[0], reply_to: 2 }] }));
  assert.throws(() => parseDiscussion({ ...discussion, messages: [{ ...discussion.messages[0], reply_to: 1 }] }));
});

test('keeps answers with their original question or comment', () => {
  const message = (id, kind, reply_to) => ({ id, kind, reply_to, user_id: 1, own: true, text: `Message ${id}`, created_at: '2026-01-01' });
  const messages = [message(1, 'question', null), message(5, 'question', null), message(2, 'comment', 1),
    message(3, 'comment', 2), message(4, 'comment', null)];
  const result = groupDiscussionMessages(messages);
  assert.deepEqual(result.question.map((item) => item.id), [1, 2, 3, 5]);
  assert.deepEqual(result.comment.map((item) => item.id), [4]);
  assert.equal(parseDiscussion({ messages, reactions: [{ user_id: 1, emoji: '🎉' }], own_reaction: '🎉' }).own_reaction, '🎉');
});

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

test('validates private preparation responses', () => {
  assert.deepEqual(parsePreparation({ notes: 'Example', prepared: true }), { notes: 'Example', prepared: true });
  assert.throws(() => parsePreparation({ notes: 'Example', prepared: 'true' }));
});

test('validates account-specific group navigation and request counts', () => {
  const navigation = { last_group_id: 1, pending_count: 2, pending_groups: [{ id: 1, name: 'Group', count: 2 }] };
  assert.deepEqual(parseGroupNavigation(navigation), navigation);
  assert.throws(() => parseGroupNavigation({ ...navigation, pending_count: 1 }));
  assert.throws(() => parseGroupNavigation({ ...navigation, pending_groups: [{ id: 1, name: 'Group', count: -1 }] }));
  assert.throws(() => parseGroupNavigation({ ...navigation, last_group_id: 0 }));
});

test('validates group membership information', () => {
  assert.equal(parseGroups({ mine: [group], discoverable: [] }).mine[0].name, 'Group');
  assert.deepEqual(parseArchivedGroups([{ id: 1, name: 'Group' }]), [{ id: 1, name: 'Group' }]);
  assert.throws(() => parseArchivedGroups([{ id: 0, name: 'Group' }]));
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

test('selects the preferred or most recent matching treatment without changing the list', () => {
  const content = { en: step, nl: step };
  const treatments = [
    { id: 1, step_id: 1, completed_at: '2026-01-01', content },
    { id: 2, step_id: 1, completed_at: null, content },
    { id: 3, step_id: 1, completed_at: '2026-01-02', content },
    { id: 4, step_id: 2, completed_at: null, content },
  ];
  assert.equal(selectTreatment(treatments, 1, 1).id, 1);
  assert.equal(selectTreatment(treatments, 1).id, 2);
  assert.equal(selectTreatment(treatments.filter((item) => item.completed_at !== null), 1).id, 3);
  assert.equal(selectTreatment(treatments, 9), null);
  assert.deepEqual(treatments.map((item) => item.id), [1, 2, 3, 4]);
});
