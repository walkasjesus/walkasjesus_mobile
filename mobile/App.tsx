import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, SafeAreaView, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';

type Translation = { title: string; fallback: boolean };
type Step = { id: number; translations: Record<string, Translation> };
type Catalog = { steps: Step[] };

function parseCatalog(value: unknown): Catalog {
  if (!value || typeof value !== 'object' || !('steps' in value) || !Array.isArray(value.steps)) {
    throw new Error('Invalid catalog');
  }
  const steps: Step[] = value.steps.map((item: unknown) => {
    if (!item || typeof item !== 'object' || !('id' in item) || typeof item.id !== 'number' ||
        !('translations' in item) || !item.translations || typeof item.translations !== 'object' ||
        !(language in item.translations)) {
      throw new Error('Invalid step');
    }
    const text: unknown = (item.translations as Record<string, unknown>)[language];
    if (!text || typeof text !== 'object' || !('title' in text) || typeof text.title !== 'string' ||
        !('fallback' in text) || typeof text.fallback !== 'boolean') {
      throw new Error('Invalid step translation');
    }
    return { id: item.id, translations: { [language]: { title: text.title, fallback: text.fallback } } };
  });
  return { steps };
}

const language = Intl.DateTimeFormat().resolvedOptions().locale.toLowerCase().startsWith('nl') ? 'nl' : 'en';
const messages = {
  en: {
    title: 'Walk as Jesus',
    loading: 'Loading steps…',
    error: 'Could not load the steps. Check your connection and try again.',
    configuration: 'Set EXPO_PUBLIC_API_URL to the development backend URL.',
    retry: 'Try again',
    fallback: 'English translation',
    empty: 'No steps available.',
  },
  nl: {
    title: 'Wandel als Jezus',
    loading: 'Stappen laden…',
    error: 'De stappen konden niet worden geladen. Controleer je verbinding en probeer opnieuw.',
    configuration: 'Stel EXPO_PUBLIC_API_URL in op het adres van de ontwikkelbackend.',
    retry: 'Opnieuw proberen',
    fallback: 'Engelstalige tekst',
    empty: 'Geen stappen beschikbaar.',
  },
}[language];

export default function App() {
  const [steps, setSteps] = useState<Step[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const base = process.env.EXPO_PUBLIC_API_URL;
    if (!base) {
      setError(messages.configuration);
      return () => controller.abort();
    }
    setLoading(true);
    setError('');
    fetch(`${base.replace(/\/$/, '')}/api/v1/catalog/`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(`Catalog HTTP ${response.status}`);
        const data = parseCatalog(await response.json());
        setSteps(data.steps);
      })
      .catch((cause) => {
        if (!controller.signal.aborted) {
          console.error('Catalog request failed:', cause);
          setError(messages.error);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [attempt]);

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="dark" />
      <Text style={styles.heading} accessibilityRole="header">{messages.title}</Text>
      {loading ? <ActivityIndicator accessibilityLabel={messages.loading} /> : null}
      {error ? (
        <View style={styles.message}>
          <Text accessibilityRole="alert">{error}</Text>
          <Pressable onPress={() => setAttempt((value) => value + 1)} accessibilityRole="button">
            <Text style={styles.retry}>{messages.retry}</Text>
          </Pressable>
        </View>
      ) : !loading ? (
        <FlatList
          data={steps}
          keyExtractor={(item) => String(item.id)}
          ListEmptyComponent={<Text>{messages.empty}</Text>}
          renderItem={({ item }) => {
            const text = item.translations[language];
            return (
              <View style={styles.step}>
                <Text style={styles.title}>{item.id}. {text.title}</Text>
                {text.fallback ? <Text>{messages.fallback}</Text> : null}
              </View>
            );
          }}
        />
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff', paddingHorizontal: 20 },
  heading: { fontSize: 26, fontWeight: '700', marginVertical: 20, color: '#222' },
  step: { paddingVertical: 16, borderBottomWidth: 1, borderBottomColor: '#ddd' },
  title: { fontSize: 18, color: '#222' },
  message: { gap: 12 },
  retry: { color: '#195c91', fontWeight: '600', paddingVertical: 8 },
});
