import test from 'node:test';
import assert from 'node:assert/strict';
import { groupFilterQuery, invitationToken, parseArchivedGroups, parseGroupDetail, parseGroupNavigation, parseGroupStepNotices, parseGroupStepStatus, parseGroups, parsePreparation, parseRequests, parseStepProposals, parseTreatments, searchNewGroupSteps, selectTreatment } from './groups.ts';
import { groupDiscussionMessages, parseDiscussion, parseGroupMediaImage, parseMediaSummary, parseProgress, visibleReactionEmoji } from './mediaInteractions.ts';
import { initialMessagePage, messageLinks, messagePagePath, parseConversation, parseConversationList, parseMessagePage, replyExcerpt } from './conversations.ts';
import { parsePrivateConversation, parsePrivateRecipients } from './privateChatData.ts';
import { messageIsVisible } from './messageVisibility.ts';
import { grantPage } from './privacyData.ts';
import { groupMapUrl, parseMapMessage, parsePlaces } from './groupMapData.ts';

test('identically labeled city results remain a single selectable location', () => {
  const place = { token: 'signed-place', label: 'Barneveld, Gelderland, Netherlands', latitude: 52.14, longitude: 5.58 };
  const results = parsePlaces({ places: [place, { ...place, token: 'other', latitude: 52.15 }] });
  assert.equal(results.length, 1);
  assert.equal(results[0].label, place.label);
});

const group = {
  id: 1, name: 'Group', city: '', language: 'nl', description: '', meeting_time: '',
  audience: '', participant_count: '', goal: '', favorite_step: null,
  active_member_count: 1, max_participants: null, map_latitude: null, map_longitude: null, map_label: '',
  meeting_frequency: null, meeting_day: null, meeting_period: '',
  discoverable: true, open_for_members: true, created_at: '2026-01-01T00:00:00Z',
};
const step = {
  id: 1,
  translations: { en: { title: 'Saved title', fallback: false }, nl: { title: 'Bewaarde titel', fallback: false } },
  references: [], questions: [], media: [],
  urls: { en: 'https://example.org/step/1', nl: 'https://example.org/stap/1' },
};

test('new group step search excludes completed steps but keeps active and untouched steps', () => {
  const steps = [{ id: 1, title: 'Follow me' }, { id: 2, title: 'Follow him' }, { id: 3, title: 'Pray' }];
  const treatments = [{ step_id: 1, completed_at: '2026-01-01' }, { step_id: 2, completed_at: null }];
  assert.deepEqual(searchNewGroupSteps(steps, treatments, '').map((item) => item.id), [2, 3]);
  assert.deepEqual(searchNewGroupSteps(steps, treatments, 'follow').map((item) => item.id), [2]);
});

test('prioritizes used reactions and fits suggestions into available width', () => {
  assert.deepEqual(visibleReactionEmoji({ '🔥': 2, '👍': 1 }, '🔥', true, 166, {}),
    ['👍', '🔥', '❤️', '🙏']);
  assert.deepEqual(visibleReactionEmoji({ '🔥': 2 }, '🔥', true, 124, {}),
    ['🔥', '👍', '❤️']);
  assert.deepEqual(visibleReactionEmoji({ '🔥': 2 }, '🔥', true, 124, { '🔥': 60 }),
    ['🔥', '👍']);
  assert.deepEqual(visibleReactionEmoji({ '🔥': 2 }, '💡', false, 40, {}), ['🔥', '💡']);
  assert.deepEqual(visibleReactionEmoji({ '👍': 1, '❤️': 1, '🙏': 1, '😊': 1, '🔥': 1 }, '', true, 80, {}),
    ['👍', '❤️', '🙏', '😊', '🔥']);
});

test('encodes conversation pagination', () => {
  assert.equal(messagePagePath('messages/'), 'messages/');
  assert.equal(messagePagePath('messages/', { before: 12 }), 'messages/?before=12');
  assert.equal(messagePagePath('messages/', { after: 0 }), 'messages/?after=0');
});

test('only marks sufficiently visible messages as read', () => {
  assert.equal(messageIsVisible(100, 80, 90, 200), true);
  assert.equal(messageIsVisible(100, 80, 120, 240), false);
  assert.equal(messageIsVisible(0, 1000, 100, 500), true);
  assert.equal(messageIsVisible(450, 1000, 100, 500), false);
  assert.equal(messageIsVisible(0, 10, 100, 100), false);
});

test('history responses distinguish a revoked interval from missing or invalid revocation data', () => {
  const grant = { id: 1, group_id: 1, user_id: 2, started_at: '2026-11-01T10:00:00Z',
    ended_at: '2026-11-02T10:00:00Z', revoked_at: null };
  const parse = (item) => grantPage({ grants: [item], next_before: null }).grants[0];
  assert.equal(parse(grant).revoked, false);
  assert.equal(parse({ ...grant, revoked_at: '2026-12-01T10:00:00Z' }).revoked, true);
  assert.throws(() => parse({ ...grant, revoked_at: undefined }));
  assert.throws(() => parse({ ...grant, revoked_at: 'invalid' }));
});

test('opening unread messages also loads the canonical page needed when reopened offline', async () => {
  const page = { messages: [{ id: 8 }, { id: 9 }], more: true, can_write: true };
  const cursors = [];
  const load = async (cursor) => { cursors.push(cursor); return page; };
  assert.deepEqual(await initialMessagePage(load, 9),
    { page, older: true, later: false, loadContext: false });
  assert.deepEqual(cursors, [undefined]);
});

test('older unread anchors retain their earlier context and forward pagination', async () => {
  const latest = { messages: [{ id: 80 }], more: true, can_write: true };
  const anchored = { messages: [{ id: 8 }], more: true, can_write: true };
  const cursors = [];
  const load = async (cursor) => { cursors.push(cursor); return cursor ? anchored : latest; };
  assert.deepEqual(await initialMessagePage(load, 8),
    { page: anchored, older: true, later: true, loadContext: true });
  assert.deepEqual(cursors, [undefined, { after: 7 }]);
});

test('validates personal group step notification snapshots', () => {
  const value = { last_group_id: 1, groups: [{ id: 1, unread: 2, through: 7, steps: [{ id: 3, unread: 2 }] }] };
  assert.deepEqual(parseGroupStepNotices(value), value);
  assert.throws(() => parseGroupStepNotices({ ...value, groups: [{ ...value.groups[0], unread: 3 }] }));
  assert.throws(() => parseGroupStepNotices({ ...value, groups: [value.groups[0], value.groups[0]] }));
});

test('validates private recipients and personal unread status', () => {
  const conversation = { id: 2, other: { id: 3, name: 'Example' }, unread: 1, first_unread: 42 };
  assert.deepEqual(parsePrivateConversation(conversation), conversation);
  assert.throws(() => parsePrivateConversation({ ...conversation, first_unread: null }));
  assert.deepEqual(parsePrivateRecipients([{ id: 3, name: 'Example' }]), [{ id: 3, name: 'Example' }]);
  assert.throws(() => parsePrivateRecipients([{ id: 0, name: 'Example' }]));
});

test('validates conversation lists and paginated messages', () => {
  const channel = { id: 1, step_id: null, name: 'Group', icon: 'heart', image_updated_at: null, unread: 0, first_unread: null };
  const conversation = { id: 2, step_id: 1, name: '', icon: 'chat', image_updated_at: null, unread: 0, first_unread: null };
  assert.deepEqual(parseConversationList({ conversations: [channel, conversation], can_write: true }),
    { conversations: [channel, conversation], can_write: true });
  assert.equal(parseConversation({ ...channel, is_pinned: true }).is_pinned, true);
  assert.throws(() => parseConversation({ ...channel, is_pinned: 'true' }));
  assert.throws(() => parseConversationList({ conversations: [channel], can_write: true, channel_management: true }));
  assert.equal(parseConversationList({ conversations: [{ ...channel, is_pinned: false }], can_write: true, channel_management: true }).channel_management, true);
  assert.throws(() => parseConversation({ ...conversation, step_id: 78 }));
  assert.throws(() => parseConversation({ ...channel, name: '' }));
  assert.throws(() => parseConversation({ ...channel, icon: 'invalid' }));
  const message = { id: 2, user_id: 1, name: 'Member', own: true, text: 'Hello', reply_to: 1, created_at: '2026-01-01',
    reply: { id: 1, user_id: 2, name: 'Alex', text: 'Hahahaha ongeloofelijk!', has_image: false },
    reactions: { '👍': 2 }, reactors: [{ user_id: 1, name: 'Member', emoji: '👍' }], own_reaction: '👍', read: true, has_image: false };
  const page = { messages: [message], more: false, can_write: true };
  assert.deepEqual(parseMessagePage(page), page);
  assert.equal(parseMessagePage({ ...page, messages: [{ ...message, reply_to: null, reply: null }] }).messages[0].reply, null);
  assert.throws(() => parseMessagePage(page, 'query'));
  assert.deepEqual(parseMessagePage({ ...page, search: 'query' }, 'query'), page);
  assert.throws(() => parseMessagePage({ ...page, messages: [message, message] }));
  assert.throws(() => parseMessagePage({ ...page, messages: [{ ...message, reply_to: '1' }] }));
  assert.throws(() => parseMessagePage({ ...page, messages: [{ ...message, reply: null }] }));
  assert.throws(() => parseMessagePage({ ...page, messages: [{ ...message, reply: { ...message.reply, id: 99 } }] }));
  assert.throws(() => parseMessagePage({ ...page, messages: [{ ...message, has_image: 'yes' }] }));
  assert.throws(() => parseMessagePage({ ...page, messages: [{ ...message, reactions: { '👍': 0 } }] }));
  assert.throws(() => parseMessagePage({ ...page, messages: [{ ...message, reactors: [{ user_id: 0, name: '', emoji: '👍' }] }] }));
});

test('reply excerpts keep the first two sentences and normalize line breaks', () => {
  assert.equal(replyExcerpt('Hahahaha ongeloofelijk!'), 'Hahahaha ongeloofelijk!');
  assert.equal(replyExcerpt('Hallo!\nWat mooi? De rest is langer.'), 'Hallo! Wat mooi?');
  assert.equal(replyExcerpt('Nog geen punt maar wel tekst'), 'Nog geen punt maar wel tekst');
  assert.equal(replyExcerpt(' \n '), '');
});

test('only extracts safe web links from message text', () => {
  assert.deepEqual(messageLinks('See (https://example.org/a), https://example.org/b?q=1! and https://example.org/a'),
    ['https://example.org/a', 'https://example.org/b?q=1']);
  assert.deepEqual(messageLinks('javascript:alert(1) https://user:pass@example.org/ http://[broken'), []);
});

test('validates media progress and discussion responses', () => {
  const id = '12345678-1234-5678-9234-567812345678';
  const progress = { media: [{ index: 0, id }, { index: 1, id: null }], completed: [id, 'bible'],
    statuses: { [id]: 'skipped', bible: 'viewed' },
    summaries: { [id]: { reactions: { '🎉': 2 }, reactors: [], own_reaction: '🎉', unread: 1,
      unread_by_section: { question: 1, comment: 0 } } }, questions_unread: 2, can_write: true };
  assert.deepEqual(parseMediaSummary(progress.summaries[id]), progress.summaries[id]);
  assert.throws(() => parseMediaSummary({ ...progress.summaries[id], unread_by_section: { question: 0, comment: 0 } }));
  assert.deepEqual(parseProgress(progress), progress);
  assert.throws(() => parseProgress({ ...progress, questions_unread: -1 }));
  assert.throws(() => parseProgress({ ...progress, questions_unread: undefined }));
  assert.throws(() => parseProgress({ ...progress, completed: ['other'] }));
  assert.throws(() => parseProgress({ ...progress, media: [{ index: 1, id }] }));
  assert.throws(() => parseProgress({ ...progress, statuses: { [id]: 'unknown', bible: 'viewed' } }));
  assert.throws(() => parseProgress({ ...progress, summaries: { [id]: { reactions: {}, own_reaction: '', unread: -1 } } }));
  assert.throws(() => parseProgress({ ...progress, summaries: { [id]: {
    reactions: {}, own_reaction: '', unread: 1, unread_by_section: { question: 1, comment: 1 },
  } } }));
  const discussion = { messages: [{ id: 1, user_id: 1, name: 'Alex', own: true, can_delete: true, kind: 'question', text: 'Why?', reply_to: null,
    created_at: '2026-01-01', has_image: false, reactors: [], own_reaction: '' }], reactions: [{ user_id: 1, emoji: '👍', name: 'Alex' }], own_reaction: '👍' };
  assert.deepEqual(parseDiscussion(discussion), discussion);
  assert.equal(parseDiscussion({ ...discussion, messages: [{ ...discussion.messages[0], name: null }] }).messages[0].name, null);
  const { name: _name, ...olderMessage } = discussion.messages[0];
  assert.equal(parseDiscussion({ ...discussion, messages: [olderMessage] }).messages[0].name, null);
  assert.throws(() => parseDiscussion({ ...discussion, messages: [{ ...discussion.messages[0], name: 7 }] }));
  assert.equal(parseDiscussion({ ...discussion, reactions: [{ user_id: 1, emoji: '👍' }] }).reactions[0].name, null);
  assert.throws(() => parseDiscussion({ ...discussion, reactions: [{ user_id: 1, emoji: '👍', name: 7 }] }));
  assert.throws(() => parseDiscussion({ ...discussion, messages: [{ ...discussion.messages[0], can_delete: 'yes' }] }));
  assert.throws(() => parseDiscussion({ ...discussion, reactions: [{ user_id: 1, emoji: 'unexpected' }] }));
  assert.throws(() => parseDiscussion({ ...discussion, messages: [{ ...discussion.messages[0], reply_to: 2 }] }));
  assert.throws(() => parseDiscussion({ ...discussion, messages: [{ ...discussion.messages[0], reply_to: 1 }] }));
  const photo = { ...discussion.messages[0], text: '', has_image: true,
    reactors: [{ user_id: 1, emoji: '❤️', name: 'Alex' }], own_reaction: '❤️' };
  assert.deepEqual(parseDiscussion({ ...discussion, messages: [photo] }).messages[0], photo);
  assert.throws(() => parseDiscussion({ ...discussion, messages: [{ ...photo, has_image: false }] }));
  assert.throws(() => parseDiscussion({ ...discussion, messages: [{ ...photo, reactors: [{ user_id: 1, emoji: 'invalid', name: null }] }] }));
});

test('accepts only encoded private preview images', () => {
  assert.equal(parseGroupMediaImage({ image: '/9j/2Q==' }), 'data:image/jpeg;base64,/9j/2Q==');
  for (const image of ['', 'bad', 'aa==junk', 'data:image/jpeg;base64,AAAA']) {
    assert.throws(() => parseGroupMediaImage({ image }));
  }
});

test('keeps answers with their original question or comment', () => {
  const message = (id, kind, reply_to) => ({ id, kind, reply_to, user_id: 1, own: true, can_delete: true, text: `Message ${id}`, created_at: '2026-01-01' });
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

test('discovery and map use the same encoded text and independent size filters', () => {
  const filters = { meeting_frequency: null, meeting_day: 0, meeting_period: '',
    language: 'nl', audience: 'Young & old', city: 'Test city', max_members: 5, max_participants: 12 };
  const query = groupFilterQuery(filters);
  assert.equal(query, '?meeting_day=0&language=nl&audience=Young+%26+old&city=Test+city&max_participants=12&max_members=5');
  const url = new URL(groupMapUrl('http://127.0.0.1:8001/', filters, 'nl'));
  assert.equal(url.pathname, '/groups/map/');
  assert.equal(url.searchParams.get('max_members'), '5');
  assert.equal(url.searchParams.get('max_participants'), '12');
  assert.equal(url.searchParams.get('locale'), 'nl');
});

test('group locations and membership counts reject malformed data and preserve old payloads', () => {
  const parse = (item) => parseGroups({ mine: [], discoverable: [item], requested_group_ids: [] }).discoverable[0];
  assert.equal(parse({ ...group, active_member_count: 0, max_participants: 8, map_latitude: 0, map_longitude: 0 }).map_latitude, 0);
  for (const fields of [{ map_latitude: 91, map_longitude: 0 }, { map_latitude: 1, map_longitude: null },
    { max_participants: -1 }, { active_member_count: 1.5 }, { map_label: 7 }]) {
    assert.throws(() => parse({ ...group, ...fields }));
  }
  const { active_member_count, max_participants, map_latitude, map_longitude, map_label, ...oldGroup } = group;
  assert.equal(parse(oldGroup).active_member_count, null);
});

test('city choices and map messages validate coordinates and selected group IDs', () => {
  const place = { token: 'signed-place', label: 'Fictional town', latitude: 52.1, longitude: 5.2 };
  assert.deepEqual(parsePlaces({ places: [place] }), [place]);
  assert.throws(() => parsePlaces({ places: [{ ...place, latitude: Infinity }] }));
  assert.throws(() => parsePlaces({ places: [{ ...place, token: '' }] }));
  assert.deepEqual(parseMapMessage('{"type":"group","id":2}'), { type: 'group', id: 2 });
  assert.deepEqual(parseMapMessage('{"type":"ready"}'), { type: 'ready' });
  assert.throws(() => parseMapMessage('{"type":"group","id":-1}'));
});

test('validates private preparation responses', () => {
  assert.deepEqual(parsePreparation({ notes: 'Example', prepared: true }), { notes: 'Example', prepared: true, notes_document: null });
  assert.throws(() => parsePreparation({ notes: 'Example', prepared: 'true' }));
});

test('validates account-specific group navigation and request counts', () => {
  const navigation = { last_group_id: 1, pending_count: 2, pending_groups: [{ id: 1, name: 'Group', count: 2 }],
    invitation_groups: [{ id: 1, count: 1 }], welcomes: [{ id: 3, first_group: true, group }] };
  assert.deepEqual(parseGroupNavigation(navigation), navigation);
  assert.throws(() => parseGroupNavigation({ ...navigation, pending_count: 1 }));
  assert.throws(() => parseGroupNavigation({ ...navigation, pending_groups: [{ id: 1, name: 'Group', count: -1 }] }));
  assert.throws(() => parseGroupNavigation({ ...navigation, last_group_id: 0 }));
  assert.throws(() => parseGroupNavigation({ ...navigation, invitation_groups: [{ id: 1, count: 0 }] }));
  assert.throws(() => parseGroupNavigation({ ...navigation, welcomes: [{ id: 3, first_group: 'yes', group }] }));
});

test('requires a returning-member indicator for history decisions', () => {
  const request = { id: 1, user_id: 2, email: 'member@example.invalid', created_at: '2026-01-01', returning: false };
  assert.deepEqual(parseRequests([request]), [request]);
  assert.throws(() => parseRequests([{ ...request, returning: 'false' }]));
});

test('validates grouped step proposals and their proposers', () => {
  const proposal = { step_id: 1, mine: true, proposers: [{ id: 1, name: 'Member' }, { id: 2, name: '' }] };
  assert.deepEqual(parseStepProposals([proposal]), [proposal]);
  assert.throws(() => parseStepProposals([proposal, proposal]));
  assert.throws(() => parseStepProposals([{ ...proposal, proposers: [] }]));
  assert.throws(() => parseStepProposals([{ ...proposal, proposers: [proposal.proposers[0], proposal.proposers[0]] }]));
  assert.throws(() => parseStepProposals([{ ...proposal, mine: 'true' }]));
});

test('validates group step status and rejects inconsistent responses', () => {
  const value = { group: { id: 1, name: 'Group' }, steps: [
    { id: 1, status: 'completed' }, { id: 2, status: 'active' },
  ] };
  assert.deepEqual(parseGroupStepStatus(value), { group: value.group, steps: { 1: 'completed', 2: 'active' } });
  assert.deepEqual(parseGroupStepStatus({ group: null, steps: [] }), { group: null, steps: {} });
  assert.throws(() => parseGroupStepStatus({ group: null, steps: value.steps }));
  assert.throws(() => parseGroupStepStatus({ ...value, steps: [value.steps[0], value.steps[0]] }));
  assert.throws(() => parseGroupStepStatus({ ...value, steps: [{ id: 78, status: 'active' }] }));
  assert.throws(() => parseGroupStepStatus({ ...value, steps: [{ id: 1, status: 'skipped' }] }));
});

test('validates group membership information', () => {
  const groups = { mine: [group], discoverable: [], requested_group_ids: [2] };
  assert.deepEqual(parseGroups(groups), groups);
  assert.throws(() => parseGroups({ ...groups, requested_group_ids: [2, 2] }));
  assert.deepEqual(parseArchivedGroups([{ id: 1, name: 'Group' }]), [{ id: 1, name: 'Group' }]);
  assert.throws(() => parseArchivedGroups([{ id: 0, name: 'Group' }]));
  assert.deepEqual(parseGroupDetail({
    group, leader: false, members: [{ id: 2, leader: false, name: 'Member', email: 'member@example.com', phone: '' },
      { id: 3, leader: true, name: 'Leader', email: 'leader@example.com', phone: '+31 6 12345678' }],
  }).members[1], { id: 3, leader: true, name: 'Leader', email: 'leader@example.com', phone: '+31 6 12345678' });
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
