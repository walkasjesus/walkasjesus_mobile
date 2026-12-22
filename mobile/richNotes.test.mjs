import test from 'node:test';
import assert from 'node:assert/strict';
import { editorHtml, notesText, parseNotes, plainNotes } from './richNotes.ts';
import { messageDate, messageDay, messageTime } from './messageDates.ts';

test('formatted notes preserve plain text, basic marks and literal markup without HTML injection', () => {
  const document = { blocks: [{ heading: true, runs: [{ text: '<img src=x onerror=alert(1)>',
    bold: true, italic: true, underline: true }] }] };
  assert.deepEqual(parseNotes(document), document);
  assert.equal(notesText(plainNotes('One\nTwo')), 'One\nTwo');
  assert.equal(notesText(parseNotes(plainNotes('\n'.repeat(20000)))), '\n'.repeat(20000));
  const html = editorHtml(document, 'en');
  assert.ok(html.includes('&lt;img'));
  assert.ok(!html.includes('<img src=x'));
  assert.throws(() => parseNotes({ blocks: [{ heading: true, runs: [{ text: 'bad' }] }] }));
  assert.throws(() => parseNotes(plainNotes('x'.repeat(20001))));
  assert.throws(() => parseNotes({ ...document, extra: true }));
});

test('chat day boundaries and clock labels use the local day rather than UTC', () => {
  const first = new Date(2026, 11, 20, 23, 59).toISOString();
  const next = new Date(2026, 11, 21, 0, 1).toISOString();
  assert.notEqual(messageDay(first), messageDay(next));
  assert.equal(messageTime(new Date(2026, 11, 21, 14, 44).toISOString(), 'nl'), '14:44');
  assert.match(messageDate(next, 'nl'), /21.*december.*2026/);
  assert.throws(() => messageDay('invalid'));
});
