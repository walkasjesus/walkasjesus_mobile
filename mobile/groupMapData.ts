import type { Language } from './catalog';
import { groupFilterQuery } from './groups.ts';
import type { GroupFilters } from './groups';

export type Place = { token: string; label: string; latitude: number; longitude: number };
export type MapMessage = { type: 'ready' | 'error' } | { type: 'group'; id: number };
export type MapFrameProps = { url: string; language: Language; onMessage: (value: MapMessage) => void; onError: () => void };

export function groupMapUrl(base: string, filters: GroupFilters, language: Language): string {
  const url = new URL(`${base.replace(/\/$/, '')}/groups/map/${groupFilterQuery(filters)}`);
  url.searchParams.set('locale', language);
  return url.href;
}

export function parseMapMessage(value: string): MapMessage {
  const data: unknown = JSON.parse(value);
  if (data && typeof data === 'object' && 'type' in data) {
    if (data.type === 'ready' || data.type === 'error') return { type: data.type };
    if (data.type === 'group' && 'id' in data && typeof data.id === 'number' && Number.isSafeInteger(data.id) && data.id > 0) {
      return { type: 'group', id: data.id };
    }
  }
  throw new Error('Invalid map response');
}

export function parsePlaces(value: unknown): Place[] {
  if (!value || typeof value !== 'object' || !('places' in value) || !Array.isArray(value.places)) throw new Error('Invalid places');
  const places = value.places.map((place: unknown) => {
    if (!place || typeof place !== 'object' || !('token' in place) || typeof place.token !== 'string' || !place.token ||
        !('label' in place) || typeof place.label !== 'string' || !place.label.trim() ||
        !('latitude' in place) || typeof place.latitude !== 'number' || !Number.isFinite(place.latitude) || Math.abs(place.latitude) > 90 ||
        !('longitude' in place) || typeof place.longitude !== 'number' || !Number.isFinite(place.longitude) || Math.abs(place.longitude) > 180) {
      throw new Error('Invalid place');
    }
    return { token: place.token, label: place.label, latitude: place.latitude, longitude: place.longitude };
  });
  return [...new Map(places.map((place) => [place.label.trim().toLocaleLowerCase(), place])).values()];
}
