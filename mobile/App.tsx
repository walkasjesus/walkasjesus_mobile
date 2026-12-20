import { useEffect, useState } from 'react';
import { ActivityIndicator, AppState, BackHandler, FlatList, ImageBackground, Linking, Platform, Pressable, SafeAreaView, StyleSheet, View } from 'react-native';
import { useFonts } from 'expo-font';
import * as SecureStore from 'expo-secure-store';
import { StatusBar } from 'expo-status-bar';
import AccountPanel from './AccountPanel';
import BibleSelector, { bibleChoices, bibleNames } from './BibleSelector';
import type { BiblePreference } from './BibleSelector';
import StepDetail from './StepDetail';
import { ReadableFontContext, Text, TextInput } from './ReadableText';
import { Language, parseLocalizedCatalog, searchSteps, Step } from './catalog';
import fontLicense from './assets/GreatVibes-license.json';
import kalamLicense from './assets/Kalam-license.json';
import dyslexicLicense from './assets/OpenDyslexic-license.json';
import { theme } from './theme';
import { parseKjvAvailability, parseKjvPassages } from './kjv';

const phoneLanguage: Language = Intl.DateTimeFormat().resolvedOptions().locale.toLowerCase().startsWith('nl') ? 'nl' : 'en';
const translations = {
  en: {
    title: 'Walk as Jesus',
    tagline: 'LEARN IT  ·  LIVE IT  ·  GIVE IT',
    heading: 'The 77 steps',
    scripture: '1 JOHN 2:6',
    scriptureText: 'He that saith he abideth in him ought himself also to walk even as he walked.',
    scriptureSource: 'American Standard Version (1901)',
    intro: 'Discover the steps of Jesus and prepare to walk them together.',
    loading: 'Loading steps…',
    error: 'Could not load the steps. Make sure the development backend is running and try again.',
    configuration: 'Set EXPO_PUBLIC_API_URL to the development backend URL.',
    retry: 'Try again',
    fallback: 'English text',
    empty: 'No steps available.',
    search: 'Search step titles',
    noResults: 'No steps match your search.',
    illustrationUnavailable: 'Illustration unavailable',
    bibleTranslation: 'Bible translation',
    openBibleCredit: 'OpenVertaling and OpenVertaling Paraphrase: CC0 1.0, public domain.',
    openBibleLicense: 'OpenVertaling license and source',
    asvCredit: 'American Standard Version (1901): public domain.',
    svCredit: 'Statenvertaling: public domain; source: The Unbound Bible.',
    kjvCredit: 'King James Version: UK Crown rights apply; verify rights for this edition before release.',
    mediaPrivacy: 'YouTube previews contact YouTube and may share your IP address.',
    linkError: 'The link could not be opened.',
    expand: 'Open step',
    licenses: 'Licenses and credits',
    hideLicenses: 'Hide licenses and credits',
    illustrator: 'Illustrations: Jenske Visser',
    fontLicense: 'Great Vibes font license',
    kalamLicense: 'Kalam font license',
    showFontLicenses: 'Show font licenses',
    hideFontLicenses: 'Hide font licenses',
    fontError: 'The brand font could not be loaded.',
    settings: 'Settings',
    hideSettings: 'Close settings',
    language: 'Language',
    typeface: 'Typeface',
    systemFont: 'System font',
    dyslexicFont: 'OpenDyslexic',
    dyslexicCredit: 'OpenDyslexic by Abbie Gonzalez, SIL Open Font License 1.1.',
    dyslexicLicense: 'OpenDyslexic license',
    settingsError: 'The settings could not be saved or loaded.',
    dyslexicError: 'OpenDyslexic could not be loaded.',
  },
  nl: {
    title: 'Wandel als Jezus',
    tagline: "LEER 'T  ·  LEEF 'T  ·  GEEF 'T",
    heading: 'De 77 stappen',
    scripture: '1 JOHANNES 2:6',
    scriptureText: 'Die zegt, dat hij in Hem blijft, die moet ook zelf zo wandelen, zoals Hij gewandeld heeft.',
    scriptureSource: 'OpenVertaling',
    intro: 'Ontdek de stappen van Jezus en bereid je voor om ze samen te zetten.',
    loading: 'Stappen laden…',
    error: 'De stappen konden niet worden geladen. Controleer of de ontwikkelbackend draait en probeer opnieuw.',
    configuration: 'Stel EXPO_PUBLIC_API_URL in op het adres van de ontwikkelbackend.',
    retry: 'Opnieuw proberen',
    fallback: 'Engelstalige tekst',
    empty: 'Geen stappen beschikbaar.',
    search: 'Zoek op staptitel',
    noResults: 'Geen stappen gevonden voor je zoekopdracht.',
    illustrationUnavailable: 'Illustratie niet beschikbaar',
    bibleTranslation: 'Bijbelvertaling',
    openBibleCredit: 'OpenVertaling en OpenVertaling Parafrase: CC0 1.0, publiek domein.',
    openBibleLicense: 'Licentie en bron OpenVertaling',
    asvCredit: 'American Standard Version (1901): publiek domein.',
    svCredit: 'Statenvertaling: publiek domein; bron: The Unbound Bible.',
    kjvCredit: 'King James Version: in het VK gelden Crown-rechten; controleer de rechten van deze editie vóór publicatie.',
    mediaPrivacy: 'YouTube-voorbeelden maken verbinding met YouTube en kunnen je IP-adres delen.',
    linkError: 'De link kon niet worden geopend.',
    expand: 'Open stap',
    licenses: 'Licenties en bronvermeldingen',
    hideLicenses: 'Verberg licenties en bronvermeldingen',
    illustrator: 'Illustraties: Jenske Visser',
    fontLicense: 'Licentie lettertype Great Vibes',
    kalamLicense: 'Licentie lettertype Kalam',
    showFontLicenses: 'Bekijk lettertypelicenties',
    hideFontLicenses: 'Verberg lettertypelicenties',
    fontError: 'Het merklettertype kon niet worden geladen.',
    settings: 'Instellingen',
    hideSettings: 'Sluit instellingen',
    language: 'Taal',
    typeface: 'Lettertype',
    systemFont: 'Systeemlettertype',
    dyslexicFont: 'OpenDyslexic',
    dyslexicCredit: 'OpenDyslexic door Abbie Gonzalez, SIL Open Font License 1.1.',
    dyslexicLicense: 'Licentie OpenDyslexic',
    settingsError: 'De instellingen konden niet worden opgeslagen of geladen.',
    dyslexicError: 'OpenDyslexic kon niet worden geladen.',
  },
};

async function readSetting(key: string): Promise<string | null> {
  return Platform.OS === 'web' ? localStorage.getItem(key) : SecureStore.getItemAsync(key);
}

async function writeSetting(key: string, value: string): Promise<void> {
  if (Platform.OS === 'web') localStorage.setItem(key, value);
  else await SecureStore.setItemAsync(key, value);
}

function historyStep(state: unknown): number | null {
  if (!state || typeof state !== 'object' || !('walkAsJesusStep' in state)) return null;
  const id = state.walkAsJesusStep;
  return typeof id === 'number' && Number.isInteger(id) && id >= 1 && id <= 77 ? id : null;
}

export default function App() {
  const [fontsLoaded, fontError] = useFonts({
    GreatVibes: require('./assets/GreatVibes-Regular.ttf'),
    Kalam: require('./assets/Kalam-Regular.ttf'),
  });
  const [dyslexicLoaded, dyslexicError] = useFonts({ OpenDyslexic: require('./assets/OpenDyslexic-Regular.otf') });
  const [language, setLanguage] = useState<Language>(phoneLanguage);
  const messages = translations[language];
  const [localizedSteps, setLocalizedSteps] = useState<Record<Language, Step[]>>({ en: [], nl: [] });
  const steps = localizedSteps[language];
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<'' | 'error' | 'configuration'>('');
  const [linkError, setLinkError] = useState(false);
  const [selected, setSelected] = useState<number | null>(
    () => Platform.OS === 'web' ? historyStep(window.history.state) : null,
  );
  const [selectedSnapshot, setSelectedSnapshot] = useState<Record<Language, Step> | null>(null);
  const selectedStep = selectedSnapshot?.[language] ?? steps.find((step) => step.id === selected);
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState('');
  const [failedImages, setFailedImages] = useState<number[]>([]);
  const [showLicenses, setShowLicenses] = useState(false);
  const [showFontLicenses, setShowFontLicenses] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [useDyslexic, setUseDyslexic] = useState(false);
  const [bible, setBible] = useState<BiblePreference>(phoneLanguage === 'nl' ? 'openvertaling' : 'asv');
  const [foreground, setForeground] = useState(AppState.currentState === 'active');
  const [kjvAvailable, setKjvAvailable] = useState<boolean | null>(null);
  const [kjvPassages, setKjvPassages] = useState<{ stepId: number; passages: (string | null)[] } | null>(null);
  const [kjvPassagesError, setKjvPassagesError] = useState(false);
  const [settingsReady, setSettingsReady] = useState(false);
  const [settingsError, setSettingsError] = useState(false);

  useEffect(() => {
    if (fontError) console.error('Brand or title font failed to load:', fontError);
  }, [fontError]);

  useEffect(() => {
    if (dyslexicError) console.error('OpenDyslexic font failed to load:', dyslexicError);
  }, [dyslexicError]);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const [value, storedBible, storedLanguage] = await Promise.all([
          readSetting('walkasjesus-font'), readSetting('walkasjesus-bible'), readSetting('walkasjesus-language'),
        ]);
        if (value !== null && value !== 'system' && value !== 'dyslexic') {
          throw new Error('Invalid font setting');
        }
        const chosenBible = bibleChoices.find((id) => id === storedBible);
        if (storedBible !== null && !chosenBible) throw new Error('Invalid Bible setting');
        if (storedLanguage !== null && storedLanguage !== 'en' && storedLanguage !== 'nl') {
          throw new Error('Invalid language setting');
        }
        if (active) {
          setUseDyslexic(value === 'dyslexic');
          if (chosenBible) setBible(chosenBible);
          else if (storedLanguage) setBible(storedLanguage === 'nl' ? 'openvertaling' : 'asv');
          if (storedLanguage) setLanguage(storedLanguage);
        }
      } catch (cause) {
        console.error('Could not load settings:', cause);
        if (active) setSettingsError(true);
      } finally {
        if (active) setSettingsReady(true);
      }
    }
    load();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => setForeground(state === 'active'));
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if ((selected === null && !selectedSnapshot) || Platform.OS !== 'android') return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      setSelected(null);
      setSelectedSnapshot(null);
      setLinkError(false);
      return true;
    });
    return () => subscription.remove();
  }, [selected, selectedSnapshot]);

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const handleBack = (event: PopStateEvent) => {
      setSelected(historyStep(event.state));
      setSelectedSnapshot(null);
      setLinkError(false);
    };
    window.addEventListener('popstate', handleBack);
    return () => window.removeEventListener('popstate', handleBack);
  }, []);

  useEffect(() => {
    if (!foreground) {
      setKjvAvailable(null);
      return;
    }
    const controller = new AbortController();
    const base = process.env.EXPO_PUBLIC_API_URL;
    if (!base) {
      setKjvAvailable(false);
      return () => controller.abort();
    }
    setKjvAvailable(null);
    fetch(`${base.replace(/\/$/, '')}/api/v1/bible/kjv/availability/`, { signal: controller.signal, cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) throw new Error(`KJV availability HTTP ${response.status}`);
        return parseKjvAvailability(await response.json());
      })
      .then(setKjvAvailable)
      .catch((cause) => {
        if (!controller.signal.aborted) {
          console.warn('KJV availability check failed:', cause);
          setKjvAvailable(false);
        }
      });
    return () => controller.abort();
  }, [foreground, showSettings]);

  useEffect(() => {
    setKjvPassages(null);
    setKjvPassagesError(false);
    const controller = new AbortController();
    const step = steps.find((item) => item.id === selected);
    if (!foreground || bible !== 'kjv' || !step || selectedSnapshot) return () => controller.abort();
    const base = process.env.EXPO_PUBLIC_API_URL;
    if (!base) {
      setKjvPassagesError(true);
      return () => controller.abort();
    }
    fetch(`${base.replace(/\/$/, '')}/api/v1/bible/kjv/steps/${step.id}/`,
      { signal: controller.signal, cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) throw new Error(`KJV passages HTTP ${response.status}`);
        return parseKjvPassages(await response.json(), step.references.length);
      })
      .then((passages) => { if (!controller.signal.aborted) setKjvPassages({ stepId: step.id, passages }); })
      .catch((cause) => {
        if (!controller.signal.aborted) {
          console.warn('KJV passage request failed:', cause);
          setKjvPassagesError(true);
        }
      });
    return () => controller.abort();
  }, [bible, selected, selectedSnapshot, steps, foreground]);

  useEffect(() => {
    const controller = new AbortController();
    const base = process.env.EXPO_PUBLIC_API_URL;
    if (!base) {
      setError('configuration');
      return () => controller.abort();
    }
    setLoading(true);
    setError('');
    fetch(`${base.replace(/\/$/, '')}/api/v1/catalog/`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(`Catalog HTTP ${response.status}`);
        const catalog: unknown = await response.json();
        setLocalizedSteps(parseLocalizedCatalog(catalog));
      })
      .catch((cause) => {
        if (!controller.signal.aborted) {
          console.error('Catalog request failed:', cause);
          setError('error');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [attempt]);

  async function openLink(url: string) {
    setLinkError(false);
    try {
      await Linking.openURL(url);
    } catch {
      setLinkError(true);
    }
  }

  async function chooseFont(dyslexic: boolean) {
    setSettingsError(false);
    try {
      await writeSetting('walkasjesus-font', dyslexic ? 'dyslexic' : 'system');
      setUseDyslexic(dyslexic);
    } catch (cause) {
      console.error('Could not save font setting:', cause);
      setSettingsError(true);
    }
  }

  async function chooseBible(id: BiblePreference) {
    setSettingsError(false);
    try {
      await writeSetting('walkasjesus-bible', id);
      setBible(id);
    } catch (cause) {
      console.error('Could not save Bible setting:', cause);
      setSettingsError(true);
    }
  }

  async function chooseLanguage(value: Language) {
    setSettingsError(false);
    try {
      await writeSetting('walkasjesus-language', value);
      setLanguage(value);
    } catch (cause) {
      console.error('Could not save language setting:', cause);
      setSettingsError(true);
    }
  }

  function openStep(id: number) {
    if (Platform.OS === 'web') {
      window.history.pushState({ ...window.history.state, walkAsJesusStep: id }, '');
    }
    setLinkError(false);
    setSelected(id);
  }

  function openSnapshot(step: Record<Language, Step>) {
    if (Platform.OS === 'web') {
      window.history.pushState({ ...window.history.state, walkAsJesusGroupStep: true }, '');
    }
    setLinkError(false);
    setSelectedSnapshot(step);
  }

  function goHome() {
    if (Platform.OS === 'web' && (historyStep(window.history.state) !== null || selectedSnapshot)) {
      window.history.back();
    } else {
      setLinkError(false);
      setSelected(null);
      setSelectedSnapshot(null);
    }
  }

  const link = (label: string, url: string) => (
    <Pressable onPress={() => openLink(url)} accessibilityRole="link" style={styles.link}>
      <Text style={styles.linkText}>{label} ↗</Text>
    </Pressable>
  );

  const bibleCredits: Record<BiblePreference, string> = {
    openvertaling: messages.openBibleCredit,
    'openvertaling-parafrase': messages.openBibleCredit,
    statenvertaling: messages.svCredit,
    asv: messages.asvCredit,
    kjv: messages.kjvCredit,
  };

  return (
    <ReadableFontContext.Provider value={useDyslexic && dyslexicLoaded}>
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="light" />
      <View style={[styles.brand, selectedStep && styles.hidden]}>
        <Text brand style={[styles.brandTitle, fontsLoaded && styles.brandFont]} accessibilityRole="header">{messages.title}</Text>
        <Text style={styles.tagline}>{messages.tagline}</Text>
        {fontError ? <Text accessibilityRole="alert" style={styles.fontError}>{messages.fontError}</Text> : null}
      </View>
      <FlatList
        style={[styles.page, selectedStep && styles.hidden]}
        contentContainerStyle={styles.content}
        data={error ? [] : searchSteps(steps, query)}
        extraData={{ selected, failedImages }}
        keyExtractor={(item) => String(item.id)}
        ListHeaderComponent={(
          <View style={styles.header}>
            <AccountPanel language={language} steps={steps} onOpenSnapshot={openSnapshot} />
            <View style={styles.toolbar}>
              <Pressable onPress={() => setShowSettings((value) => !value)} accessibilityRole="button"
                accessibilityLabel={showSettings ? messages.hideSettings : messages.settings}
                accessibilityState={{ expanded: showSettings }} style={styles.iconButton}>
                <View style={styles.settingsIcon}><Text brand style={styles.settingsGlyph} accessible={false} allowFontScaling={false}>{'\u2699'}</Text></View>
              </Pressable>
              <Pressable onPress={() => setShowLicenses((value) => !value)} accessibilityRole="button"
                accessibilityLabel={showLicenses ? messages.hideLicenses : messages.licenses}
                accessibilityState={{ expanded: showLicenses }} style={styles.iconButton}>
                <View style={styles.infoIcon}><Text brand style={styles.infoIconText} accessible={false} allowFontScaling={false}>i</Text></View>
              </Pressable>
            </View>
            {showSettings ? (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>{messages.language}</Text>
                {(['en', 'nl'] as const).map((choice) => (
                  <Pressable key={choice} onPress={() => chooseLanguage(choice)} accessibilityRole="radio"
                    aria-checked={language === choice} accessibilityLabel={choice === 'en' ? 'English' : 'Nederlands'}
                    disabled={!settingsReady} accessibilityState={{ checked: language === choice, disabled: !settingsReady }}
                    style={styles.link}>
                    <Text style={styles.linkText}>{language === choice ? '● ' : '○ '}{choice === 'en' ? 'English' : 'Nederlands'}</Text>
                  </Pressable>
                ))}
                <Text style={styles.sectionTitle}>{messages.typeface}</Text>
                {[false, true].map((choice) => (
                  <Pressable key={String(choice)} onPress={() => chooseFont(choice)} accessibilityRole="radio"
                    aria-checked={useDyslexic === choice}
                    accessibilityLabel={choice ? messages.dyslexicFont : messages.systemFont}
                    disabled={!settingsReady || (choice && !dyslexicLoaded)}
                    accessibilityState={{ checked: useDyslexic === choice, disabled: !settingsReady || (choice && !dyslexicLoaded) }}
                    style={styles.link}>
                    <Text style={styles.linkText}>{useDyslexic === choice ? '● ' : '○ '}{choice ? messages.dyslexicFont : messages.systemFont}</Text>
                  </Pressable>
                ))}
                <Text style={styles.sectionTitle}>{messages.bibleTranslation}</Text>
                <BibleSelector bible={bible} language={language} settingsReady={settingsReady}
                  kjvAvailable={kjvAvailable} onChoose={chooseBible} />
                {settingsError ? <Text accessibilityRole="alert" style={styles.noticeText}>{messages.settingsError}</Text> : null}
                {dyslexicError ? <Text accessibilityRole="alert" style={styles.noticeText}>{messages.dyslexicError}</Text> : null}
              </View>
            ) : null}
            {showLicenses ? (
              <View style={styles.section}>
                <Text style={styles.bodyText}>
                  {messages.illustrator} ·{' '}
                  <Text accessibilityRole="link" onPress={() => openLink('https://jenske.nl/')} style={styles.linkText}>jenske.nl</Text>
                </Text>
                <Text style={styles.bodyText}>{messages.mediaPrivacy}</Text>
                <Text style={styles.bodyText}>{messages.openBibleCredit}</Text>
                {link(messages.openBibleLicense, 'https://openvertaling.nl/')}
                <Text style={styles.bodyText}>{messages.svCredit}</Text>
                <Text style={styles.bodyText}>{messages.asvCredit}</Text>
                <Text style={styles.bodyText}>{messages.kjvCredit}</Text>
                <Text style={styles.bodyText}>{messages.dyslexicCredit}</Text>
                {link(messages.dyslexicLicense, 'https://openfontlicense.org/open-font-license-official-text/')}
                <Pressable onPress={() => setShowFontLicenses((value) => !value)} accessibilityRole="button"
                  accessibilityState={{ expanded: showFontLicenses }} style={styles.link}>
                  <Text style={styles.linkText}>{showFontLicenses ? messages.hideFontLicenses : messages.showFontLicenses}</Text>
                </Pressable>
                {showFontLicenses ? (
                  <View style={styles.section}>
                    <Text style={styles.sectionTitle}>{messages.dyslexicLicense}</Text>
                    <Text style={styles.bodyText}>{dyslexicLicense.text}</Text>
                    <Text style={styles.sectionTitle}>{messages.fontLicense}</Text>
                    <Text style={styles.bodyText}>{fontLicense.text}</Text>
                    <Text style={styles.sectionTitle}>{messages.kalamLicense}</Text>
                    <Text style={styles.bodyText}>{kalamLicense.text}</Text>
                  </View>
                ) : null}
                {linkError ? <Text accessibilityRole="alert" style={styles.noticeText}>{messages.linkError}</Text> : null}
              </View>
            ) : null}
            <View style={styles.intro}>
              <Text style={styles.eyebrow}>{messages.scripture}</Text>
              <Text style={styles.scriptureText}>{messages.scriptureText}</Text>
              {language !== 'nl' ? <Text style={styles.scriptureSource}>{messages.scriptureSource}</Text> : null}
              <Text style={styles.heading} accessibilityRole="header">{messages.heading}</Text>
              <Text style={styles.introText}>{messages.intro}</Text>
            </View>
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder={messages.search}
              accessibilityLabel={messages.search}
              placeholderTextColor={theme.muted}
              style={styles.search}
            />
            {loading ? <ActivityIndicator accessibilityLabel={messages.loading} color={theme.goldDark} /> : null}
            {error ? (
              <View style={styles.notice}>
                <Text accessibilityRole="alert" style={styles.noticeText}>{messages[error]}</Text>
                <Pressable onPress={() => setAttempt((value) => value + 1)} accessibilityRole="button">
                  <Text style={styles.retry}>{messages.retry}</Text>
                </Pressable>
              </View>
            ) : null}
          </View>
        )}
        ListEmptyComponent={!loading && !error ? (
          <Text style={styles.introText}>{query.trim() ? messages.noResults : messages.empty}</Text>
        ) : undefined}
        renderItem={({ item }) => (
            <View style={styles.card}>
              <Pressable
                onPress={() => openStep(item.id)}
                accessibilityRole="button"
                accessibilityLabel={`${messages.expand} ${item.id}: ${item.title}`}
                style={({ pressed }) => [pressed && styles.pressed]}
              >
                <ImageBackground
                  source={item.drawing && !failedImages.includes(item.id) ? { uri: item.drawing.url } : undefined}
                  style={styles.cardImage}
                  imageStyle={styles.cardImageContent}
                  resizeMode="cover"
                  onError={() => setFailedImages((ids) => ids.includes(item.id) ? ids : [...ids, item.id])}
                >
                  <View style={styles.cardHeader}>
                    <View style={styles.cardTitleWrap}>
                      <Text style={[styles.cardTitle, fontsLoaded && styles.cardTitleFont]}>{item.title}</Text>
                      {item.fallback ? <Text style={styles.fallback}>{messages.fallback}</Text> : null}
                    </View>
                  </View>
                  <View style={[styles.badge, styles.number]}><Text brand style={styles.badgeText}>{item.id}</Text></View>
                  <View style={[styles.badge, styles.chevron]}><Text brand style={styles.plusText}>+</Text></View>
                  {item.drawing && failedImages.includes(item.id) ? (
                    <Text style={styles.credit}>{messages.illustrationUnavailable}</Text>
                  ) : null}
                </ImageBackground>
              </Pressable>
            </View>
        )}
      />
      {selectedStep ? (
        <StepDetail key={selectedStep.id} step={selectedStep} language={language} bible={bible}
          bibleCredit={`${bibleNames[bible]} — ${bibleCredits[bible]}`}
          fontsLoaded={fontsLoaded} linkError={linkError} onHome={goHome} openLink={openLink}
          settingsReady={settingsReady} settingsError={settingsError} onChooseBible={chooseBible}
          kjvAvailable={selectedSnapshot ? false : kjvAvailable}
          kjvError={kjvPassagesError || !!selectedSnapshot}
          kjvPassages={foreground && !selectedSnapshot && kjvPassages?.stepId === selectedStep.id ? kjvPassages.passages : null} />
      ) : null}
    </SafeAreaView>
    </ReadableFontContext.Provider>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: theme.charcoal },
  brand: { backgroundColor: theme.charcoal, paddingHorizontal: 20, paddingVertical: 18, alignItems: 'center' },
  brandTitle: { color: theme.surface, fontSize: 26, fontWeight: '700' },
  brandFont: { fontFamily: 'GreatVibes', fontSize: 36, fontWeight: '400' },
  fontError: { color: theme.surface, marginTop: 6 },
  tagline: { color: theme.gold, fontSize: 11, letterSpacing: 1.5, marginTop: 4, textAlign: 'center' },
  page: { flex: 1, backgroundColor: theme.background },
  hidden: { display: 'none' },
  content: { padding: 18, paddingBottom: 36, width: '100%', maxWidth: 850, alignSelf: 'center' },
  header: { gap: 18, marginBottom: 16 },
  toolbar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  iconButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  settingsIcon: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },
  settingsGlyph: { color: theme.goldDark, fontSize: 48, lineHeight: 52, textAlign: 'center' },
  infoIcon: { width: 28, height: 28, borderRadius: 14, borderWidth: 2, borderColor: theme.goldDark, alignItems: 'center', justifyContent: 'center' },
  infoIconText: { color: theme.goldDark, fontSize: 20, fontWeight: '700', lineHeight: 24, textAlign: 'center' },
  intro: { alignItems: 'center', paddingHorizontal: 8, paddingTop: 14, gap: 7 },
  eyebrow: { color: theme.goldDark, fontSize: 12, fontWeight: '700', letterSpacing: 2 },
  scriptureText: { color: theme.heading, fontSize: 18, lineHeight: 26, textAlign: 'center' },
  scriptureSource: { color: theme.muted, fontSize: 12, textAlign: 'center' },
  heading: { color: theme.heading, fontSize: 26, fontWeight: '700', textAlign: 'center' },
  introText: { color: theme.muted, fontSize: 16, lineHeight: 24, textAlign: 'center' },
  search: { backgroundColor: theme.surface, borderColor: theme.line, borderWidth: 1, borderRadius: 8, padding: 14, color: theme.ink, fontSize: 16 },
  notice: { backgroundColor: theme.softGold, borderColor: theme.line, borderWidth: 1, borderRadius: 8, padding: 14 },
  noticeText: { color: theme.error, lineHeight: 21 },
  retry: { color: theme.goldDark, fontWeight: '700', paddingVertical: 10 },
  card: { width: '100%', maxWidth: 450, alignSelf: 'center', backgroundColor: theme.surface, borderRadius: 10, borderColor: theme.line, borderWidth: 1, marginBottom: 14, overflow: 'hidden' },
  cardImage: { width: '100%', aspectRatio: 620 / 877, justifyContent: 'center', backgroundColor: theme.charcoal },
  cardImageContent: { opacity: 1 },
  cardHeader: { alignItems: 'stretch', padding: 24 },
  badge: { position: 'absolute', top: 16, width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.8)', alignItems: 'center', justifyContent: 'center' },
  number: { left: 16 },
  badgeText: { color: theme.heading, fontSize: 20, fontWeight: '700', textAlign: 'center' },
  cardTitleWrap: { backgroundColor: 'rgba(255,255,255,0.8)', borderRadius: 5, padding: 10 },
  cardTitle: { color: theme.heading, fontSize: 16.5, fontWeight: '600', lineHeight: 22.5, textAlign: 'center', fontFamily: 'serif' },
  cardTitleFont: { fontFamily: 'Kalam', fontSize: 22.5, fontWeight: '400', lineHeight: 30 },
  fallback: { color: theme.muted, fontSize: 13, textAlign: 'center' },
  chevron: { right: 16 },
  plusText: { color: theme.heading, fontSize: 26, textAlign: 'center' },
  credit: { position: 'absolute', bottom: 0, right: 0, color: theme.surface, backgroundColor: theme.charcoal, paddingHorizontal: 7, paddingVertical: 3, fontSize: 12 },
  pressed: { opacity: 0.7 },
  section: { gap: 7 },
  sectionTitle: { color: theme.heading, fontSize: 16, fontWeight: '700' },
  bodyText: { color: theme.ink, fontSize: 15, lineHeight: 23 },
  link: { minHeight: 36, justifyContent: 'center' },
  linkText: { color: theme.goldDark, fontSize: 15, fontWeight: '600', textDecorationLine: 'underline' },
});
