import { useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import type { Language, Medium } from './catalog';
import { groupRequest } from './groups';
import { linkDetails } from './linkPreviewData';
import MediaPreview from './MediaPreview';
import { Text } from './ReadableText';
import { GuestSpotifyPermission, SongSettingsFeedback, useSongSettings } from './SongSettings';
import { parseStepSongs, selectedSongProvider, songMatch, songSources } from './songs';
import type { StepSongs } from './songs';
import { theme } from './theme';
import { useOffline } from './useOffline';

const copy = {
  en: { services: 'Media service', playlist: 'Listen via the Spotify playlist', loading: 'Loading playback services…',
    error: 'Spotify media or the playlist could not be loaded.', retry: 'Try again', unavailable: 'This item is unavailable on Spotify in the configured region.',
    pending: 'Spotify matching or playlist synchronization is not finished yet. Available original links remain usable.',
    artist: 'Some songs or podcasts have no creator in this catalog and cannot be matched reliably.' },
  nl: { services: 'Mediadienst', playlist: 'Luister via de Spotify-playlist', loading: 'Afspeeldiensten laden…',
    error: 'Spotify-media of de playlist konden niet worden geladen.', retry: 'Opnieuw proberen', unavailable: 'Dit item is op Spotify niet beschikbaar in de ingestelde regio.',
    pending: 'Het koppelen van Spotify-nummers of bijwerken van de playlist is nog niet klaar. Beschikbare oorspronkelijke links blijven bruikbaar.',
    artist: 'Bij sommige liederen of podcasts ontbreekt de maker in deze catalogus; die kunnen niet betrouwbaar worden gekoppeld.' },
};

export function useStepSongs(stepId: number, enabled: boolean, language: Language) {
  const offline = useOffline();
  const [stored, setStored] = useState<{ stepId: number; language: Language; value: StepSongs } | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setStored(null); setError(false);
    if (enabled && !offline.offline) groupRequest(null, `steps/${stepId}/songs/?language=${encodeURIComponent(language)}`)
      .then((value) => parseStepSongs(value, language)).then((value) => {
      if (active) setStored({ stepId, language, value });
    }).catch((cause) => {
      if (active) { console.warn('Spotify song collection could not be loaded:', cause); setError(true); }
    });
    return () => { active = false; };
  }, [stepId, language, enabled, attempt, offline.offline]);
  const value = !offline.offline && stored?.stepId === stepId && stored.language === language ? stored.value : null;
  return { value, loading: enabled && !offline.offline && !value && !error,
    error, retry: () => setAttempt((value) => value + 1) };
}

export function StepSongsHeader({ language, media, collection, openLink }: {
  language: Language; media: Medium[]; collection: ReturnType<typeof useStepSongs>; openLink: (url: string) => void;
}) {
  const t = copy[language];
  const data = collection.value;
  const settings = useSongSettings();
  const sources = media.map((medium) => songSources(medium, data));
  const both = sources.some((source) => source.youtube) && sources.some((source) => source.spotify);
  return <View style={styles.header}>
    {both ? <View accessibilityRole="tablist" accessibilityLabel={t.services} style={styles.tabs}>
      {(['youtube', 'spotify'] as const).map((provider) => <Pressable key={provider} accessibilityRole="tab"
        aria-selected={provider === settings.values?.song_provider}
        accessibilityState={{ selected: provider === settings.values?.song_provider, disabled: settings.saving || !settings.values }}
        disabled={settings.saving || !settings.values} onPress={() => void settings.select(provider)}
        style={[styles.tab, provider === settings.values?.song_provider && styles.selected]}>
        <Text style={[styles.label, provider === settings.values?.song_provider && styles.selectedLabel]}>{provider === 'spotify' ? 'Spotify' : 'YouTube'}</Text>
      </Pressable>)}
    </View> : null}
    {data?.playlist_url ? <Pressable accessibilityRole="link" onPress={() => openLink(data.playlist_url!)}
      style={styles.playlist}>
      <Image source={require('./assets/spotify-logo-black.png')} style={styles.spotify} resizeMode="contain" accessibilityLabel="Spotify" />
      <Text style={styles.link}>{t.playlist}</Text>
    </Pressable> : null}
    <SongSettingsFeedback language={language} />
    <GuestSpotifyPermission language={language} action="allow" active={sources.some((source) =>
      selectedSongProvider(settings.values?.song_provider ?? 'youtube', source) === 'spotify')} />
    {collection.error || data?.sync_error ? <View><Text accessibilityRole="alert" style={styles.error}>{t.error}</Text>
      <Pressable accessibilityRole="button" onPress={collection.retry} style={styles.retry}><Text style={styles.link}>{t.retry}</Text></Pressable>
    </View> : null}
    {data?.pending ? <Text style={styles.help}>{t.pending}</Text> : null}
    {data && [...data.songs, ...data.podcasts].some((item) => item.status === 'missing_artist') ? <Text style={styles.help}>{t.artist}</Text> : null}
  </View>;
}

export default function SongPreview({ medium, songs, loading, language, openLink }: {
  medium: Medium; songs: StepSongs | null; loading: boolean; language: Language; openLink: (url: string) => void;
}) {
  const settings = useSongSettings();
  const sources = songSources(medium, songs);
  const selected = selectedSongProvider(settings.values?.song_provider ?? 'youtube', sources);
  const url = selected ? sources[selected]! : medium.url;
  if (loading || (!settings.values && !settings.error)) {
    return <Text style={styles.help}>{copy[language].loading}</Text>;
  }
  if (!selected && linkDetails(medium.url)?.spotify && songMatch(medium, songs)?.status === 'unavailable') {
    return <View style={styles.header}><Text style={styles.label}>{medium.title}</Text>
      <Text style={styles.help}>{copy[language].unavailable}</Text></View>;
  }
  return <View style={styles.container}>
    <MediaPreview key={url} title={medium.author ? `${medium.title} - ${medium.author}` : medium.title}
      url={url} language={language} openLink={openLink} showSpotifyPermission={false} />
  </View>;
}

const styles = StyleSheet.create({
  container: { gap: 8 }, header: { gap: 8 }, tabs: { flexDirection: 'row', gap: 6, paddingHorizontal: 6 },
  tab: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 6,
    borderWidth: 1, borderColor: theme.line, padding: 6 },
  selected: { backgroundColor: theme.charcoal }, label: { color: theme.heading, fontWeight: '600' },
  selectedLabel: { color: theme.surface }, spotify: { width: 70, height: 22 },
  playlist: { minHeight: 48, padding: 8, flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  link: { color: theme.goldDark, fontWeight: '600', flexShrink: 1 }, help: { color: theme.muted, paddingHorizontal: 8 },
  error: { color: theme.error }, retry: { minHeight: 44, justifyContent: 'center' },
});
