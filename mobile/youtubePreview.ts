const VIDEO_ID = /^[a-zA-Z0-9_-]{11}$/;
const YOUTUBE_HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtube-nocookie.com', 'www.youtube-nocookie.com']);

export function isYoutubeEmbedUrl(value: string): boolean {
  return /^https:\/\/www\.youtube-nocookie\.com\/embed\/[A-Za-z0-9_-]{11}$/.test(value);
}

export function youtubeAppReferrer(applicationId: string | null): string | null {
  if (!applicationId || applicationId.length > 253 || !/^[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)+$/.test(applicationId)) return null;
  return `https://${applicationId}`;
}

export function youtubeVideoId(value: string): string | null {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
  const host = url.hostname.toLowerCase();
  const parts = url.pathname.split('/').filter(Boolean);
  let id: string | null = null;
  if (host === 'youtu.be' && parts.length === 1) id = parts[0];
  if (YOUTUBE_HOSTS.has(host)) {
    if (url.pathname === '/watch') id = url.searchParams.get('v');
    else if (parts.length === 2 && ['embed', 'shorts', 'live'].includes(parts[0])) id = parts[1];
  }
  return id && VIDEO_ID.test(id) ? id : null;
}

export function youtubePreviewUrl(base: string, id: string): string {
  if (!VIDEO_ID.test(id)) throw new Error('Invalid video ID');
  if (!base) throw new Error('Missing backend URL');
  return `${base.replace(/\/$/, '')}/api/v1/media/youtube/${id}/`;
}

export function parseYoutubePreview(value: unknown, id: string): { title: string; thumbnail: string } {
  if (!VIDEO_ID.test(id) || value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Invalid YouTube preview');
  }
  const data = value as Record<string, unknown>;
  if (typeof data.title !== 'string' || !data.title.trim() || typeof data.thumbnail !== 'string') {
    throw new Error('Invalid YouTube preview');
  }
  const thumbnail = new URL(data.thumbnail);
  if (thumbnail.protocol !== 'https:' || thumbnail.hostname !== 'i.ytimg.com' ||
      thumbnail.username || thumbnail.password || thumbnail.port ||
      !thumbnail.pathname.startsWith(`/vi/${id}/`)) {
    throw new Error('Invalid YouTube thumbnail');
  }
  return { title: data.title.trim(), thumbnail: thumbnail.href };
}
