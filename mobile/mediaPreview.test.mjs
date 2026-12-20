import assert from 'node:assert/strict';
import test from 'node:test';
import { parseYoutubePreview, youtubePreviewUrl, youtubeVideoId } from './youtubePreview.ts';

const id = 'M7lc1UVf-VE';

test('recognizes supported YouTube video links without accepting lookalike domains', () => {
  for (const url of [
    `https://www.youtube.com/watch?v=${id}`, `https://youtu.be/${id}`,
    `https://www.youtube.com/embed/${id}?feature=oembed`, `https://youtube.com/shorts/${id}`,
  ]) assert.equal(youtubeVideoId(url), id);
  for (const url of [
    `https://youtube.com.evil.example/watch?v=${id}`, `https://youtube.com@evil.example/watch?v=${id}`,
    `https://evil.example/youtube.com/embed/${id}`, 'https://youtube.com/playlist?list=abc',
    `http://youtube.com/watch?v=${id}`, 'https://youtu.be/invalid',
  ]) assert.equal(youtubeVideoId(url), null);
});

test('accepts only matching YouTube thumbnail metadata', () => {
  const thumbnail = `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
  assert.deepEqual(parseYoutubePreview({ title: 'Video', thumbnail }, id), { title: 'Video', thumbnail });
  assert.equal(youtubePreviewUrl('http://localhost:8001/', id), `http://localhost:8001/api/v1/media/youtube/${id}/`);
  assert.throws(() => parseYoutubePreview({ title: 'Video', thumbnail: 'https://evil.example/image.jpg' }, id));
  assert.throws(() => parseYoutubePreview({ title: 'Video', thumbnail: 'https://i.ytimg.com/vi/other/image.jpg' }, id));
  assert.throws(() => parseYoutubePreview({ title: '', thumbnail }, id));
});
