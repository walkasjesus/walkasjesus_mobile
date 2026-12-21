import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, View } from 'react-native';
import type { Language } from './catalog';
import { groupRequest } from './groups';
import { parseGroupMediaImage } from './mediaInteractions';
import { Text } from './ReadableText';
import { theme } from './theme';

type Props = { token: string; path: string; language: Language; active: boolean };

export default function MessagePhoto({ token, path, language, active }: Props) {
  const [open, setOpen] = useState(false);
  const [image, setImage] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    setImage(null);
    setError(false);
    if (open && active) {
      groupRequest(token, path).then(parseGroupMediaImage).then((value) => {
        if (current) setImage(value);
      }).catch((cause) => {
        console.warn('Message photo could not be loaded:', cause);
        if (current) setError(true);
      });
    }
    return () => { current = false; };
  }, [open, active, token, path, attempt]);
  const show = language === 'nl' ? 'Foto bekijken' : 'View photo';
  const hide = language === 'nl' ? 'Foto verbergen' : 'Hide photo';
  return <View style={styles.container}>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }}
      onPress={() => setOpen(!open)}><Text style={styles.link}>{open ? hide : show}</Text></Pressable>
    {open && active && image ? <Image source={{ uri: image }} accessibilityLabel={language === 'nl' ? 'Gedeelde foto' : 'Shared photo'}
      resizeMode="contain" style={styles.image} /> : null}
    {open && active && !image && !error ? <ActivityIndicator color={theme.goldDark} /> : null}
    {open && error ? <Pressable accessibilityRole="button" onPress={() => setAttempt((value) => value + 1)}>
      <Text accessibilityRole="alert" style={styles.error}>{language === 'nl' ? 'Foto laden mislukt. Opnieuw proberen.' : 'Photo could not be loaded. Try again.'}</Text>
    </Pressable> : null}
  </View>;
}

const styles = StyleSheet.create({
  container: { gap: 6 },
  link: { color: theme.goldDark, paddingVertical: 6 },
  image: { width: '100%', height: 250, backgroundColor: theme.background },
  error: { color: theme.error },
});
