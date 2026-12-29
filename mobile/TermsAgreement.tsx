import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import type { Language } from './catalog';
import { parseAcceptedTerms, parseTerms } from './termsData';
import type { TermsConsent, TermsDocument } from './termsData';
import { CheckIndicator } from './StatusIndicators';
import { Text } from './ReadableText';
import { interactionStyles } from './interactionStyles';
import { theme } from './theme';
import { apiRequest } from './offline';

const copy = {
  en: { open: 'Read draft terms of use', agree: 'I agree to the draft terms of use', accept: 'Accept and continue',
    close: 'Close', decline: 'Sign out instead', loading: 'Loading terms…', error: 'Terms could not be loaded or accepted. Please try again.',
    retry: 'Try again', required: 'Please read and accept the current draft terms before continuing.' },
  nl: { open: 'Conceptgebruiksvoorwaarden lezen', agree: 'Ik ga akkoord met de conceptgebruiksvoorwaarden', accept: 'Akkoord en doorgaan',
    close: 'Sluiten', decline: 'Liever uitloggen', loading: 'Voorwaarden laden…', error: 'Voorwaarden laden of accepteren is niet gelukt. Probeer opnieuw.',
    retry: 'Opnieuw proberen', required: 'Lees de huidige conceptgebruiksvoorwaarden en ga akkoord voordat je verdergaat.' },
};

export default function TermsAgreement({ language, token, onConsentChange, onAccepted, onDecline, readOnly = false }: {
  language: Language; token?: string; onConsentChange?: (consent: TermsConsent | null) => void;
  onAccepted?: () => void; onDecline?: () => void; readOnly?: boolean;
}) {
  const t = copy[language];
  const [document, setDocument] = useState<TermsDocument | null>(null);
  const [checked, setChecked] = useState(false);
  const [open, setOpen] = useState(!!token);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const callbacks = useRef({ onConsentChange, onAccepted });
  callbacks.current = { onConsentChange, onAccepted };
  async function request(data?: TermsConsent) {
    return apiRequest(token ?? null, 'accounts/terms/', data ? 'POST' : 'GET', data, { language, ...(!data ? { validate: parseTerms } : {}) });
  }
  useEffect(() => {
    let active = true;
    setDocument(null); setChecked(false); setError(false);
    callbacks.current.onConsentChange?.(null);
    request().then(parseTerms).then((value) => {
      if (!active) return;
      setDocument(value);
      if (token && value.accepted) callbacks.current.onAccepted?.();
    }).catch((cause) => { console.warn('Terms could not be loaded:', cause); if (active) setError(true); });
    return () => { active = false; };
  }, [token, language, attempt]);
  function toggle() {
    if (!document) return;
    setChecked(!checked);
    onConsentChange?.(checked ? null : { terms_version: document.version, terms_accepted: true });
  }
  async function accept() {
    if (!checked || !document || busy) return;
    setBusy(true); setError(false);
    try {
      await request({ terms_version: document.version, terms_accepted: true });
      parseAcceptedTerms(await request(), document.version);
      onAccepted?.();
    }
    catch (cause) {
      console.warn('Terms could not be accepted:', cause); setError(true);
      setChecked(false);
    } finally { setBusy(false); }
  }
  function button(label: string, action: () => void, disabled = false) {
    return <Pressable accessibilityRole="button" disabled={busy || disabled} onPress={action} style={interactionStyles.bar}>
      <Text style={interactionStyles.barLabel}>{label}</Text></Pressable>;
  }
  const checkbox = <Pressable accessibilityRole="checkbox" accessibilityLabel={t.agree}
    accessibilityState={{ checked, disabled: busy || !document }} aria-checked={checked} disabled={busy || !document}
    onPress={toggle} style={interactionStyles.bar}><CheckIndicator checked={checked} /><Text style={interactionStyles.barLabel}>{t.agree}</Text></Pressable>;
  const feedback = <>{!document && !error ? <ActivityIndicator accessibilityLabel={t.loading} color={theme.goldDark} /> : null}
    {error ? <View><Text accessibilityRole="alert" style={styles.error}>{t.error}</Text>
      {button(t.retry, () => setAttempt((value) => value + 1))}</View> : null}</>;
  return <>
    {!token ? <View style={styles.controls}>{button(t.open, () => { setOpen(true); setAttempt((value) => value + 1); })}
      {!readOnly ? checkbox : null}{!open ? feedback : null}</View> : null}
    <Modal visible={open && (!token || !document?.accepted)} transparent animationType="fade" onRequestClose={() => { if (!token) setOpen(false); }}>
      <View style={styles.backdrop}><View style={styles.dialog} accessibilityViewIsModal>
        {token && document && !document.accepted ? <Text>{t.required}</Text> : null}
        <ScrollView style={styles.scroll} contentContainerStyle={styles.controls}>
          {feedback}
          {document ? <>
            <Text accessibilityRole="header" style={styles.title}>{document.title}</Text>
            <Text style={styles.notice}>{document.notice}</Text>
            <Text>{document.version}</Text>
            {document.sections.map((part) => <View key={part.title} style={styles.controls}>
              <Text accessibilityRole="header" style={styles.heading}>{part.title}</Text><Text>{part.body}</Text>
            </View>)}
            {document.links.map((link) => <Pressable key={link.url} accessibilityRole="link" onPress={() => {
              void Linking.openURL(link.url).catch((cause) => { console.warn('Terms link failed:', cause); setError(true); });
            }}><Text style={styles.link}>{link.title}</Text></Pressable>)}
          </> : null}
        </ScrollView>
        {token ? <>{document && !document.accepted ? <>{checkbox}{button(t.accept, () => void accept(), !checked)}</> : null}
          {button(t.decline, () => onDecline?.())}</>
          : button(t.close, () => setOpen(false))}
      </View></View>
    </Modal>
  </>;
}

const styles = StyleSheet.create({
  controls: { gap: 10 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center', padding: 14 },
  dialog: { width: '100%', maxWidth: 720, maxHeight: '94%', alignSelf: 'center', padding: 16, gap: 10,
    backgroundColor: theme.surface, borderRadius: 12, borderWidth: 1, borderColor: theme.line },
  scroll: { flexShrink: 1 },
  title: { color: theme.heading, fontSize: 21, fontWeight: '700' },
  heading: { color: theme.heading, fontWeight: '700' },
  notice: { color: theme.goldDark, lineHeight: 21 },
  error: { color: theme.error },
  link: { color: theme.goldDark, textDecorationLine: 'underline', paddingVertical: 10 },
});
