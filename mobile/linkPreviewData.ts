export type LinkDetails = {
  hostname: string;
  spotify: boolean;
  embedUrl: string | null;
};

export type SpotifyEmbedProps = {
  url: string;
  title: string;
  openLink: (url: string) => void;
  onError: () => void;
};

export function linkDetails(value: string): LinkDetails | null {
  let url: URL;
  try { url = new URL(value); } catch { return null; }
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return null;
  const spotify = !url.port && ['open.spotify.com', 'spotify.link'].includes(url.hostname);
  const parts = url.pathname.split('/').filter(Boolean);
  if (/^intl-[a-z]{2}(?:-[a-z]{2})?$/i.test(parts[0] ?? '')) parts.shift();
  if (parts[0] === 'embed') parts.shift();
  const embedUrl = url.protocol === 'https:' && url.hostname === 'open.spotify.com' && !url.port &&
    parts.length === 2 && ['track', 'album', 'artist', 'playlist', 'episode', 'show'].includes(parts[0]) &&
    /^[a-zA-Z0-9]{22}$/.test(parts[1])
    ? `https://open.spotify.com/embed/${parts[0]}/${parts[1]}` : null;
  return { hostname: url.host, spotify, embedUrl };
}
