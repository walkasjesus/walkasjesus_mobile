import type { ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import type { Language } from './catalog';
import { Text } from './ReadableText';
import { theme } from './theme';

type Props = {
  language: Language;
  message: string;
  onClose: () => void;
  onConfirm?: () => void;
  children?: ReactNode;
  compact?: boolean;
};

export default function FeedbackDialog({ language, message, onClose, onConfirm, children, compact = false }: Props) {
  return (
    <Modal visible={!!message} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.dialog} accessibilityViewIsModal>
          <ScrollView contentContainerStyle={styles.content}>
            {children}
            <Text accessibilityRole="alert" style={[styles.message, compact && styles.compact]}>{message}</Text>
          </ScrollView>
          <View style={styles.actions}>
            {onConfirm ? (
              <Pressable onPress={onClose} accessibilityRole="button" style={styles.button}>
                <Text style={styles.secondary}>{language === 'nl' ? 'Annuleren' : 'Cancel'}</Text>
              </Pressable>
            ) : null}
            <Pressable onPress={onConfirm ?? onClose} accessibilityRole="button" style={[styles.button, styles.primary]}>
              <Text style={styles.primaryText}>{onConfirm ? (language === 'nl' ? 'Bevestigen' : 'Confirm') : 'OK'}</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center', padding: 24 },
  dialog: { width: '100%', maxWidth: 420, maxHeight: '90%', alignSelf: 'center', padding: 22, gap: 20,
    borderRadius: 16, borderWidth: 1, borderColor: theme.line, backgroundColor: theme.surface },
  message: { color: theme.heading, fontSize: 17, lineHeight: 25 },
  compact: { fontSize: 14, lineHeight: 20 },
  content: { gap: 10 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10 },
  button: { minHeight: 44, minWidth: 90, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 15, borderRadius: 8 },
  primary: { backgroundColor: theme.gold },
  primaryText: { color: theme.charcoal, letterSpacing: 1 },
  secondary: { color: theme.goldDark, letterSpacing: 1 },
});
