import { useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import type { Language } from './catalog';
import { interactionStyles } from './interactionStyles';
import { apiBase, offlineClient } from './offline';
import { Text } from './ReadableText';
import { theme } from './theme';
import { useOffline } from './useOffline';

const copy = {
  en: {
    title: 'Export my data',
    description: 'Download your currently accessible conversations, personal notes and treated steps. Deleted messages are excluded. PDF includes accessible photos; TXT does not. The file may contain private information: choose where to save or share it carefully.',
    txt: 'Export TXT', pdf: 'Export PDF', busy: 'Preparing export…',
    failed: 'The export could not be prepared or shared. Check your connection and app server and try again. If PDF fails because of unsupported text, use TXT.',
    unsupported: 'This PDF contains characters that cannot be displayed safely. Export as TXT instead.',
    tooLarge: 'This export is too large to prepare safely. Contact the app administrator.',
    serverMissing: 'The app server does not provide export yet. Update the server and try again.',
    cleanup: 'A temporary export could not be removed from this device. Try again.',
  },
  nl: {
    title: 'Mijn gegevens exporteren',
    description: 'Download je nu toegankelijke gesprekken, persoonlijke notities en behandelde stappen. Verwijderde berichten zijn uitgesloten. PDF bevat toegankelijke foto’s; TXT niet. Het bestand kan privégegevens bevatten: kies zorgvuldig waar je het opslaat of deelt.',
    txt: 'TXT exporteren', pdf: 'PDF exporteren', busy: 'Export voorbereiden…',
    failed: 'De export kon niet worden gemaakt of gedeeld. Controleer je verbinding en appserver en probeer opnieuw. Gebruik TXT als PDF door niet-ondersteunde tekst mislukt.',
    unsupported: 'Deze PDF bevat tekens die niet veilig kunnen worden weergegeven. Exporteer in plaats daarvan als TXT.',
    tooLarge: 'Deze export is te groot om veilig te maken. Neem contact op met de appbeheerder.',
    serverMissing: 'De appserver biedt export nog niet aan. Werk de server bij en probeer opnieuw.',
    cleanup: 'Een tijdelijk exportbestand kon niet van dit apparaat worden verwijderd. Probeer opnieuw.',
  },
} as const;

let exporting = false;
let startupCleaned = false;

export function cleanupExportFiles() {
  if (Platform.OS === 'web') return;
  for (const type of ['txt', 'pdf'] as const) {
    const file = new File(Paths.cache, `walk-as-jesus-export.${type}`);
    if (file.exists) file.delete();
  }
}

export function cleanupPreviousExports() {
  if (startupCleaned || exporting) return;
  cleanupExportFiles();
  startupCleaned = true;
}

class ExportError extends Error {
  constructor(readonly code: 'unsupported' | 'tooLarge' | 'serverMissing') { super(code); }
}

export default function PersonalExport({ token, language }: { token: string; language: Language }) {
  const t = copy[language];
  const offline = useOffline();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<'' | 'failed' | 'unsupported' | 'tooLarge' | 'serverMissing' | 'cleanup'>('');

  async function run(type: 'txt' | 'pdf') {
    if (exporting) return;
    exporting = true;
    setBusy(true);
    setError('');
    let cleanupFailed = false;
    try {
      cleanupExportFiles();
      await offlineClient().withPrivateSession(apiBase(), token, async (signal, checkCurrent) => {
        const url = `${apiBase()}/api/v1/accounts/export/?type=${type}&language=${language}`;
        const headers = { Authorization: `Token ${token}` };
        const mimeType = type === 'pdf' ? 'application/pdf' : 'text/plain';
        if (Platform.OS === 'web') {
          const response = await fetch(url, { headers, signal, credentials: 'omit', cache: 'no-store' });
          if (!response.ok) {
            if (response.status === 413) throw new ExportError('tooLarge');
            if (response.status === 422) throw new ExportError('unsupported');
            if (response.status === 404) throw new ExportError('serverMissing');
            throw new Error(`Export failed: ${response.status}`);
          }
          const blob = await response.blob();
          checkCurrent();
          const objectUrl = URL.createObjectURL(blob);
          try {
            const link = document.createElement('a');
            link.href = objectUrl;
            link.download = `walk-as-jesus-export.${type}`;
            link.click();
          } finally {
            URL.revokeObjectURL(objectUrl);
          }
        } else {
          if (!await Sharing.isAvailableAsync()) throw new Error('Sharing is unavailable');
          const file = new File(Paths.cache, `walk-as-jesus-export.${type}`);
          try {
            await File.downloadFileAsync(url, file, { headers, signal });
          } catch (cause) {
            const status = cause instanceof Error && /response has status:?\s*(404|413|422)\b/i.exec(cause.message)?.[1];
            if (status === '404') throw new ExportError('serverMissing');
            if (status === '413') throw new ExportError('tooLarge');
            if (status === '422') throw new ExportError('unsupported');
            throw cause;
          }
          checkCurrent();
          await Sharing.shareAsync(file.uri, { mimeType, dialogTitle: t.title, UTI: type === 'pdf' ? 'com.adobe.pdf' : 'public.plain-text' });
        }
      });
    } catch (cause) {
      setError(cause instanceof ExportError ? cause.code : 'failed');
    } finally {
      try { cleanupExportFiles(); } catch { cleanupFailed = true; }
      if (cleanupFailed) setError('cleanup');
      exporting = false;
      setBusy(false);
    }
  }

  return <View style={styles.container}>
    <Text accessibilityRole="header" style={styles.heading}>{t.title}</Text>
    <Text>{t.description}</Text>
    {(['txt', 'pdf'] as const).map((type) => <Pressable key={type} accessibilityRole="button"
      accessibilityState={{ disabled: busy || offline.offline }} disabled={busy || offline.offline}
      onPress={() => void run(type)} style={interactionStyles.bar}>
      <Text style={interactionStyles.barLabel}>{t[type]}</Text>
    </Pressable>)}
    {busy ? <Text>{t.busy}</Text> : null}
    {error ? <Text accessibilityRole="alert" style={styles.error}>{t[error]}</Text> : null}
  </View>;
}

const styles = StyleSheet.create({
  container: { gap: 8 },
  heading: { color: theme.heading, fontSize: 18, fontWeight: '700' },
  error: { color: theme.error },
});
