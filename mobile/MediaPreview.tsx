import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, View } from 'react-native';
import { Language } from './catalog';
import { Text } from './ReadableText';
import { parseYoutubePreview, youtubePreviewUrl, youtubeVideoId } from './youtubePreview';
import { theme } from './theme';
import { groupRequest } from './groups';
import LinkPreview from './LinkPreview';
import ExternalShortPreview from './ExternalShortPreview';
import { instagramReelUrl, tiktokPlayerUrl } from './shortVideo';

const copy = {
  en: {
    loading: 'Loading YouTube preview…',
    unavailable: 'Preview unavailable. Open on YouTube.',
    open: 'Open on YouTube',
    privateMedia: 'Add an image for a preview.',
  },
  nl: {
    loading: 'YouTube-voorbeeld laden…',
    unavailable: 'Voorbeeld niet beschikbaar. Open op YouTube.',
    open: 'Open op YouTube',
    privateMedia: 'Voeg een afbeelding toe voor een voorbeeld.',
  },
};

type Props = { title: string; url: string; language: Language; openLink: (url: string) => void;
  privateMedia?: boolean; privateImage?: string | null; groupPreview?: { token: string; path: string };
  reserveActionSpace?: boolean; showSpotifyPermission?: boolean; shortVideo?: boolean };

export default function MediaPreview({ title, url, language, openLink, privateMedia = false, privateImage, groupPreview, reserveActionSpace = false, showSpotifyPermission = true, shortVideo = false }: Props) {
  const id = youtubeVideoId(url);
  const [preview, setPreview] = useState<{ title: string; thumbnail: string } | null>(null);
  const [failed, setFailed] = useState(false);
  const tiktok = tiktokPlayerUrl(url);
  const reel = instagramReelUrl(url);
  const displayTitle = privateMedia ? title : preview?.title || title;
  const externalPreview = !shortVideo && (!privateMedia || !!groupPreview);
  const groupToken = groupPreview?.token;
  const groupPath = groupPreview?.path;

  useEffect(() => {
    setPreview(null);
    setFailed(false);
    if (!id || !externalPreview) return;
    const controller = new AbortController();
    let active = true;
    const timeout = setTimeout(() => controller.abort(), 10000);
    const base = process.env.EXPO_PUBLIC_API_URL;
    if (!base && !groupPath) {
      setFailed(true);
      clearTimeout(timeout);
      return () => { active = false; controller.abort(); };
    }
    const request = groupPath && groupToken
      ? groupRequest(groupToken, groupPath, 'GET', undefined, { signal: controller.signal }).then((value) => parseYoutubePreview(value, id))
      : fetch(youtubePreviewUrl(base!, id), { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(`YouTube preview HTTP ${response.status}`);
        return parseYoutubePreview(await response.json(), id);
      });
    request.then((result) => { if (active) setPreview(result); })
      .catch((cause) => {
        if (active) {
          console.warn('YouTube preview unavailable:', cause);
          setFailed(true);
        }
      })
      .finally(() => clearTimeout(timeout));
    return () => { active = false; clearTimeout(timeout); controller.abort(); };
  }, [id, externalPreview, groupPath, groupToken]);

  if (tiktok || reel || (id && shortVideo)) {
    return <ExternalShortPreview key={url} url={url} title={title} language={language} openLink={openLink}
      player={tiktok || (id ? `https://www.youtube-nocookie.com/embed/${id}` : undefined)}
      reel={reel || undefined} groupPreview={privateMedia ? groupPreview : undefined} privateMedia={privateMedia} />;
  }
  if (!id) {
    return <LinkPreview key={url} title={title} url={url} language={language} openLink={openLink}
      privateImage={privateImage} reserveActionSpace={reserveActionSpace} showSpotifyPermission={showSpotifyPermission} />;
  }

  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`${copy[language].open}: ${displayTitle}`}
      onPress={() => openLink(url)}
      style={styles.card}
    >
      <View style={[styles.caption, reserveActionSpace && styles.actionSpace]}>
        <Image source={require('./assets/youtube-small-red-20.png')} style={styles.providerIcon} resizeMode="contain" />
        <Text style={styles.title}>{displayTitle}</Text>
      </View>
      {privateMedia && privateImage ? (
        <Image source={{ uri: privateImage }} style={styles.thumbnail} resizeMode="cover" />
      ) : externalPreview && preview && !failed ? (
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
          {externalPreview && !failed ? <ActivityIndicator color={theme.surface} accessibilityLabel={copy[language].loading} /> : null}
          <Text style={styles.placeholderText}>{!externalPreview ? copy[language].privateMedia : failed ? copy[language].unavailable : copy[language].loading}</Text>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderColor: theme.line, borderRadius: 8, overflow: 'hidden', backgroundColor: theme.surface },
  thumbnail: { width: '100%', aspectRatio: 16 / 9, backgroundColor: theme.charcoal },
  placeholder: { minHeight: 100, padding: 14, gap: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.charcoal },
  placeholderText: { color: theme.surface, textAlign: 'center' },
  caption: { padding: 12, gap: 10, flexDirection: 'row', alignItems: 'center' },
  title: { color: theme.heading, fontSize: 16, fontWeight: '600', lineHeight: 22, flex: 1 },
  providerIcon: { width: 29, height: 21 },
  actionSpace: { paddingRight: 50 },
});
