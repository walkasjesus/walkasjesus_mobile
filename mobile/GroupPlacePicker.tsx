import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, View } from 'react-native';
import type { Language } from './catalog';
import { groupRequest } from './groups';
import { parsePlaces } from './groupMapData';
import type { Place } from './groupMapData';
import { Text, TextInput } from './ReadableText';
import { theme } from './theme';
import { interactionStyles } from './interactionStyles';
import { CheckIndicator } from './StatusIndicators';

const copy = {
  en: { title: 'City location on the map (optional)', help: 'Search for a city, never a private address. Only the city and optional country go to OpenStreetMap/Nominatim after you press Search. Select a result to confirm a general city location; it becomes public only if the group is discoverable.',
    country: 'Country for city search (optional)', search: 'Search city location', clear: 'Remove map location',
    error: 'City search failed or is busy. Please try again shortly.', empty: 'No city found. Check the city and country.',
    loading: 'Searching cities', source: 'City search: © OpenStreetMap contributors (ODbL)', sourceUrl: 'https://www.openstreetmap.org/copyright' },
  nl: { title: 'Plaatslocatie op de kaart (optioneel)', help: 'Zoek een plaats, nooit een privé-adres. Alleen de plaats en het optionele land gaan na Zoeken naar OpenStreetMap/Nominatim. Kies een resultaat om een globale plaatslocatie te bevestigen; deze wordt alleen openbaar als de groep vindbaar is.',
    country: 'Land voor plaatszoeken (optioneel)', search: 'Zoek plaatslocatie', clear: 'Kaartlocatie verwijderen',
    error: 'Plaatszoeken is mislukt of bezet. Probeer het zo opnieuw.', empty: 'Geen plaats gevonden. Controleer de plaats en het land.',
    loading: 'Plaatsen zoeken', source: 'Plaatszoeken: © OpenStreetMap-bijdragers (ODbL)', sourceUrl: 'https://www.openstreetmap.org/copyright' },
};

export default function GroupPlacePicker({ token, city, label, language, disabled, onSelect }: {
  token: string; city: string; label: string; language: Language; disabled: boolean; onSelect: (place: Place | null) => void;
}) {
  const t = copy[language];
  const [country, setCountry] = useState('');
  const [places, setPlaces] = useState<Place[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const revision = useRef(0);
  useEffect(() => {
    revision.current += 1;
    setPlaces(null);
    setFailed(false);
    setBusy(false);
    return () => { revision.current += 1; };
  }, [city, country]);
  async function search() {
    const current = ++revision.current;
    setBusy(true);
    setFailed(false);
    setPlaces(null);
    try {
      const results = parsePlaces(await groupRequest(token, 'groups/places/', 'POST', { city, country }));
      if (current === revision.current) setPlaces(results);
    } catch (cause) {
      console.warn('City search failed:', cause);
      if (current === revision.current) setFailed(true);
    } finally { if (current === revision.current) setBusy(false); }
  }
  return <View style={styles.section}>
    <Text style={styles.label}>{t.title}</Text>
    <Text style={styles.description}>{t.help}</Text>
    <Text style={styles.label}>{t.country}</Text>
    <TextInput accessibilityLabel={t.country} value={country} onChangeText={setCountry} maxLength={100}
      editable={!disabled && !busy} style={styles.input} />
    <Pressable accessibilityRole="button" disabled={disabled || busy || !city.trim()} onPress={() => void search()}
      style={[interactionStyles.bar, (disabled || busy || !city.trim()) && styles.disabled]}>
      <Text style={interactionStyles.barLabel}>{t.search}</Text>
    </Pressable>
    {busy ? <ActivityIndicator accessibilityLabel={t.loading} color={theme.goldDark} /> : null}
    {failed ? <Text accessibilityRole="alert" style={styles.error}>{t.error}</Text> : null}
    {places?.length === 0 ? <Text style={styles.description}>{t.empty}</Text> : null}
    {places?.map((place) => <Pressable key={place.token} accessibilityRole="radio" disabled={disabled}
      accessibilityState={{ checked: label === place.label }} aria-checked={label === place.label}
      style={interactionStyles.bar} onPress={() => onSelect(place)}>
      <CheckIndicator checked={label === place.label} round /><Text style={interactionStyles.barLabel}>{place.label}</Text>
    </Pressable>)}
    {label ? <>
      <Text style={styles.description}>{label}</Text>
      <Pressable accessibilityRole="button" disabled={disabled} onPress={() => onSelect(null)} style={interactionStyles.bar}>
        <Text style={interactionStyles.barLabel}>{t.clear}</Text>
      </Pressable>
    </> : null}
    <Pressable accessibilityRole="link" onPress={() => {
      void Linking.openURL(t.sourceUrl).catch((cause) => { console.warn('Map attribution link failed:', cause); setFailed(true); });
    }}><Text style={styles.description}>{t.source}</Text></Pressable>
  </View>;
}

const styles = StyleSheet.create({
  section: { gap: 8, paddingVertical: 8 },
  label: { color: theme.heading, fontWeight: '600' },
  description: { color: theme.muted, lineHeight: 21 },
  error: { color: theme.error, lineHeight: 21 },
  disabled: { opacity: 0.45 },
  input: { borderWidth: 1, borderColor: theme.line, borderRadius: 7, padding: 10, color: theme.ink, backgroundColor: theme.surface },
});
