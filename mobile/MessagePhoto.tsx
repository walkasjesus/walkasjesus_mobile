import { useEffect, useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import { ActivityIndicator, Image, Modal, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import type { Language } from './catalog';
import { groupRequest } from './groups';
import { parseGroupMediaImage } from './mediaInteractions';
import { Text } from './ReadableText';
import { theme } from './theme';

type Props = { token: string; path: string; language: Language; active: boolean; onOpenChange?: (open: boolean) => void; onLongPress?: () => void };

export default function MessagePhoto({ token, path, language, active, onOpenChange, onLongPress }: Props) {
  const [open, setOpen] = useState(false);
  const [image, setImage] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [visible, setVisible] = useState(false);
  const [ratio, setRatio] = useState(4 / 3);
  const node = useRef<ComponentRef<typeof View>>(null);
  const { height } = useWindowDimensions();
  useEffect(() => {
    if (!active) { setOpen(false); setVisible(false); return; }
    let current = true;
    const check = () => node.current?.measureInWindow((_x, y, width, imageHeight) => {
      if (current && width > 0 && imageHeight > 0 && y < height + 128 && y + imageHeight > -128) setVisible(true);
    });
    check();
    const timer = setInterval(check, 750);
    return () => { current = false; clearInterval(timer); };
  }, [active, path, height]);
  useEffect(() => {
    if (!open) return;
    onOpenChange?.(true);
    return () => onOpenChange?.(false);
  }, [open, onOpenChange]);
  useEffect(() => {
    let current = true;
    setImage(null);
    setError(false);
    if (visible && active) {
      groupRequest(token, path).then(parseGroupMediaImage).then((value) => {
        if (!current) return;
        setImage(value);
        Image.getSize(value, (width, imageHeight) => {
          if (current && width > 0 && imageHeight > 0) setRatio(width / imageHeight);
        }, (cause) => {
          console.warn('Message photo dimensions could not be loaded:', cause);
          if (current) { setImage(null); setError(true); }
        });
      }).catch((cause) => {
        console.warn('Message photo could not be loaded:', cause);
        if (current) setError(true);
      });
    }
    return () => { current = false; };
  }, [visible, active, token, path, attempt]);
  const show = language === 'nl' ? 'Foto bekijken' : 'View photo';
  const close = language === 'nl' ? 'Foto sluiten' : 'Close photo';
  return <View ref={node} style={styles.container}>
    {active && image ? <Pressable accessibilityRole="button" accessibilityLabel={show}
      onPress={() => setOpen(true)} onLongPress={onLongPress}>
      <Image source={{ uri: image }} accessible={false} onError={(event) => {
        console.warn('Message photo could not be displayed:', event.nativeEvent.error);
        setImage(null); setError(true);
      }} resizeMode="contain" style={[styles.image, { aspectRatio: Math.max(0.5, Math.min(3, ratio)) }]} />
    </Pressable> : null}
    {active && !image && !error ? <View style={styles.placeholder}><ActivityIndicator accessibilityLabel={language === 'nl' ? 'Foto laden…' : 'Loading photo…'} color={theme.goldDark} /></View> : null}
    {error ? <Pressable accessibilityRole="button" onPress={() => setAttempt((value) => value + 1)}>
      <Text accessibilityRole="alert" style={styles.error}>{language === 'nl' ? 'Foto laden mislukt. Opnieuw proberen.' : 'Photo could not be loaded. Try again.'}</Text>
    </Pressable> : null}
    <Modal visible={open && active && !!image} animationType="fade" onRequestClose={() => setOpen(false)}>
      <View style={styles.fullscreen} accessibilityViewIsModal>
        <Pressable accessibilityRole="button" accessibilityLabel={close} onPress={() => setOpen(false)} style={styles.close}><Text style={styles.closeText}>{close} ×</Text></Pressable>
        {image ? <Image source={{ uri: image }} accessibilityLabel={language === 'nl' ? 'Gedeelde foto' : 'Shared photo'} resizeMode="contain" style={styles.fullImage} /> : null}
      </View>
    </Modal>
  </View>;
}

const styles = StyleSheet.create({
  container: { gap: 6 },
  image: { width: '100%', borderRadius: 6, backgroundColor: theme.background },
  placeholder: { height: 140, justifyContent: 'center', backgroundColor: theme.background },
  fullscreen: { flex: 1, backgroundColor: '#111111', paddingTop: 24 },
  fullImage: { flex: 1, width: '100%' },
  close: { minHeight: 48, padding: 12, alignSelf: 'flex-end' },
  closeText: { color: '#ffffff' },
  error: { color: theme.error },
});
