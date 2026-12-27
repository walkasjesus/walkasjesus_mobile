import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { Language } from './catalog';
import { groupRequest } from './groups';
import { parseGroupMediaImage } from './mediaInteractions';
import MediaPreview from './MediaPreview';
import { Text } from './ReadableText';
import { theme } from './theme';
import { instagramReelUrl } from './shortVideo';

type Props = {
  token: string;
  path: string;
  title: string;
  url: string;
  imageUpdatedAt: string | null;
  language: Language;
  openLink: (url: string) => void;
  reserveActionSpace?: boolean;
  shortVideo?: boolean;
};

const copy = {
  en: {
    error: 'The preview image could not be loaded.',
    retry: 'Try again',
  },
  nl: {
    error: 'De voorbeeldafbeelding kon niet worden geladen.',
    retry: 'Opnieuw proberen',
  },
} as const;

export default function GroupMediaPreview({ token, path, title, url, imageUpdatedAt, language, openLink, reserveActionSpace = false, shortVideo = false }: Props) {
  const t = copy[language];
  const [image, setImage] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setImage(null);
    setError(false);
    if (imageUpdatedAt) {
      groupRequest(token, `${path}image/`).then((value) => {
        const source = parseGroupMediaImage(value);
        if (active) setImage(source);
      }).catch((failure) => {
        console.warn('Group image could not be loaded:', failure);
        if (active) setError(true);
      });
    }
    return () => { active = false; };
  }, [token, path, imageUpdatedAt, attempt]);

  return (
    <View style={styles.container}>
      <MediaPreview title={title} url={url} language={language} openLink={openLink} privateMedia privateImage={image}
        reserveActionSpace={reserveActionSpace} shortVideo={shortVideo && !imageUpdatedAt}
        groupPreview={!imageUpdatedAt || instagramReelUrl(url) ? { token, path: `${path}youtube/` } : undefined} />
      {error ? <View>
        <Text accessibilityRole="alert" style={styles.error}>{t.error}</Text>
        <Pressable accessibilityRole="button" onPress={() => setAttempt((value) => value + 1)}>
          <Text style={styles.action}>{t.retry}</Text>
        </Pressable>
      </View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 6 },
  action: { color: theme.goldDark, letterSpacing: 0.5 },
  error: { color: theme.error, lineHeight: 20 },
});
