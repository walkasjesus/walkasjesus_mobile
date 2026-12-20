import assert from 'node:assert/strict';
import test from 'node:test';
import { groupMedia } from './mediaGroups.ts';

test('groups available media by distinct type and preserves unknown links', () => {
  const media = [
    { type: 'song', title: 'Song', language: 'en', url: 'https://example.org/song' },
    { type: 'movie', title: 'Film', language: 'en', url: 'https://example.org/film' },
    { type: 'song', title: 'Second song', language: 'nl', url: 'https://example.org/song2' },
    { type: 'new-type', title: 'Other', language: 'en', url: 'https://example.org/other' },
  ];
  const groups = groupMedia(media);
  assert.deepEqual(groups.map((group) => group.type.id), ['movie', 'other', 'song']);
  assert.deepEqual(groups[2].items.map((item) => item.title), ['Song', 'Second song']);
  assert.equal(groups[1].items[0].url, 'https://example.org/other');
  assert.deepEqual(groupMedia([]), []);
});
