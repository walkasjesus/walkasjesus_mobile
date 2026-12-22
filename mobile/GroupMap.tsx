import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import type { Language } from './catalog';
import type { GroupFilters } from './groups';
import GroupMapFrame from './GroupMapFrame';
import { groupMapUrl } from './groupMapData';
import type { MapMessage } from './groupMapData';
import { Text } from './ReadableText';
import { theme } from './theme';
import { interactionStyles } from './interactionStyles';

export default function GroupMap({ filters, language, onSelect }: {
  filters: GroupFilters; language: Language; onSelect: (id: number) => void;
}) {
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const base = process.env.EXPO_PUBLIC_API_URL;
  const url = base ? groupMapUrl(base, filters, language) : '';
  const fail = useCallback(() => { setFailed(true); setLoading(false); }, []);
  const receive = useCallback((value: MapMessage) => {
    if (value.type === 'error') fail();
    else if (value.type === 'ready') setLoading(false);
    else if (value.type === 'group') onSelect(value.id);
  }, [fail, onSelect]);
  useEffect(() => {
    setFailed(false);
    setLoading(true);
    if (!url) { fail(); return; }
  }, [url, attempt, fail]);
  useEffect(() => {
    if (!loading || failed) return;
    const timeout = setTimeout(fail, 15000);
    return () => clearTimeout(timeout);
  }, [loading, failed, url, attempt, fail]);
  return <View style={styles.section}>
    {loading && !failed ? <ActivityIndicator color={theme.goldDark}
      accessibilityLabel={language === 'nl' ? 'Kaart laden' : 'Loading map'} /> : null}
    {failed ? <View>
      <Text accessibilityRole="alert" style={styles.error}>{language === 'nl'
        ? 'De kaart kon niet worden geladen. De groepenlijst blijft beschikbaar.'
        : 'The map could not be loaded. The group list remains available.'}</Text>
      <Pressable accessibilityRole="button" onPress={() => setAttempt((value) => value + 1)} style={interactionStyles.bar}>
        <Text style={interactionStyles.barLabel}>{language === 'nl' ? 'Opnieuw proberen' : 'Try again'}</Text>
      </Pressable>
    </View> : null}
    {url ? <View style={styles.frame}><GroupMapFrame key={`${url}:${attempt}`} url={url} language={language} onMessage={receive} onError={fail} /></View> : null}
  </View>;
}

const styles = StyleSheet.create({
  section: { gap: 8 },
  frame: { height: 380, width: '100%', borderWidth: 1, borderColor: theme.line, borderRadius: 10, overflow: 'hidden' },
  error: { color: theme.error, lineHeight: 21 },
});
