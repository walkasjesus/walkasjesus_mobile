import assert from 'node:assert/strict';
import { instagramReelUrl, tiktokPlayerUrl } from './shortVideo.ts';

test('Instagram Reels normalize without forwarding tracking or credentials', () => {
  assert.equal(instagramReelUrl('https://www.instagram.com/reels/DhQNtYFN9iV?tracking=1'),
    'https://www.instagram.com/reel/DhQNtYFN9iV/');
  for (const url of ['https://instagram.com.evil.example/reel/DhQNtYFN9iV/',
    'https://user@instagram.com/reel/DhQNtYFN9iV/', 'https://instagram.com/p/abc/']) {
    assert.equal(instagramReelUrl(url), null);
  }
});

test('TikTok embeds require a canonical trusted video URL', () => {
  assert.equal(tiktokPlayerUrl('https://www.tiktok.com/@praise.break163/video/7662173655295659277?track=1'),
    'https://www.tiktok.com/player/v1/7662173655295659277');
  for (const url of ['https://tiktok.com.evil.example/@a/video/7662173655295659277',
    'https://vm.tiktok.com/short', 'https://www.tiktok.com/@a/video/not-a-number',
    'https://user@www.tiktok.com/@a/video/7662173655295659277']) {
    assert.equal(tiktokPlayerUrl(url), null);
  }
});
import test from 'node:test';
import { isYoutubeEmbedUrl, parseYoutubePreview, youtubeAppReferrer, youtubePreviewUrl, youtubeVideoId } from './youtubePreview.ts';
import { linkDetails } from './linkPreviewData.ts';
import { parseGuestMusicSettings, parseMediaPreferences, parseStepSongs, selectedSongProvider, songSources } from './songs.ts';

const id = 'M7lc1UVf-VE';
const spotifyId = '7makk4oTQel546B0PZlDM5';

test('identifies the native application without exposing paths or credentials', () => {
  assert.equal(youtubeAppReferrer('nl.wandelalsjezus.app'), 'https://nl.wandelalsjezus.app');
  assert.equal(youtubeAppReferrer('host.exp.Exponent'), 'https://host.exp.Exponent');
  for (const id of [null, '', 'not a domain', 'app.example/path', 'user@app.example', 'https://app.example']) {
    assert.equal(youtubeAppReferrer(id), null);
  }
  assert.equal(isYoutubeEmbedUrl('https://www.youtube-nocookie.com/embed/Ov9HeCXJ4bI'), true);
  for (const url of ['https://www.youtube-nocookie.com.evil.test/embed/Ov9HeCXJ4bI',
    'https://www.youtube-nocookie.com/embed/invalid', 'https://www.tiktok.com/player/v1/123']) {
    assert.equal(isYoutubeEmbedUrl(url), false);
  }
});

test('song alternatives retain source identity and do not mix changed or historical metadata', () => {
  const song = { title: 'Example', author: 'Artist', url: `https://youtu.be/${id}`, type: 'song', language: 'en', sourceIndex: 5 };
  const spotify_url = `https://open.spotify.com/track/${spotifyId}`;
  const data = parseStepSongs({ songs: [{ url: song.url, title: song.title, author: song.author, status: 'matched', spotify_url }],
    playlist_url: `https://open.spotify.com/playlist/${spotifyId}`, pending: false, sync_error: false });
  assert.deepEqual(songSources(song, data), { youtube: song.url, spotify: spotify_url });
  assert.equal(songSources({ ...song, title: 'Different historical title' }, data).spotify, null);
  assert.equal(songSources({ ...song, author: 'Other artist' }, data).spotify, null);
  assert.equal(songSources({ ...song, author: undefined }, data).spotify, spotify_url);
  assert.equal(songSources({ ...song, author: '' }, data).spotify, spotify_url);
  assert.equal(songSources({ ...song, author: undefined }, {
    ...data, songs: [...data.songs, { ...data.songs[0], author: 'Another artist' }],
  }).spotify, null);
  assert.equal(song.author, 'Artist');
  assert.equal(songSources({ ...song, url: 'https://youtu.be/other-video' }, data).spotify, null);
  assert.deepEqual(songSources({ ...song, url: spotify_url }, null), { youtube: null, spotify: spotify_url });
  assert.equal(songSources({ ...song, url: spotify_url }, { ...data,
    songs: [{ ...data.songs[0], url: spotify_url, status: 'unavailable', spotify_url: null }] }).spotify, null);
  assert.deepEqual(parseMediaPreferences({ song_provider: 'spotify', spotify_embed_allowed: true }),
    { song_provider: 'spotify', spotify_embed_allowed: true });
  assert.throws(() => parseMediaPreferences({ song_provider: 'unknown', spotify_embed_allowed: true }));
  assert.throws(() => parseMediaPreferences({ song_provider: 'spotify', spotify_embed_allowed: false }));
  assert.throws(() => parseStepSongs({ ...data, songs: [{ ...data.songs[0], spotify_url: 'https://evil.example/track/1' }] }));
  assert.throws(() => parseStepSongs({ ...data, songs: [{ ...data.songs[0], status: 'no_match' }] }));
});

test('guest music settings require explicit device permission and reject corrupt saved settings', () => {
  assert.deepEqual(parseGuestMusicSettings(null), { song_provider: 'youtube', spotify_allowed: false });
  assert.deepEqual(parseGuestMusicSettings('{"song_provider":"spotify","spotify_allowed":true}'),
    { song_provider: 'spotify', spotify_allowed: true });
  for (const value of ['invalid', 'null', '{}', '{"song_provider":"spotify","spotify_allowed":"true"}',
    '{"song_provider":["spotify"],"spotify_allowed":true}', '{"song_provider":"other","spotify_allowed":true}']) {
    assert.throws(() => parseGuestMusicSettings(value));
  }
});

test('a playlist response must belong to the requested interface language', () => {
  const document = { songs: [], podcasts: [], playlist_url: `https://open.spotify.com/playlist/${spotifyId}`,
    pending: false, sync_error: false };
  for (const language of ['en', 'nl']) {
    assert.equal(parseStepSongs({ ...document, language }, language).playlist_url, document.playlist_url);
    assert.throws(() => parseStepSongs(document, language));
    assert.throws(() => parseStepSongs({ ...document, language: language === 'en' ? 'nl' : 'en' }, language));
  }
});

test('podcast alternatives use episodes, stay separate from songs and support historical identities', () => {
  const podcast = { title: 'Episode', author: 'Show', url: `https://youtu.be/${id}`, type: 'podcast', language: 'en', sourceIndex: 6 };
  const spotify_url = `https://open.spotify.com/episode/${spotifyId}`;
  const row = { url: podcast.url, title: podcast.title, author: podcast.author, status: 'matched', spotify_url };
  const data = parseStepSongs({ songs: [], podcasts: [row], playlist_url: null, pending: false, sync_error: false });
  assert.equal(songSources(podcast, data).spotify, spotify_url);
  assert.equal(songSources({ ...podcast, author: undefined }, data).spotify, spotify_url);
  assert.equal(songSources({ ...podcast, author: 'Other show' }, data).spotify, null);
  assert.equal(songSources({ ...podcast, type: 'song' }, data).spotify, null);
  assert.equal(songSources({ ...podcast, url: spotify_url }, null).spotify, spotify_url);
  assert.equal(songSources(podcast, { ...data, podcasts: [{ ...row, status: 'unavailable', spotify_url: null }] }).spotify, null);
  assert.deepEqual(parseStepSongs({ songs: [], playlist_url: null, pending: false, sync_error: false }).podcasts, []);
  assert.throws(() => parseStepSongs({ ...data, podcasts: null }));
  assert.throws(() => parseStepSongs({ ...data, podcasts: [{ ...row, spotify_url: spotify_url.replace('/episode/', '/track/') }] }));
});
test('an unavailable provider falls back without changing the saved preference', () => {
  const preference = 'spotify';
  assert.equal(selectedSongProvider(preference, { youtube: 'youtube-url', spotify: null }), 'youtube');
  assert.equal(selectedSongProvider(preference, { youtube: 'youtube-url', spotify: 'spotify-url' }), 'spotify');
  assert.equal(selectedSongProvider('youtube', { youtube: null, spotify: 'spotify-url' }), 'spotify');
  assert.equal(selectedSongProvider(preference, { youtube: null, spotify: null }), null);
});

test('Spotify previews use canonical official embeds without tracking or private URL parameters', () => {
  for (const kind of ['track', 'album', 'artist', 'playlist', 'episode', 'show']) {
    for (const prefix of ['', 'intl-nl/', 'embed/']) {
      assert.deepEqual(linkDetails(`https://open.spotify.com/${prefix}${kind}/${spotifyId}?si=tracking#private`), {
        hostname: 'open.spotify.com', spotify: true,
        embedUrl: `https://open.spotify.com/embed/${kind}/${spotifyId}`,
      });
    }
  }
});

test('untrusted, unsupported and short links never become Spotify embeds', () => {
  for (const url of [
    `https://open.spotify.com.evil.example/track/${spotifyId}`,
    `https://evil.example/track/${spotifyId}`,
    `http://open.spotify.com/track/${spotifyId}`,
    `https://open.spotify.com:8443/track/${spotifyId}`,
    `https://open.spotify.com/track/${spotifyId}/extra`,
    `https://open.spotify.com/unknown/${spotifyId}`,
    'https://open.spotify.com/track/invalid', 'https://spotify.link/shortlink',
  ]) assert.equal(linkDetails(url)?.embedUrl, null);
  for (const url of ['not a URL', 'javascript:alert(1)', 'file:///etc/hosts',
    `https://name:secret@open.spotify.com/track/${spotifyId}`]) assert.equal(linkDetails(url), null);
  assert.equal(linkDetails('https://spotify.link/shortlink').spotify, true);
  assert.deepEqual(linkDetails('https://example.org/blog?secret=hidden#heading'), {
    hostname: 'example.org', spotify: false, embedUrl: null,
  });
});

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
