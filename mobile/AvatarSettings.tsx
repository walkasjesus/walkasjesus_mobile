import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import type { Language } from './catalog';
import Avatar, { parseAppearance } from './Avatar';
import type { AccountAppearance } from './Avatar';
import { groupRequest } from './groups';
import { interactionStyles } from './interactionStyles';
import { Text } from './ReadableText';
import { theme } from './theme';
import AvatarColorPicker from './AvatarColorPicker';

const copy = {
  en: { title: 'Profile picture', choose: 'Choose photo', remove: 'Remove photo', color: 'Avatar color', preview: 'Color preview',
    save: 'Save color', change: 'Change avatar color', cancel: 'Cancel', error: 'Your avatar could not be saved. Please try again.',
    visibility: 'Your avatar is visible to other signed-in users.' },
  nl: { title: 'Profielfoto', choose: 'Foto kiezen', remove: 'Foto verwijderen', color: 'Avatarkleur', preview: 'Kleurvoorbeeld',
    save: 'Kleur opslaan', change: 'Avatar Kleur wijzigen', cancel: 'Annuleren', error: 'Je avatar kon niet worden opgeslagen. Probeer opnieuw.',
    visibility: 'Je avatar is zichtbaar voor andere ingelogde gebruikers.' },
} as const;

export default function AvatarSettings({ token, language, name, appearance, onChange }: {
  token: string; language: Language; name: string; appearance: AccountAppearance;
  onChange: (value: AccountAppearance) => void;
}) {
  const t = copy[language];
  const [color, setColor] = useState(appearance?.color ?? '#705938');
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [colorOpen, setColorOpen] = useState(false);
  useEffect(() => { if (appearance) setColor(appearance.color); }, [appearance?.color]);
  async function save(data: object) {
    setBusy(true);
    setError(false);
    try { onChange(parseAppearance(await groupRequest(token, 'accounts/appearance/', 'PATCH', data))); return true; }
    catch (cause) { console.warn('Avatar could not be saved:', cause); setError(true); return false; }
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
    {button(t.choose, () => void choose())}
    {appearance?.image ? button(t.remove, () => void save({ image: null })) : null}
    {button(t.change, () => { setColor(appearance.color); setError(false); setColorOpen(true); })}
    {error && !colorOpen ? <Text accessibilityRole="alert" style={styles.error}>{t.error}</Text> : null}
    <Modal visible={colorOpen} transparent animationType="fade" onRequestClose={() => { if (!busy) setColorOpen(false); }}>
    <View style={styles.backdrop}><View style={styles.dialog} accessibilityViewIsModal>
    <ScrollView contentContainerStyle={styles.container}>
    <Text accessibilityRole="header">{t.color}</Text>
    <View accessibilityLabel={t.preview} style={styles.preview}>
      <Avatar name={name} data={{ ...appearance, color, image: null }} size={64} />
      <Text>{name}</Text>
    </View>
    <AvatarColorPicker value={color} onChange={setColor} language={language} disabled={busy} />
    </ScrollView>
    {button(t.save, () => { void save({ color }).then((success) => { if (success) setColorOpen(false); }); }, !/^#[a-f0-9]{6}$/i.test(color))}
    {button(t.cancel, () => setColorOpen(false))}
    {error ? <Text accessibilityRole="alert" style={styles.error}>{t.error}</Text> : null}
    </View></View></Modal>
  </View>;
}

const styles = StyleSheet.create({
  container: { gap: 8 },
  heading: { color: theme.heading, fontWeight: '700' },
  preview: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  error: { color: theme.error },
  disabled: { opacity: 0.5 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center', padding: 16 },
  dialog: { width: '100%', maxWidth: 540, maxHeight: '90%', alignSelf: 'center', backgroundColor: theme.surface, padding: 16, gap: 10, borderRadius: 12 },
});
