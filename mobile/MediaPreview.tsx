import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, View } from 'react-native';
import { Language } from './catalog';
import { Text } from './ReadableText';
import { parseYoutubePreview, youtubePreviewUrl, youtubeVideoId } from './youtubePreview';
import { theme } from './theme';

const copy = {
  en: {
    loading: 'Loading YouTube preview…',
    unavailable: 'Preview unavailable. Open on YouTube.',
    open: 'Open on YouTube',
  },
  nl: {
    loading: 'YouTube-voorbeeld laden…',
    unavailable: 'Voorbeeld niet beschikbaar. Open op YouTube.',
    open: 'Open op YouTube',
  },
};

type Props = { title: string; url: string; language: Language; openLink: (url: string) => void };

export default function MediaPreview({ title, url, language, openLink }: Props) {
  const id = youtubeVideoId(url);
  const [preview, setPreview] = useState<{ title: string; thumbnail: string } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    let active = true;
    const timeout = setTimeout(() => controller.abort(), 10000);
    setPreview(null);
    setFailed(false);
    const base = process.env.EXPO_PUBLIC_API_URL;
    if (!base) {
      setFailed(true);
      clearTimeout(timeout);
      return () => { active = false; controller.abort(); };
    }
    fetch(youtubePreviewUrl(base, id), { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(`YouTube preview HTTP ${response.status}`);
        return parseYoutubePreview(await response.json(), id);
      })
      .then((result) => { if (active) setPreview(result); })
      .catch((cause) => {
        if (active) {
          console.warn('YouTube preview unavailable:', cause);
          setFailed(true);
        }
      })
      .finally(() => clearTimeout(timeout));
    return () => { active = false; clearTimeout(timeout); controller.abort(); };
  }, [id]);

  if (!id) {
    return (
      <Pressable onPress={() => openLink(url)} accessibilityRole="link" style={styles.link}>
        <Text style={styles.linkText}>{title} ↗</Text>
      </Pressable>
    );
  }

  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`${copy[language].open}: ${preview?.title || title}`}
      onPress={() => openLink(url)}
      style={styles.card}
    >
      <View style={styles.caption}>
        <Image source={require('./assets/youtube-small-red-20.png')} style={styles.providerIcon} resizeMode="contain" />
        <Text style={styles.title}>{preview?.title || title}</Text>
      </View>
      {preview && !failed ? (
        <Image
          source={{ uri: preview.thumbnail }}
          style={styles.thumbnail}
          resizeMode="cover"
          onError={(event) => {
            console.warn('YouTube thumbnail unavailable:', event.nativeEvent.error);
            setFailed(true);
          }}
        />
      ) : (
        <View style={styles.placeholder}>
          {!failed ? <ActivityIndicator color={theme.surface} accessibilityLabel={copy[language].loading} /> : null}
          <Text style={styles.placeholderText}>{failed ? copy[language].unavailable : copy[language].loading}</Text>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  link: { minHeight: 36, justifyContent: 'center' },
  linkText: { color: theme.goldDark, fontSize: 15, fontWeight: '600', textDecorationLine: 'underline' },
  card: { borderWidth: 1, borderColor: theme.line, borderRadius: 8, overflow: 'hidden', backgroundColor: theme.surface },
  thumbnail: { width: '100%', aspectRatio: 16 / 9, backgroundColor: theme.charcoal },
  placeholder: { minHeight: 100, padding: 14, gap: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.charcoal },
  placeholderText: { color: theme.surface, textAlign: 'center' },
  caption: { padding: 12, gap: 10, flexDirection: 'row', alignItems: 'center' },
  title: { color: theme.heading, fontSize: 16, fontWeight: '600', lineHeight: 22, flex: 1 },
  providerIcon: { width: 29, height: 21 },
});
