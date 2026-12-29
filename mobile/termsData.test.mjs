import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAcceptedTerms, parseTerms } from './termsData.ts';

test('terms require a version, explicit acceptance status and readable content', () => {
  const document = { version: 'draft-1', title: 'Terms', notice: 'Draft',
    accepted: false, sections: [{ title: 'Photos', body: 'Only share with permission.' }], links: [] };
  assert.deepEqual(parseTerms(document), document);
  assert.throws(() => parseTerms({ ...document, version: '' }));
  assert.throws(() => parseTerms({ ...document, accepted: undefined }));
  assert.throws(() => parseTerms({ ...document, sections: [] }));
  assert.throws(() => parseTerms({ ...document, links: [{ title: 'Unsafe', url: 'javascript:alert(1)' }] }));
});

test('acceptance must be confirmed for the version explicitly agreed to', () => {
  const document = { version: 'draft-1', title: 'Terms', notice: 'Draft',
    accepted: true, sections: [{ title: 'Example', body: 'Example' }], links: [] };
  assert.deepEqual(parseAcceptedTerms(document, 'draft-1'), document);
  assert.throws(() => parseAcceptedTerms({ ...document, accepted: false }, 'draft-1'));
  assert.throws(() => parseAcceptedTerms(document, 'draft-2'));
});
