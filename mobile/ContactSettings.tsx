import { useState } from 'react';
import { Pressable, View } from 'react-native';
import type { Language } from './catalog';
import { groupRequest } from './groups';
import { interactionStyles } from './interactionStyles';
import { Text, TextInput } from './ReadableText';
import { theme } from './theme';

export default function ContactSettings({ token, language, phone, onChange }: {
  token: string; language: Language; phone: string; onChange: (phone: string) => void;
}) {
  const [value, setValue] = useState(phone);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<'' | 'saved' | 'error'>('');
  const t = language === 'nl' ? {
    label: 'Telefoonnummer (optioneel)', help: 'Je naam, e-mailadres en eventuele telefoonnummer zijn zichtbaar voor actieve leden van je groepen.',
    save: 'Telefoonnummer opslaan', saved: 'Telefoonnummer opgeslagen.', error: 'Opslaan mislukt. Vul een geldig telefoonnummer in of laat het veld leeg.',
  } : {
    label: 'Phone number (optional)', help: 'Your name, email and optional phone number are visible to active members of your groups.',
    save: 'Save phone number', saved: 'Phone number saved.', error: 'Could not save. Enter a valid phone number or leave the field empty.',
  };
  async function save() {
    setBusy(true); setStatus('');
    try {
      const result = await groupRequest(token, 'accounts/profile/', 'PATCH', { phone: value.trim() });
      if (!result || typeof result !== 'object' || !('phone' in result) || typeof result.phone !== 'string') throw new Error('Invalid contact response');
      setValue(result.phone); onChange(result.phone); setStatus('saved');
    } catch (cause) { console.warn('Contact details could not be saved:', cause); setStatus('error'); }
    finally { setBusy(false); }
  }
  return <View style={{ gap: 8 }}>
    <Text>{t.label}</Text><Text>{t.help}</Text>
    <TextInput accessibilityLabel={t.label} keyboardType="phone-pad" autoComplete="tel" maxLength={32}
      value={value} editable={!busy} onChangeText={(text) => { setValue(text); setStatus(''); }}
      style={{ borderWidth: 1, borderColor: theme.line, borderRadius: 8, padding: 10, color: theme.ink }} />
    <Pressable accessibilityRole="button" disabled={busy} onPress={() => void save()} style={interactionStyles.bar}>
      <Text style={interactionStyles.barLabel}>{t.save}</Text></Pressable>
    {status ? <Text accessibilityRole={status === 'error' ? 'alert' : undefined}
      style={{ color: status === 'error' ? theme.error : theme.ink }}>{t[status]}</Text> : null}
  </View>;
}
