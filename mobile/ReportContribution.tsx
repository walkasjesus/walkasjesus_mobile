import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import type { Language } from './catalog';
import { integer, record, reportLabels } from './privacyData';
import type { ReportTarget } from './privacyData';
import { apiRequest, GroupRequestError } from './offline';
import { useOffline } from './useOffline';
import { CheckIndicator } from './StatusIndicators';
import { Text, TextInput } from './ReadableText';
import MessagePhoto from './MessagePhoto';
import KeyboardAwareView from './KeyboardAwareView';
import { interactionStyles } from './interactionStyles';
import { theme } from './theme';

const copy = {
  en: { title: 'Report as objectionable', help: 'Only this contribution (including its attached photo), your reason and explanation are shared with the app administrator, not the whole conversation.',
    explanation: 'Optional explanation', confirm: 'I agree to share this selected contribution for review.',
    send: 'Send report', sent: 'Your report has been sent for review.', close: 'Close', error: 'The report could not be sent. Please try again.',
    changed: 'This contribution changed. Close this window and reload it before reporting.' },
  nl: { title: 'Als ongewenst melden', help: 'Alleen deze bijdrage (met bijbehorende foto), je reden en toelichting worden met de appbeheerder gedeeld, niet het hele gesprek.',
    explanation: 'Optionele toelichting', confirm: 'Ik ga akkoord met het delen van deze geselecteerde bijdrage voor beoordeling.',
    send: 'Melding versturen', sent: 'Je melding is ter beoordeling verstuurd.', close: 'Sluiten', error: 'De melding kon niet worden verstuurd. Probeer opnieuw.',
    changed: 'Deze bijdrage is gewijzigd. Sluit dit venster en laad de bijdrage opnieuw voordat je meldt.' },
} as const;

export default function ReportContribution({ token, language, target, onClose }: {
  token: string; language: Language; target: ReportTarget; onClose: () => void;
}) {
  const t = copy[language];
  const offline = useOffline();
  const [reason, setReason] = useState<'harassment' | 'privacy' | 'rights' | 'spam' | 'other'>('harassment');
  const [explanation, setExplanation] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<'general' | 'changed' | null>(null);
  const [sent, setSent] = useState(false);
  async function send() {
    setBusy(true); setError(null);
    try {
      const response = record(await apiRequest(token, 'reports/', 'POST', {
        kind: target.kind, id: target.id, reason, explanation, confirmed,
        expected_text: target.text, expected_image: !!target.imagePath,
      }));
      integer(response.id, 1);
      if (response.status !== 'pending') throw new Error('Invalid report confirmation');
      setSent(true);
    } catch (cause) {
      console.warn('Report could not be sent:', cause); setError(cause instanceof GroupRequestError && cause.status === 409 ? 'changed' : 'general');
    } finally { setBusy(false); }
  }
  return <Modal transparent animationType="fade" onRequestClose={() => { if (!busy) onClose(); }}>
    <KeyboardAwareView style={styles.backdrop}><View accessibilityViewIsModal style={styles.dialog}>
      <ScrollView contentContainerStyle={styles.content} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled">
        <Text accessibilityRole="header" style={styles.heading}>{t.title}</Text>
        {sent ? <Text accessibilityRole="alert">{t.sent}</Text> : <>
          <Text>{t.help}</Text><Text style={styles.quote}>{target.text}</Text>
          {target.imagePath ? <MessagePhoto token={token} language={language} path={target.imagePath} active /> : null}
          {(['harassment', 'privacy', 'rights', 'spam', 'other'] as const).map((value) => <Pressable key={value}
            accessibilityRole="radio" accessibilityState={{ checked: reason === value }} disabled={busy}
            onPress={() => setReason(value)} style={interactionStyles.bar}>
            <CheckIndicator round checked={reason === value} /><Text>{reportLabels[language].reasons[value]}</Text></Pressable>)}
          <TextInput value={explanation} onChangeText={setExplanation} accessibilityLabel={t.explanation} placeholder={t.explanation}
            maxLength={1000} multiline editable={!busy} style={styles.input} />
          <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: confirmed }} disabled={busy}
            onPress={() => setConfirmed(!confirmed)} style={interactionStyles.bar}>
            <CheckIndicator checked={confirmed} /><Text style={styles.flex}>{t.confirm}</Text></Pressable>
          {error ? <Text accessibilityRole="alert" style={styles.error}>{error === 'changed' ? t.changed : t.error}</Text> : null}
          <Pressable accessibilityRole="button" disabled={busy || !confirmed || offline.offline} onPress={() => void send()} style={interactionStyles.bar}>
            <Text style={interactionStyles.barLabel}>{t.send}</Text></Pressable>
        </>}
        <Pressable accessibilityRole="button" disabled={busy} onPress={onClose} style={interactionStyles.bar}><Text>{t.close}</Text></Pressable>
      </ScrollView>
    </View></KeyboardAwareView>
  </Modal>;
}
const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'center', padding: 16, backgroundColor: 'rgba(0,0,0,0.5)' },
  dialog: { width: '100%', maxWidth: 620, maxHeight: '94%', alignSelf: 'center', borderRadius: 12, backgroundColor: theme.surface },
  content: { padding: 16, gap: 10 }, heading: { color: theme.heading, fontWeight: '700', fontSize: 20 },
  flex: { flex: 1, minWidth: 0 }, quote: { borderLeftWidth: 3, borderColor: theme.gold, paddingLeft: 10 },
  input: { padding: 10, minHeight: 60, borderWidth: 1, borderColor: theme.line, borderRadius: 7 }, error: { color: theme.error },
});
