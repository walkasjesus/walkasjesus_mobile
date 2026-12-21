import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import type { Language } from './catalog';
import { groupRequest } from './groups';
import { parseGroupMediaImage } from './mediaInteractions';
import FeedbackDialog from './FeedbackDialog';
import MediaPreview from './MediaPreview';
import { Text } from './ReadableText';
import { theme } from './theme';

type Props = {
  token: string;
  path: string;
  title: string;
  url: string;
  imageUpdatedAt: string | null;
  language: Language;
  openLink: (url: string) => void;
  onChanged: () => void;
};

const copy = {
  en: {
    add: 'Add preview image', replace: 'Replace preview image', remove: 'Remove preview image',
    confirm: 'Share this image with active group members? It replaces any current image, including one outside your visible history. Confirm that you have permission to share it. Location and other image metadata are removed.',
    confirmRemove: 'Remove the preview image for everyone in the group?',
    error: 'The image could not be loaded or saved. Choose a JPEG, PNG or WebP up to 1.5 MB and try again.',
    retry: 'Try again', loading: 'Loading preview image…',
  },
  nl: {
    add: 'Voorbeeldafbeelding toevoegen', replace: 'Voorbeeldafbeelding vervangen', remove: 'Voorbeeldafbeelding verwijderen',
    confirm: 'Deze afbeelding delen met actieve groepsleden? Een eventuele huidige afbeelding wordt vervangen, ook als die buiten je zichtbare geschiedenis valt. Bevestig dat je deze mag delen. Locatie en andere afbeeldingsgegevens worden verwijderd.',
    confirmRemove: 'De voorbeeldafbeelding voor iedereen in de groep verwijderen?',
    error: 'De afbeelding kon niet worden geladen of opgeslagen. Kies een JPEG, PNG of WebP van maximaal 1,5 MB en probeer opnieuw.',
    retry: 'Opnieuw proberen', loading: 'Voorbeeldafbeelding laden…',
  },
} as const;

export default function GroupMediaPreview({ token, path, title, url, imageUpdatedAt, language, openLink, onChanged }: Props) {
  const t = copy[language];
  const [image, setImage] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [confirmation, setConfirmation] = useState<'upload' | 'remove' | null>(null);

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

  async function changeImage(action: 'upload' | 'remove') {
    setBusy(true);
    setError(false);
    try {
      if (action === 'upload') {
        const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], base64: true, quality: 0.8 });
        if (result.canceled) return;
        const data = result.assets[0]?.base64;
        if (!data || data.length > 2_000_000) throw new Error('Image missing or too large');
        await groupRequest(token, `${path}image/`, 'PUT', { image: data, rights_confirmed: true });
      } else {
        await groupRequest(token, `${path}image/`, 'DELETE');
        setImage(null);
      }
      onChanged();
    } catch (failure) {
      console.warn('Group image could not be changed:', failure);
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.container}>
      <FeedbackDialog language={language} message={confirmation === 'upload' ? t.confirm : confirmation === 'remove' ? t.confirmRemove : ''}
        onClose={() => setConfirmation(null)} onConfirm={() => {
          if (confirmation) void changeImage(confirmation);
          setConfirmation(null);
        }} />
      <MediaPreview title={title} url={url} language={language} openLink={openLink} privateMedia privateImage={image} />
      {busy ? <ActivityIndicator accessibilityLabel={t.loading} color={theme.goldDark} /> : null}
      {error ? <View>
        <Text accessibilityRole="alert" style={styles.error}>{t.error}</Text>
        <Pressable accessibilityRole="button" onPress={() => setAttempt((value) => value + 1)}>
          <Text style={styles.action}>{t.retry}</Text>
        </Pressable>
      </View> : null}
      <Pressable accessibilityRole="button" disabled={busy} onPress={() => setConfirmation('upload')} style={styles.button}>
        <Text style={styles.action}>{imageUpdatedAt ? t.replace : t.add}</Text>
      </Pressable>
      {imageUpdatedAt ? <Pressable accessibilityRole="button" disabled={busy} onPress={() => setConfirmation('remove')} style={styles.button}>
        <Text style={styles.action}>{t.remove}</Text>
      </Pressable> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 6 },
  button: { minHeight: 44, justifyContent: 'center' },
  action: { color: theme.goldDark, letterSpacing: 0.5 },
  error: { color: theme.error, lineHeight: 20 },
});
