import test from 'node:test';
import assert from 'node:assert/strict';
import { avatarColorHex, avatarColorValues } from './avatarColors.ts';

test('avatar picker converts preset, grayscale and arbitrary colors without losing the saved color', () => {
  for (const hex of ['#705938', '#ffffff', '#000000', '#24713c', '#568bd4']) {
    assert.equal(avatarColorHex(avatarColorValues(hex)), hex);
  }
  assert.equal(avatarColorHex({ h: 120, s: 100, v: 100 }), '#00ff00');
  assert.equal(avatarColorHex({ h: 360, s: 100, v: 100 }), '#ff0000');
  assert.throws(() => avatarColorValues('rgb(1,2,3)'));
  assert.throws(() => avatarColorHex({ h: NaN, s: 100, v: 100 }));
});
