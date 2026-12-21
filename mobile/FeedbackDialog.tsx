import { Modal, Pressable, StyleSheet, View } from 'react-native';
import type { Language } from './catalog';
import { Text } from './ReadableText';
import { theme } from './theme';

type Props = {
  language: Language;
  message: string;
  onClose: () => void;
  onConfirm?: () => void;
};

export default function FeedbackDialog({ language, message, onClose, onConfirm }: Props) {
  return (
    <Modal visible={!!message} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.dialog} accessibilityViewIsModal>
          <Text accessibilityRole="alert" style={styles.message}>{message}</Text>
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
  dialog: { width: '100%', maxWidth: 420, alignSelf: 'center', padding: 22, gap: 20,
    borderRadius: 16, borderWidth: 1, borderColor: theme.line, backgroundColor: theme.surface },
  message: { color: theme.heading, fontSize: 17, lineHeight: 25 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10 },
  button: { minHeight: 44, minWidth: 90, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 15, borderRadius: 8 },
  primary: { backgroundColor: theme.gold },
  primaryText: { color: theme.charcoal, letterSpacing: 1 },
  secondary: { color: theme.goldDark, letterSpacing: 1 },
});
