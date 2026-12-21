import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import type { Language } from './catalog';
import Avatar, { parseAppearance, usePhotoAgreement } from './Avatar';
import type { AccountAppearance } from './Avatar';
import FeedbackDialog from './FeedbackDialog';
import { groupRequest } from './groups';
import { interactionStyles } from './interactionStyles';
import { Text, TextInput } from './ReadableText';
import { theme } from './theme';

const copy = {
  en: { title: 'Profile picture', choose: 'Choose photo', remove: 'Remove photo', color: 'Avatar color (#RRGGBB)',
    save: 'Save color', error: 'Your avatar or photo agreement could not be saved. Please try again.',
    visibility: 'Your avatar is visible to other signed-in users.',
    agreement: 'I only share photos I have permission to share and respect the privacy of others.' },
  nl: { title: 'Profielfoto', choose: 'Foto kiezen', remove: 'Foto verwijderen', color: 'Avatarkleur (#RRGGBB)',
    save: 'Kleur opslaan', error: 'Je avatar of fotoafspraak kon niet worden opgeslagen. Probeer opnieuw.',
    visibility: 'Je avatar is zichtbaar voor andere ingelogde gebruikers.',
    agreement: 'Ik deel alleen foto’s waarvoor ik toestemming heb en houd rekening met de privacy van anderen.' },
} as const;

export default function AvatarSettings({ token, language, name, appearance, onChange }: {
  token: string; language: Language; name: string; appearance: AccountAppearance | null;
  onChange: (value: AccountAppearance) => void;
}) {
  const t = copy[language];
  const [color, setColor] = useState(appearance?.color ?? '#705938');
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const agreement = usePhotoAgreement(token);
  useEffect(() => { if (appearance) setColor(appearance.color); }, [appearance?.color]);
  async function save(data: object) {
    setBusy(true);
    setError(false);
    try { onChange(parseAppearance(await groupRequest(token, 'accounts/appearance/', 'PATCH', data))); }
    catch (cause) { console.warn('Avatar could not be saved:', cause); setError(true); }
    finally { setBusy(false); }
  }
  async function choose() {
    setError(false);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], base64: true, quality: 0.8 });
      if (result.canceled) return;
      const image = result.assets[0]?.base64;
      if (!image || image.length > 2_000_000) throw new Error('Image missing or too large');
      await save({ image });
    } catch (cause) { console.warn('Avatar could not be selected:', cause); setError(true); }
  }
  function button(label: string, action: () => void, disabled = false) {
    return <Pressable accessibilityRole="button" disabled={busy || disabled} onPress={action}
      style={[interactionStyles.bar, (busy || disabled) && styles.disabled]}>
      <Text style={interactionStyles.barLabel}>{label}</Text>
    </Pressable>;
  }
  return <View style={styles.container}>
    <Text accessibilityRole="header" style={styles.heading}>{t.title}</Text>
    <Text>{t.visibility}</Text>
    <Avatar name={name} data={appearance} size={64} />
    <FeedbackDialog language={language} message={agreement.confirm ? t.agreement : ''}
      onClose={agreement.cancel} onConfirm={() => void agreement.accept()} />
    {button(t.choose, () => void agreement.request(() => void choose()))}
    {appearance?.image ? button(t.remove, () => void save({ image: null })) : null}
    <Text>{t.color}</Text>
    <TextInput value={color} onChangeText={setColor} accessibilityLabel={t.color} autoCapitalize="none"
      maxLength={7} style={styles.input} />
    {button(t.save, () => void save({ color }), !/^#[a-f0-9]{6}$/i.test(color))}
    {error || agreement.error ? <Text accessibilityRole="alert" style={styles.error}>{t.error}</Text> : null}
  </View>;
}

const styles = StyleSheet.create({
  container: { gap: 8 },
  heading: { color: theme.heading, fontWeight: '700' },
  input: { borderWidth: 1, borderColor: theme.line, borderRadius: 7, padding: 10, color: theme.ink },
  error: { color: theme.error },
  disabled: { opacity: 0.5 },
});
