import assert from 'node:assert/strict';
import test from 'node:test';
import { groupMedia, groupMediaLinkWarning, latestPendingGroupMedium, pendingGroupMediaCount } from './mediaGroups.ts';
import { imageUploadData } from './imageUploads.ts';

test('warns about ambiguous YouTube link types without guessing their contents', () => {
  const id = 'Ov9HeCXJ4bI';
  for (const url of [`https://www.youtube.com/embed/${id}`, `https://youtu.be/${id}`,
    `https://www.youtube.com/watch?v=${id}`]) {
    assert.deepEqual(groupMediaLinkWarning(url, 'shorts'), {
      reason: 'shortUnverified', url: `https://www.youtube.com/shorts/${id}`,
    });
  }
  const short = `https://www.youtube.com/shorts/${id}?feature=share`;
  assert.equal(groupMediaLinkWarning(short, 'shorts'), null);
  assert.deepEqual(groupMediaLinkWarning(short, 'sermon'), { reason: 'shortOtherType', url: short });
  const noCookieShort = `https://www.youtube-nocookie.com/shorts/${id}`;
  assert.deepEqual(groupMediaLinkWarning(noCookieShort, 'shorts'), {
    reason: 'shortUnverified', url: `https://www.youtube.com/shorts/${id}`,
  });
  assert.deepEqual(groupMediaLinkWarning(noCookieShort, 'sermon'), { reason: 'shortOtherType', url: noCookieShort });
  assert.equal(groupMediaLinkWarning('https://example.org/a-sermon', 'sermon'), null);
  assert.equal(groupMediaLinkWarning(`https://youtube.com.evil.example/embed/${id}`, 'shorts'), null);
  assert.equal(groupMediaLinkWarning(`https://user@youtube.com/embed/${id}`, 'shorts'), null);
});

test('photo selection accepts ten MB, accounting for base64 padding, and rejects larger files', () => {
  const image = Buffer.alloc(10_000_000).toString('base64');
  assert.equal(imageUploadData({ base64: image, fileSize: 10_000_000 }), image);
  assert.throws(() => imageUploadData({ base64: Buffer.alloc(10_000_001).toString('base64') }));
  assert.throws(() => imageUploadData({ base64: 'AAAA', fileSize: 10_000_001 }));
  assert.throws(() => imageUploadData(undefined));
});

test('counts group media until viewed or skipped', () => {
  const items = [{ status: null }, { status: 'viewed' }, { status: 'skipped' }, { status: null }];
  assert.equal(pendingGroupMediaCount(items), 2);
  items[0].status = 'skipped';
  items[3].status = 'viewed';
  assert.equal(pendingGroupMediaCount(items), 0);
  items[0].status = null;
  assert.equal(pendingGroupMediaCount(items), 1);
});

test('selects the newest still-pending group medium in server order', () => {
  const items = [{ id: 1, status: null }, { id: 2, status: 'viewed' }, { id: 3, status: null }];
  assert.equal(latestPendingGroupMedium(items)?.id, 3);
  items[2].status = 'skipped';
  assert.equal(latestPendingGroupMedium(items)?.id, 1);
  items[0].status = 'viewed';
  assert.equal(latestPendingGroupMedium(items), null);
  assert.equal(latestPendingGroupMedium([]), null);
});

test('groups available media by distinct type and preserves unknown links', () => {
  const media = [
    { type: 'song', title: 'Song', language: 'en', url: 'https://example.org/song' },
    { type: 'movie', title: 'Film', language: 'en', url: 'https://example.org/film' },
    { type: 'song', title: 'Second song', language: 'nl', url: 'https://example.org/song2' },
    { type: 'new-type', title: 'Other', language: 'en', url: 'https://example.org/other' },
    { type: 'shorts', title: 'Short', language: 'en', url: 'https://example.org/short' },
  ];
  const groups = groupMedia(media);
  assert.deepEqual(groups.map((group) => group.type.id), ['shorts', 'movie', 'other', 'song']);
  assert.deepEqual(groups[3].items.map((item) => item.title), ['Song', 'Second song']);
  assert.equal(groups[2].items[0].url, 'https://example.org/other');
  assert.deepEqual(groupMedia([]), []);
});
