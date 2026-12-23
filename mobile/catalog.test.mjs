import assert from 'node:assert/strict';
import test from 'node:test';
import { groupReferences, parseCatalog, parseLocalizedCatalog, searchSteps } from './catalog.ts';

function document() {
  return {
    steps: Array.from({ length: 77 }, (_, index) => ({
      id: index + 1,
      translations: {
        en: { title: `Step ${index + 1}`, fallback: false },
        nl: { title: `Stap ${index + 1}`, fallback: false },
      },
      references: [{
        kind: 'primary',
        display: { en: { text: 'Matthew 1:1', fallback: false }, nl: { text: 'Matteüs 1:1', fallback: false } },
      }],
      questions: [{ en: { text: 'Question?', fallback: false }, nl: { text: 'Vraag?', fallback: false } }],
      media: [
        { title: 'Dutch', type: 'book', language: 'nl', url: 'https://example.org/nl' },
        { title: 'English', type: 'book', language: 'en', url: 'https://example.org/en' },
      ],
      urls: { en: 'https://example.org/en', nl: 'https://example.org/nl' },
    })),
  };
}

test('reads localized step content and filters resources by language', () => {
  const input = document();
  input.steps[0].questions[0].nl = { text: 'Question?', fallback: true };
  const dutch = parseCatalog(input, 'nl')[0];
  assert.equal(dutch.title, 'Stap 1');
  assert.equal(dutch.references[0].text, 'Matteüs 1:1');
  assert.deepEqual(dutch.questions[0], { text: 'Question?', fallback: true });
  assert.equal(dutch.media.length, 2);
  assert.deepEqual(dutch.media.map((item) => item.sourceIndex), [0, 1]);
  assert.deepEqual(parseCatalog(input, 'en')[0].media.map((item) => item.title), ['English']);
  assert.deepEqual(parseCatalog(input, 'en')[0].media.map((item) => item.sourceIndex), [1]);
});

test('prepares both languages from the same catalog', () => {
  const steps = parseLocalizedCatalog(document());
  assert.equal(steps.en[0].title, 'Step 1');
  assert.equal(steps.nl[0].title, 'Stap 1');
  assert.deepEqual(steps.en[0].media.map((item) => item.title), ['English']);
  assert.deepEqual(steps.nl[0].media.map((item) => item.title), ['Dutch', 'English']);
});

test('reads optional public song artists while preserving source indices and old catalogs', () => {
  const input = document();
  assert.equal(parseCatalog(input, 'en')[0].media[0].author, '');
  input.steps[0].media[1].author = 'Example artist';
  const medium = parseCatalog(input, 'en')[0].media[0];
  assert.equal(medium.author, 'Example artist');
  assert.equal(medium.sourceIndex, 1);
  input.steps[0].media[1].author = 42;
  assert.throws(() => parseCatalog(input, 'en'));
});

test('rejects duplicate steps, missing translations and unsafe links', () => {
  const duplicate = document();
  duplicate.steps[76].id = 1;
  assert.throws(() => parseCatalog(duplicate, 'en'));
  const missing = document();
  delete missing.steps[0].questions[0].nl;
  assert.throws(() => parseCatalog(missing, 'nl'));
  const unsafe = document();
  unsafe.steps[0].media[0].url = 'javascript:alert(1)';
  assert.throws(() => parseCatalog(unsafe, 'nl'));
});

test('accepts optional attributed drawings and rejects invalid ones', () => {
  const input = document();
  input.steps[0].drawing = { url: 'https://example.org/drawing.jpg', author: 'Jenske Visser' };
  assert.deepEqual(parseCatalog(input, 'en')[0].drawing, input.steps[0].drawing);
  assert.equal(parseCatalog(input, 'en')[1].drawing, null);
  input.steps[0].drawing.url = 'javascript:alert(1)';
  assert.throws(() => parseCatalog(input, 'en'));
  input.steps[0].drawing = { url: 'https://example.org/drawing.jpg', author: '' };
  assert.throws(() => parseCatalog(input, 'en'));
});

test('searches localized titles case-insensitively and restores the list when cleared', () => {
  const steps = parseCatalog(document(), 'nl');
  assert.deepEqual(searchSteps(steps, ' STAP 77 ').map((step) => step.id), [77]);
  assert.deepEqual(searchSteps(steps, 'missing'), []);
  assert.equal(searchSteps(steps, ' ').length, 77);
});

test('reads available passages and rejects unapproved or malformed editions', () => {
  const input = document();
  const ref = input.steps[0].references[0];
  assert.equal(parseCatalog(input, 'nl')[0].references[0].passages, null);
  ref.passages = {
    openvertaling: '1:1 tekst', 'openvertaling-parafrase': null,
    statenvertaling: '1:1 tekst', asv: '1:1 text',
  };
  assert.equal(parseCatalog(input, 'nl')[0].references[0].passages.openvertaling, '1:1 tekst');
  ref.passages.kjv = 'restricted';
  assert.throws(() => parseCatalog(input, 'en'));
  delete ref.passages.kjv;
  ref.passages.asv = '';
  assert.throws(() => parseCatalog(input, 'en'));
});

test('groups Bible references in website order without losing original passage indices', () => {
  const refs = parseCatalog(document(), 'en')[0].references;
  const grouped = groupReferences([
    { ...refs[0], kind: 'study' }, { ...refs[0], kind: 'direct' },
    refs[0], { ...refs[0], kind: 'future' }, { ...refs[0], kind: 'direct' },
  ]);
  assert.deepEqual(grouped.map(({ kind }) => kind), ['primary', 'direct', 'study', 'future']);
  assert.deepEqual(grouped.map(({ items }) => items.map(({ index }) => index)), [[2], [1, 4], [0], [3]]);
  assert.deepEqual(groupReferences([]), []);
});
