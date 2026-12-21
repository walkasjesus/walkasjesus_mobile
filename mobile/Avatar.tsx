import { useEffect, useRef, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { groupRequest } from './groups';
import { Text } from './ReadableText';

export type AvatarData = { user_id: number; color: string; image: string | null };
export type AccountAppearance = AvatarData & { photo_agreed: boolean };

export function parseAvatar(value: unknown): AvatarData {
  if (!value || typeof value !== 'object' || !('user_id' in value) ||
      typeof value.user_id !== 'number' || !Number.isSafeInteger(value.user_id) || value.user_id < 1 ||
      !('color' in value) || typeof value.color !== 'string' || !/^#[a-f0-9]{6}$/i.test(value.color) ||
      !('image' in value) || !(value.image === null || (typeof value.image === 'string' &&
        value.image.length > 0 && value.image.length <= 100000 && /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value.image)))) {
    throw new Error('Invalid avatar');
  }
  return { user_id: value.user_id, color: value.color, image: value.image };
}

export function parseAppearance(value: unknown): AccountAppearance {
  const avatar = parseAvatar(value);
  if (!value || typeof value !== 'object' || !('photo_agreed' in value) || typeof value.photo_agreed !== 'boolean') {
    throw new Error('Invalid appearance');
  }
  return { ...avatar, photo_agreed: value.photo_agreed };
}

type AvatarRequest = { ids: number[]; resolve: (value: AvatarData[]) => void; reject: (error: unknown) => void };
const pendingAvatars = new Map<string, AvatarRequest[]>();

function requestAvatars(token: string, ids: number[]): Promise<AvatarData[]> {
  return new Promise((resolve, reject) => {
    const request = { ids, resolve, reject };
    const existing = pendingAvatars.get(token);
    if (existing) { existing.push(request); return; }
    pendingAvatars.set(token, [request]);
    setTimeout(() => {
      const requests = pendingAvatars.get(token) ?? [];
      pendingAvatars.delete(token);
      const unique = [...new Set(requests.flatMap((item) => item.ids))];
      const pages: Promise<unknown>[] = [];
      for (let i = 0; i < unique.length; i += 100) {
        pages.push(groupRequest(token, 'accounts/avatars/', 'POST', { ids: unique.slice(i, i + 100) }));
      }
      Promise.all(pages).then((results) => {
        const values = results.flatMap((result) => {
          if (!Array.isArray(result)) throw new Error('Invalid avatar list');
          return result.map(parseAvatar);
        });
        requests.forEach((item) => item.resolve(values.filter((value) => item.ids.includes(value.user_id))));
      }).catch((error) => requests.forEach((item) => item.reject(error)));
    }, 0);
  });
}

export function useAvatars(token: string, ids: number[]) {
  const [stored, setStored] = useState<{ token: string; values: Record<number, AvatarData> } | null>(null);
  const [error, setError] = useState(false);
  const key = [...new Set(ids)].sort((a, b) => a - b).join(',');
  useEffect(() => {
    let active = true;
    setStored(null);
    setError(false);
    if (!key) return () => { active = false; };
    requestAvatars(token, key.split(',').map(Number)).then((entries) => {
      if (active) setStored({ token, values: Object.fromEntries(entries.map((item) => [item.user_id, item])) });
    }).catch((cause) => {
      console.warn('Avatars could not be loaded:', cause);
      if (active) setError(true);
    });
    return () => { active = false; };
  }, [token, key]);
  return { values: stored?.token === token ? stored.values : {}, error };
}

export function usePhotoAgreement(token: string) {
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState(false);
  const [pending, setPending] = useState<(() => void) | null>(null);
  const checking = useRef(false);
  async function request(next: () => void) {
    if (checking.current || confirm) return;
    checking.current = true;
    setError(false);
    try {
      const current = parseAppearance(await groupRequest(token, 'accounts/appearance/'));
      if (current.photo_agreed) next();
      else { setPending(() => next); setConfirm(true); }
    } catch (cause) {
      console.warn('Photo agreement could not be loaded:', cause);
      setError(true);
    } finally { checking.current = false; }
  }
  async function accept() {
    if (checking.current || !pending) return;
    checking.current = true;
    setConfirm(false);
    try {
      parseAppearance(await groupRequest(token, 'accounts/appearance/', 'PATCH', { photo_agreed: true }));
      pending?.();
      setPending(null);
    } catch (cause) {
      console.warn('Photo agreement could not be saved:', cause);
      setPending(null);
      setError(true);
    } finally { checking.current = false; }
  }
  return { confirm, error, request, accept, cancel: () => { setConfirm(false); setPending(null); } };
}

export default function Avatar({ name, data, size = 28 }: { name: string | null; data?: AvatarData | null; size?: number }) {
  const color = data?.color ?? '#705938';
  const linear = (part: string) => {
    const channel = parseInt(part, 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * linear(color.slice(1, 3)) + 0.7152 * linear(color.slice(3, 5)) + 0.0722 * linear(color.slice(5, 7));
  const textColor = luminance > 0.179 ? '#000000' : '#ffffff';
  return <View style={[styles.circle, { width: size, height: size, borderRadius: size / 2, backgroundColor: color }]}>
    {data?.image ? <Image source={{ uri: `data:image/jpeg;base64,${data.image}` }} style={styles.image} accessible={false} /> :
      <Text accessible={false} style={{ color: textColor, fontWeight: '700', fontSize: Math.max(10, size * 0.48) }}>
        {name?.trim().charAt(0).toLocaleUpperCase() || '?'}
      </Text>}
  </View>;
}

const styles = StyleSheet.create({
  circle: { overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  image: { width: '100%', height: '100%' },
});
