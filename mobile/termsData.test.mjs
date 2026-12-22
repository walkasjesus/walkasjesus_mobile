import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTerms } from './termsData.ts';

test('terms require a version, explicit acceptance status and readable content', () => {
  const document = { version: 'draft-1', title: 'Terms', notice: 'Draft',
    accepted: false, sections: [{ title: 'Photos', body: 'Only share with permission.' }], links: [] };
  assert.deepEqual(parseTerms(document), document);
  assert.throws(() => parseTerms({ ...document, version: '' }));
  assert.throws(() => parseTerms({ ...document, accepted: undefined }));
  assert.throws(() => parseTerms({ ...document, sections: [] }));
  assert.throws(() => parseTerms({ ...document, links: [{ title: 'Unsafe', url: 'javascript:alert(1)' }] }));
});
