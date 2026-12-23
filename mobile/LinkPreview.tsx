import { useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import type { Language } from './catalog';
import { linkDetails } from './linkPreviewData';
import { Text } from './ReadableText';
import SpotifyEmbed from './SpotifyEmbed';
import { theme } from './theme';
import { useOffline } from './useOffline';
import { GuestSpotifyPermission, SongSettingsFeedback, useSongSettings } from './SongSettings';

const copy = {
  en: {
    website: 'Website', openWebsite: 'Open website', openSpotify: 'Open in Spotify',
    preview: 'Spotify preview', retry: 'Try again',
    settings: 'Load your music account settings to show Spotify players.',
    offline: 'Spotify players are unavailable offline.',
    unavailable: 'The Spotify preview could not be loaded. You can still open the link.',
    playerHelp: 'No preview available? Use the Spotify link above.',
    shortLink: 'Open this link in Spotify to view it.',
  },
  nl: {
    website: 'Website', openWebsite: 'Website openen', openSpotify: 'Openen in Spotify',
    preview: 'Spotify-voorbeeld', retry: 'Opnieuw proberen',
    settings: 'Laad de muziekinstellingen van je account om Spotify-players te tonen.',
    offline: 'Spotify-players zijn offline niet beschikbaar.',
    unavailable: 'Het Spotify-voorbeeld kon niet worden geladen. Je kunt de link nog steeds openen.',
    playerHelp: 'Geen voorbeeld beschikbaar? Gebruik de Spotify-link hierboven.',
    shortLink: 'Open deze link in Spotify om hem te bekijken.',
  },
} as const;

export default function LinkPreview({ title, url, language, openLink, privateImage, reserveActionSpace = false, showSpotifyPermission = true }: {
  title: string; url: string; language: Language; openLink: (url: string) => void;
  privateImage?: string | null; reserveActionSpace?: boolean; showSpotifyPermission?: boolean;
}) {
  const t = copy[language];
  const details = linkDetails(url);
  const offline = useOffline();
  const settings = useSongSettings();
  const [failed, setFailed] = useState(false);
  const open = details?.spotify ? t.openSpotify : t.openWebsite;
  return <View style={styles.card}>
    <Pressable accessibilityRole="link" accessibilityLabel={`${open}: ${title}`}
      onPress={() => openLink(url)} style={styles.link}>
      <View style={[styles.caption, reserveActionSpace && styles.actionSpace]}>
        <View style={styles.provider}>
          {details?.spotify
            ? <Image source={require('./assets/spotify-logo-black.png')} style={styles.spotify} resizeMode="contain"
              accessibilityLabel="Spotify" />
            : <View style={styles.website}><Text accessible={false} style={styles.websiteIcon}>🌐</Text>
              <Text style={styles.providerName}>{t.website}</Text></View>}
        </View>
        <Text style={styles.title}>{title}</Text>
        {details ? <Text style={styles.domain}>{details.hostname}</Text> : null}
        <Text style={styles.open}>{open} ↗</Text>
      </View>
      {privateImage ? <Image source={{ uri: privateImage }} style={styles.thumbnail} resizeMode="cover" /> : null}
    </Pressable>
    {details?.embedUrl ? <View style={styles.preview}>
      {showSpotifyPermission && !offline.offline ? <>
        <GuestSpotifyPermission language={language} />
        {!settings.authenticated ? <SongSettingsFeedback language={language} /> : null}
      </> : null}
      {settings.allowed && !offline.offline && !failed ? <SpotifyEmbed url={details.embedUrl} title={`${t.preview}: ${title}`}
        openLink={openLink} onError={() => {
          console.warn('Spotify preview could not be loaded.');
          setFailed(true);
        }} /> : null}
      {failed ? <Text accessibilityRole="alert" style={styles.error}>{t.unavailable}</Text> : null}
      {offline.offline ? <Text style={styles.help}>{t.offline}</Text>
        : !settings.allowed ? settings.authenticated ? <Text style={styles.help}>{t.settings}</Text> : null
        : <Text style={styles.help}>{t.playerHelp}</Text>}
      {failed && !offline.offline ? <Pressable accessibilityRole="button" style={styles.button} onPress={() => setFailed(false)}>
        <Text style={styles.open}>{t.retry}</Text>
      </Pressable> : null}
    </View> : details?.spotify ? <Text style={styles.shortLink}>{t.shortLink}</Text> : null}
  </View>;
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderColor: theme.line, borderRadius: 8, overflow: 'hidden', backgroundColor: theme.surface },
  link: { minHeight: 44 }, caption: { padding: 12, gap: 6 },
  provider: { minHeight: 44, justifyContent: 'center' },
  spotify: { width: 84, height: 26 },
  website: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  websiteIcon: { fontSize: 24 }, providerName: { color: theme.muted, fontSize: 13, fontWeight: '600' },
  title: { color: theme.heading, fontSize: 16, fontWeight: '600', lineHeight: 22 },
  domain: { color: theme.muted, fontSize: 13 }, open: { color: theme.goldDark, fontWeight: '600' },
  actionSpace: { paddingRight: 50 },
  thumbnail: { width: '100%', aspectRatio: 16 / 9, backgroundColor: theme.charcoal },
  preview: { borderTopWidth: 1, borderColor: theme.line, gap: 8 },
  help: { color: theme.muted, fontSize: 12, lineHeight: 18, paddingHorizontal: 12, paddingBottom: 8 },
  button: { minHeight: 44, justifyContent: 'center', alignItems: 'flex-start', paddingHorizontal: 12 },
  error: { color: theme.error }, shortLink: { color: theme.muted, padding: 12 },
});
