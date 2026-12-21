import test from 'node:test';
import assert from 'node:assert/strict';
import { fitTextScale } from './fitText.ts';

test('scales text down to fit and restores its size when space returns', () => {
  assert.equal(fitTextScale(0, 200), 1);
  assert.equal(fitTextScale(200, 200), 1);
  assert.equal(fitTextScale(300, 200), 1);
  const fittedWidth = 200 * fitTextScale(100, 200);
  assert.ok(fittedWidth <= 100 && fittedWidth > 90);
});
