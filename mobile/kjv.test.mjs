import assert from 'node:assert/strict';
import test from 'node:test';
import { parseKjvAvailability, parseKjvPassages } from './kjv.ts';

test('validates KJV availability and passage responses', () => {
  assert.equal(parseKjvAvailability({ available: false }), false);
  assert.throws(() => parseKjvAvailability({ available: 'yes' }));
  assert.deepEqual(parseKjvPassages({ passages: ['1:1 Example', null] }, 2), ['1:1 Example', null]);
  assert.throws(() => parseKjvPassages({ passages: [''] }, 1));
  assert.throws(() => parseKjvPassages({ passages: ['example'] }, 2));
  assert.throws(() => parseKjvPassages({ passages: [42] }, 1));
});
