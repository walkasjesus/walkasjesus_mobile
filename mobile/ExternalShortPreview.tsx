import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import type { Language } from './catalog';
import { groupRequest } from './groups';
import { Text } from './ReadableText';
import ShortVideoEmbed from './ShortVideoEmbed';
import { theme } from './theme';
import { useOffline } from './useOffline';
import { useVideoConsent } from './VideoConsent';

const copy = {
  en: { loading: 'Loading video player…', error: 'The video player could not be loaded.', open: 'Open video', retry: 'Try again' },
  nl: { loading: 'Videoplayer laden…', error: 'De videoplayer kon niet worden geladen.', open: 'Video openen', retry: 'Opnieuw proberen' },
};

export default function ExternalShortPreview({ url, player, reel, title, language, openLink, groupPreview, privateMedia = false }: {
  url: string; player?: string; reel?: string; title: string; language: Language;
  openLink: (url: string) => void; groupPreview?: { token: string; path: string }; privateMedia?: boolean;
}) {
  const consent = useVideoConsent();
  const offline = useOffline();
  const allowed = (player?.startsWith('https://www.youtube-nocookie.com/embed/') || consent.allowed) && !offline.offline;
  const [result, setResult] = useState<{ reel: string; html: string } | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const token = groupPreview?.token;
  const path = groupPreview?.path;
  const t = copy[language];
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    setFailed(false); setResult(null);
    if (!allowed || !reel) return () => { active = false; };
    const timeout = setTimeout(() => controller.abort(), 10000);
    const shortcode = new URL(reel).pathname.split('/')[2];
    const base = process.env.EXPO_PUBLIC_API_URL;
    const request = token && path
      ? groupRequest(token, path.replace(/youtube\/$/, 'instagram/'), 'GET', undefined, { signal: controller.signal })
      : !privateMedia && base ? fetch(`${base.replace(/\/$/, '')}/api/v1/media/instagram/${shortcode}/`,
        { signal: controller.signal, cache: 'no-store' }).then(async (response) => {
        if (!response.ok) throw new Error(`Instagram embed HTTP ${response.status}`);
        return response.json();
      }) : Promise.reject(new Error('App backend is not configured.'));
    request.then((data: unknown) => {
      if (!data || typeof data !== 'object' || !('html' in data) ||
          typeof data.html !== 'string' || data.html.length > 131072) throw new Error('Invalid Instagram embed');
      if (active) setResult({ reel, html: data.html });
    }).catch((cause) => {
      if (active) { console.warn('Instagram player could not be loaded:', cause); setFailed(true); }
    }).finally(() => clearTimeout(timeout));
    return () => { active = false; clearTimeout(timeout); controller.abort(); };
  }, [allowed, reel, token, path, attempt, privateMedia]);
  const html = result && result.reel === reel ? result.html : undefined;
  return <View style={styles.card}>
    {allowed && !failed && (player || html) ? <ShortVideoEmbed key={`${url}:${attempt}`}
      url={player} html={html} title={title} identifyYoutube={privateMedia && !!groupPreview} onError={() => {
        console.warn('Short video player could not be loaded.');
        setFailed(true);
      }} /> : failed || offline.offline ? <View style={styles.message}>
      <Text accessibilityRole="alert">{t.error}</Text>
      <Pressable accessibilityRole="link" onPress={() => openLink(url)} style={styles.button}><Text>{t.open}</Text></Pressable>
      {!offline.offline ? <Pressable accessibilityRole="button" style={styles.button}
        onPress={() => { setFailed(false); setAttempt((value) => value + 1); }}><Text>{t.retry}</Text></Pressable> : null}
    </View> : <View style={styles.message}>
      {allowed ? <ActivityIndicator accessibilityLabel={t.loading} color={theme.goldDark} /> : <Text>{title}</Text>}
    </View>}
  </View>;
}
const styles = StyleSheet.create({
  card: { minHeight: 583, borderRadius: 8, overflow: 'hidden', backgroundColor: theme.surface },
  message: { minHeight: 220, padding: 12, gap: 8, justifyContent: 'center' },
  button: { minHeight: 44, justifyContent: 'center' },
});
