import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { boundedScrollPosition, revealScrollPosition } from './scrollPosition.ts';

test('section jumps stay inside the scrollable range on large and small screens', () => {
  assert.equal(boundedScrollPosition(1500, 1800, 1000), 800);
  assert.equal(boundedScrollPosition(1500, 1800, 300), 1500);
  assert.equal(boundedScrollPosition(100, 500, 900), 0);
  assert.equal(boundedScrollPosition(-10, 1000, 300), 0);
});

test('reveals a conversation bottom while preserving top-aligned navigation', () => {
  assert.equal(revealScrollPosition(100, 800, 50, 500, true), 358);
  assert.equal(revealScrollPosition(100, 400, 50, 500, true), 0);
  assert.equal(revealScrollPosition(100, 300, 50, 500, false), 342);
  assert.equal(revealScrollPosition(100, 40, 50, 500, false), 82);
});
