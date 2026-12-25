import type { Medium } from './catalog';

export const mediaTypes = [
  { id: 'wajvideo', en: 'Walk as Jesus videos', nl: 'Wandel als Jezus-video’s' },
  { id: 'shortmovie', en: 'Short videos', nl: 'Korte video’s' },
  { id: 'shorts', en: 'Shorts & Reels', nl: 'Shorts & Reels' },
  { id: 'movie', en: 'Movies', nl: 'Films' },
  { id: 'testimony', en: 'Testimonies', nl: 'Getuigenissen' },
  { id: 'blog', en: 'Blogs', nl: 'Blogs' },
  { id: 'sermon', en: 'Sermons', nl: 'Preken' },
  { id: 'podcast', en: 'Podcasts', nl: 'Podcasts' },
  { id: 'book', en: 'Books', nl: 'Boeken' },
  { id: 'other', en: 'Other media', nl: 'Overige media' },
  { id: 'song', en: 'Songs', nl: 'Liederen' },
] as const;

export type MediaType = typeof mediaTypes[number]['id'];
export type MediaGroup = { type: typeof mediaTypes[number]; items: Medium[] };

export function pendingGroupMediaCount(items: ReadonlyArray<{ status: 'viewed' | 'skipped' | null }>): number {
  return items.filter((item) => item.status === null).length;
}

export function latestPendingGroupMedium<T extends { status: 'viewed' | 'skipped' | null }>(items: readonly T[]): T | null {
  for (let index = items.length - 1; index >= 0; index -= 1) {
    if (items[index].status === null) return items[index];
  }
  return null;
}

export function groupMedia(media: Medium[]): MediaGroup[] {
  const groups = new Map<MediaType, Medium[]>();
  for (const item of media) {
    const type = mediaTypes.find((candidate) => candidate.id === item.type.trim().toLowerCase());
    const id = type?.id ?? 'other';
    const items = groups.get(id) ?? [];
    items.push(item);
    groups.set(id, items);
  }
  return mediaTypes.flatMap((type) => {
    const items = groups.get(type.id);
    return items ? [{ type, items }] : [];
  });
}
