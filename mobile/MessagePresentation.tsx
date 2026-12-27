import type { ReactNode } from 'react';
import { Image, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import type { Language } from './catalog';
import { Text } from './ReadableText';
import { theme } from './theme';
import { messageDate, messageTime } from './messageDates';
import KeyboardAwareView from './KeyboardAwareView';

export type ThreadHeading = {
  title: string; avatar: ReactNode; onBack: () => void;
  actions?: { label: string; onPress: () => void; disabled?: boolean }[];
};

export function ConversationHeader({ title, avatar, onBack, language, onMenu, menuOpen }: ThreadHeading & {
  language: Language; onMenu: () => void; menuOpen: boolean;
}) {
  return <View style={styles.header}>
    <Pressable accessibilityRole="button" accessibilityLabel={language === 'nl' ? 'Terug naar berichtenoverzicht' : 'Back to message overview'}
      onPress={onBack} style={styles.circle}><Text accessible={false} style={styles.headerIcon}>←</Text></Pressable>
    <View style={styles.identity}>
      {avatar}
      <Text accessibilityRole="header" numberOfLines={1} style={styles.title}>{title}</Text>
    </View>
    <Pressable accessibilityRole="button" accessibilityLabel={language === 'nl' ? 'Gespreksopties' : 'Conversation options'}
      accessibilityState={{ expanded: menuOpen }} onPress={onMenu} style={styles.circle}>
      <Text accessible={false} style={styles.headerIcon}>⋯</Text>
    </Pressable>
  </View>;
}

export function DraftPhoto({ image, language, onRemove, disabled }: {
  image: string; language: Language; onRemove: () => void; disabled?: boolean;
}) {
  return <View style={styles.draftPhoto}>
    <Image source={{ uri: `data:image/jpeg;base64,${image}` }} resizeMode="contain" style={styles.thumbnail}
      accessibilityLabel={language === 'nl' ? 'Voorbeeld van gekozen foto' : 'Selected photo preview'} />
    <Pressable accessibilityRole="button" accessibilityLabel={language === 'nl' ? 'Gekozen foto verwijderen' : 'Remove selected photo'}
      disabled={disabled} onPress={onRemove} style={styles.removePhoto}>
      <Text accessible={false} style={styles.headerIcon}>×</Text>
    </Pressable>
  </View>;
}

export function MessageStamp({ createdAt, language, receipt }: { createdAt: string; language: Language; receipt?: ReactNode }) {
  return <View style={styles.stamp}>
    <Text accessibilityLabel={`${messageDate(createdAt, language)}, ${messageTime(createdAt, language)}`}
      style={styles.time}>{messageTime(createdAt, language)}</Text>{receipt}
  </View>;
}

export function MessageDay({ createdAt, language }: { createdAt: string; language: Language }) {
  return <View style={styles.day}><Text style={styles.time}>{messageDate(createdAt, language)}</Text></View>;
}

export function MessageActions({ language, onClose, actions, children, closeLabel, visible = true, onDismiss, keyboardAware = false }: {
  language: Language; onClose: () => void; children?: ReactNode;
  closeLabel?: string; visible?: boolean; onDismiss?: () => void; keyboardAware?: boolean;
  actions: { label: string; onPress: () => void; disabled?: boolean }[];
}) {
  const Container = keyboardAware ? KeyboardAwareView : View;
  return <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} onDismiss={onDismiss}>
    <Container style={styles.backdrop}>
      <Pressable accessibilityRole="button" accessibilityLabel={closeLabel ?? (language === 'nl' ? 'Berichtacties sluiten' : 'Close message actions')}
        onPress={onClose} style={StyleSheet.absoluteFill} />
      <View accessibilityViewIsModal style={styles.menu}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.items}>
        {children}
        {actions.map((action) => <Pressable key={action.label} accessibilityRole="button" disabled={action.disabled}
          onPress={action.onPress} style={styles.action}><Text style={styles.actionText}>{action.label}</Text></Pressable>)}
        </ScrollView>
      </View>
    </Container>
  </Modal>;
}

export function ReadReceipt({ read, label }: { read: boolean; label: string }) {
  return <View accessible accessibilityLabel={label} style={styles.receipt}>
    <Text accessible={false} allowFontScaling={false} style={styles.tick}>✓</Text>
    {read ? <Text accessible={false} allowFontScaling={false} style={[styles.tick, styles.secondTick]}>✓</Text> : null}
  </View>;
}

export const messageStyles = StyleSheet.create({
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 0, marginHorizontal: -8 },
  composerField: { flex: 1, minWidth: 0, borderWidth: 1, borderColor: theme.line, borderRadius: 8,
    backgroundColor: theme.surface, overflow: 'hidden' },
  draftInput: { minHeight: 44, maxHeight: 140, padding: 6, color: theme.ink, textAlignVertical: 'top' },
  composerButton: { width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  bubble: { width: '85%', alignSelf: 'flex-start', borderWidth: 1, borderColor: theme.line, borderRadius: 10,
    borderBottomLeftRadius: 2, padding: 10, gap: 5, marginBottom: 8, backgroundColor: theme.surface },
  own: { alignSelf: 'flex-end', backgroundColor: theme.softGold, borderBottomLeftRadius: 10, borderBottomRightRadius: 2 },
  read: { borderColor: '#c4b995' },
});

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  circle: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: theme.line,
    backgroundColor: theme.surface, alignItems: 'center', justifyContent: 'center' },
  headerIcon: { color: theme.goldDark, fontSize: 24 },
  identity: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 8, padding: 6, borderWidth: 1, borderColor: theme.line, borderRadius: 8, backgroundColor: theme.surface },
  title: { flexShrink: 1, color: theme.heading, fontWeight: '600', fontSize: 14 },
  draftPhoto: { alignSelf: 'flex-start', margin: 6, maxWidth: '100%', flexDirection: 'row', alignItems: 'flex-start' },
  thumbnail: { width: 96, height: 76, borderRadius: 5, backgroundColor: theme.background },
  removePhoto: { width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  stamp: { flexDirection: 'row', gap: 5, justifyContent: 'flex-end', alignItems: 'center', alignSelf: 'flex-end' },
  time: { fontSize: 11, color: theme.muted },
  day: { alignSelf: 'center', backgroundColor: '#eeeae0', borderRadius: 12, paddingVertical: 4, paddingHorizontal: 10, marginVertical: 10 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'center', padding: 20 },
  menu: { width: '100%', maxWidth: 380, maxHeight: '90%', alignSelf: 'center', padding: 10,
    borderRadius: 12, borderWidth: 1, borderColor: theme.line, backgroundColor: theme.surface },
  items: { gap: 3 },
  action: { minHeight: 28, paddingVertical: 4, paddingHorizontal: 10, justifyContent: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.line },
  actionText: { color: theme.goldDark, fontSize: 14, lineHeight: 20 },
  receipt: { flexDirection: 'row', alignSelf: 'flex-end', alignItems: 'center' },
  tick: { color: theme.muted, fontSize: 12, lineHeight: 16 },
  secondTick: { marginLeft: -5 },
});
