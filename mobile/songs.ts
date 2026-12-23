import type { Medium } from './catalog';
import { linkDetails } from './linkPreviewData.ts';
import { youtubeVideoId } from './youtubePreview.ts';

export type SongProvider = 'youtube' | 'spotify';
export type SongMatch = {
  url: string; title: string; author: string; status: string; spotify_url: string | null;
};
export type StepSongs = {
  songs: SongMatch[]; podcasts: SongMatch[]; playlist_url: string | null; pending: boolean; sync_error: boolean;
};
export type MediaPreferences = { song_provider: SongProvider; spotify_embed_allowed: true };
export type GuestMusicSettings = { song_provider: SongProvider; spotify_allowed: boolean };

export function parseGuestMusicSettings(value: string | null): GuestMusicSettings {
  if (value === null) return { song_provider: 'youtube', spotify_allowed: false };
  const parsed: unknown = JSON.parse(value);
  if (!object(parsed) || (parsed.song_provider !== 'youtube' && parsed.song_provider !== 'spotify') ||
      typeof parsed.spotify_allowed !== 'boolean') throw new Error('Invalid device music settings');
  return { song_provider: parsed.song_provider === 'spotify' ? 'spotify' : 'youtube', spotify_allowed: parsed.spotify_allowed };
}

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function spotifyUrl(value: unknown, kind: 'track' | 'episode' | 'playlist'): value is string | null {
  return value === null || (typeof value === 'string' &&
    new RegExp(`^https://open\\.spotify\\.com/${kind}/[A-Za-z0-9]{22}$`).test(value));
}

export function parseMediaPreferences(value: unknown): MediaPreferences {
  if (!object(value) || (value.song_provider !== 'youtube' && value.song_provider !== 'spotify') ||
      value.spotify_embed_allowed !== true) throw new Error('Invalid media preferences');
  return { song_provider: value.song_provider === 'spotify' ? 'spotify' : 'youtube', spotify_embed_allowed: true };
}

function parseMatches(value: unknown, kind: 'track' | 'episode'): SongMatch[] {
  if (!Array.isArray(value)) throw new Error('Invalid media collection');
  return value.map((item: unknown): SongMatch => {
    if (!object(item) || typeof item.url !== 'string' || typeof item.title !== 'string' || typeof item.author !== 'string' ||
        typeof item.status !== 'string' ||
        !['matched', 'no_match', 'ambiguous', 'missing_artist', 'unavailable', 'pending'].includes(item.status) ||
        !spotifyUrl(item.spotify_url, kind) || (item.status === 'matched') !== (item.spotify_url !== null)) {
      throw new Error('Invalid song match');
    }
    return { url: item.url, title: item.title, author: item.author, status: item.status, spotify_url: item.spotify_url };
  });
}

export function parseStepSongs(value: unknown, language?: string): StepSongs {
  if (!object(value) || !spotifyUrl(value.playlist_url, 'playlist') ||
      (language !== undefined && value.language !== language) ||
      typeof value.pending !== 'boolean' || typeof value.sync_error !== 'boolean') throw new Error('Invalid song collection');
  return { songs: parseMatches(value.songs, 'track'),
    podcasts: parseMatches(value.podcasts === undefined ? [] : value.podcasts, 'episode'),
    playlist_url: value.playlist_url, pending: value.pending, sync_error: value.sync_error };
}

export function songMatch(medium: Medium, songs: StepSongs | null) {
  const items = medium.type === 'podcast' ? songs?.podcasts : songs?.songs;
  const candidates = items?.filter((item) => item.url === medium.url && item.title === medium.title &&
    (!medium.author || item.author === medium.author));
  return candidates?.length === 1 ? candidates[0] : undefined;
}

export function songSources(medium: Medium, songs: StepSongs | null) {
  const match = songMatch(medium, songs);
  const direct = linkDetails(medium.url)?.embedUrl;
  const kind = medium.type === 'podcast' ? 'episode' : 'track';
  return {
    youtube: youtubeVideoId(medium.url) ? medium.url : null,
    spotify: match?.status === 'unavailable' ? null :
      direct?.includes(`/embed/${kind}/`) ? medium.url : match?.spotify_url ?? null,
  };
}

export function selectedSongProvider(preference: SongProvider, sources: Record<SongProvider, string | null>): SongProvider | null {
  return sources[preference] ? preference : sources.youtube ? 'youtube' : sources.spotify ? 'spotify' : null;
}
