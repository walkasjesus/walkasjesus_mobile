export function tiktokPlayerUrl(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.port ||
        !['tiktok.com', 'www.tiktok.com', 'm.tiktok.com'].includes(url.hostname)) return null;
    const match = /^\/@[A-Za-z0-9._]{1,24}\/video\/([0-9]{16,22})\/?$/.exec(url.pathname);
    return match ? `https://www.tiktok.com/player/v1/${match[1]}` : null;
  } catch {
    return null;
  }
}

export function instagramReelUrl(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.port ||
        !['instagram.com', 'www.instagram.com'].includes(url.hostname)) return null;
    const match = /^\/reels?\/([A-Za-z0-9_-]{1,64})\/?$/.exec(url.pathname);
    return match ? `https://www.instagram.com/reel/${match[1]}/` : null;
  } catch {
    return null;
  }
}
