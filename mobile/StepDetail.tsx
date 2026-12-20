import { useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import { Image, ImageBackground, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import type { Language, Step } from './catalog';
import BibleSelector from './BibleSelector';
import type { BiblePreference } from './BibleSelector';
import { groupMedia } from './mediaGroups';
import { sectionIcons } from './mediaIcons';
import type { SectionIcon } from './mediaIcons';
import MediaPreview from './MediaPreview';
import { Text } from './ReadableText';
import { theme } from './theme';
import { youtubeVideoId } from './youtubePreview';

const copy = {
  en: {
    home: 'Back to the 77 steps',
    references: 'Bible references',
    questions: 'Questions for reflection',
    jump: 'Go to: {section}',
    fallback: 'English text',
    unavailable: 'This passage is unavailable in this translation.',
    outdated: 'Bible texts are unavailable: the app catalog needs to be refreshed.',
    kjvLoading: 'Loading KJV passages…',
    kjvError: 'KJV passages could not be loaded or are unavailable in your location.',
    showReferences: 'Show all {count} Bible references',
    hideReferences: 'Show fewer Bible references',
    selectBible: 'Change Bible translation',
    settingsError: 'The settings could not be saved or loaded.',
    mediaPrivacy: 'YouTube previews contact YouTube and may share your IP address.',
    website: 'Explore further on\nwalkasjesus.org',
    linkError: 'The link could not be opened.',
    illustrationUnavailable: 'Illustration unavailable',
  },
  nl: {
    home: 'Terug naar de 77 stappen',
    references: 'Bijbelverwijzingen',
    questions: 'Vragen om over na te denken',
    jump: 'Ga naar: {section}',
    fallback: 'Engelstalige tekst',
    unavailable: 'Deze tekst is niet beschikbaar in deze vertaling.',
    outdated: 'Bijbelteksten zijn niet beschikbaar: de appcatalogus moet worden vernieuwd.',
    kjvLoading: 'KJV-teksten laden…',
    kjvError: 'KJV-teksten konden niet worden geladen of zijn niet beschikbaar op jouw locatie.',
    showReferences: 'Toon alle {count} Bijbelverwijzingen',
    hideReferences: 'Toon minder Bijbelverwijzingen',
    selectBible: 'Bijbelvertaling wijzigen',
    settingsError: 'De instellingen konden niet worden opgeslagen of geladen.',
    mediaPrivacy: 'YouTube-voorbeelden maken verbinding met YouTube en kunnen je IP-adres delen.',
    website: 'Onderzoek dieper op\nwandelalsjezus.nl',
    linkError: 'De link kon niet worden geopend.',
    illustrationUnavailable: 'Illustratie niet beschikbaar',
  },
};

type Props = {
  step: Step;
  language: Language;
  bible: BiblePreference;
  bibleCredit: string;
  settingsReady: boolean;
  settingsError: boolean;
  kjvAvailable: boolean | null;
  onChooseBible: (id: BiblePreference) => void;
  kjvPassages: (string | null)[] | null;
  kjvError: boolean;
  fontsLoaded: boolean;
  linkError: boolean;
  onHome: () => void;
  openLink: (url: string) => void;
};

export default function StepDetail({
  step, language, bible, bibleCredit, settingsReady, settingsError, kjvAvailable, onChooseBible,
  kjvPassages, kjvError, fontsLoaded, linkError, onHome, openLink,
}: Props) {
  const t = copy[language];
  const groups = groupMedia(step.media);
  const [expandedReferences, setExpandedReferences] = useState(false);
  const [showBibleSelector, setShowBibleSelector] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);
  const [websiteTextHeight, setWebsiteTextHeight] = useState(48);
  const content = useRef<ComponentRef<typeof ScrollView>>(null);
  const menu = useRef<ComponentRef<typeof ScrollView>>(null);
  const positions = useRef<Record<string, number>>({});
  const pendingJump = useRef<string | null>(null);

  const sections: { id: SectionIcon; label: string }[] = [
    ...(step.references.length ? [{ id: 'references' as const, label: t.references }] : []),
    ...(step.questions.length ? [{ id: 'questions' as const, label: t.questions }] : []),
    ...groups.map(({ type }) => ({ id: type.id, label: type[language] })),
  ];

  function jump(id: string) {
    const position = positions.current[id];
    if (position === undefined) {
      pendingJump.current = id;
      return;
    }
    content.current?.scrollTo({ y: position, animated: true });
  }

  function recordPosition(id: string, position: number) {
    positions.current[id] = position;
    if (pendingJump.current === id) {
      pendingJump.current = null;
      content.current?.scrollTo({ y: position, animated: true });
    }
  }

  return (
    <View style={styles.screen}>
      <View style={styles.toolbar}>
        <Pressable onPress={onHome} accessibilityRole="button" accessibilityLabel={t.home} style={styles.home}>
          <Image source={require('./assets/waj-logo.png')} style={styles.logo} resizeMode="contain" />
        </Pressable>
        <ScrollView
          ref={menu} horizontal showsHorizontalScrollIndicator
          contentContainerStyle={styles.menu}
          onLayout={() => menu.current?.scrollToEnd({ animated: false })}
          onContentSizeChange={() => menu.current?.scrollToEnd({ animated: false })}
        >
          {sections.map((section) => (
            <Pressable key={section.id} onPress={() => jump(section.id)} accessibilityRole="button"
              accessibilityLabel={t.jump.replace('{section}', section.label)} style={styles.menuButton}>
              <Image source={sectionIcons[section.id]} style={styles.menuIcon} accessible={false} resizeMode="contain" />
            </Pressable>
          ))}
        </ScrollView>
      </View>
      <ScrollView ref={content} style={styles.page} contentContainerStyle={styles.content}>
        <View style={styles.titleBox}>
          <Text style={[styles.title, fontsLoaded && styles.titleFont]} accessibilityRole="header">{step.title}</Text>
          {step.fallback ? <Text style={styles.fallback}>{t.fallback}</Text> : null}
        </View>
        <ImageBackground
          source={step.drawing && !imageFailed ? { uri: step.drawing.url } : undefined}
          style={styles.illustration}
          resizeMode="cover"
          onError={() => setImageFailed(true)}
        >
          {step.drawing && imageFailed ? (
            <Text style={styles.imageError}>{t.illustrationUnavailable}</Text>
          ) : null}
        </ImageBackground>

        {step.references.length ? (
          <View style={styles.section} onLayout={(event) => recordPosition('references', event.nativeEvent.layout.y)}>
            <View style={styles.referencesHeading}>
              <Text style={styles.sectionTitle} accessibilityRole="header">{t.references}</Text>
              <Pressable onPress={() => setShowBibleSelector((value) => !value)} accessibilityRole="button"
                accessibilityLabel={t.selectBible} accessibilityState={{ expanded: showBibleSelector }}
                style={styles.bibleButton}>
                <Image source={sectionIcons.references} style={styles.sectionIcon} accessible={false} resizeMode="contain" />
              </Pressable>
            </View>
            <Text style={styles.bibleCredit}>{bibleCredit}</Text>
            {showBibleSelector ? (
              <View>
                <BibleSelector bible={bible} language={language} settingsReady={settingsReady}
                  kjvAvailable={kjvAvailable} onChoose={onChooseBible} />
                {settingsError ? <Text accessibilityRole="alert" style={styles.error}>{t.settingsError}</Text> : null}
              </View>
            ) : null}
            {step.references.slice(0, expandedReferences ? undefined : 5).map((reference, index) => (
              <View key={`${reference.kind}-${index}`} style={styles.passage}>
                <Text style={styles.sectionTitle}>{reference.text}{reference.fallback ? ` (${t.fallback})` : ''}</Text>
                <Text style={styles.bodyText}>
                  {bible === 'kjv' ? (
                    kjvError ? t.kjvError : !kjvPassages ? t.kjvLoading :
                      kjvPassages[index] || t.unavailable
                  ) : reference.passages ? reference.passages[bible] || t.unavailable : t.outdated}
                </Text>
              </View>
            ))}
            {step.references.length > 5 ? (
              <Pressable onPress={() => setExpandedReferences((value) => !value)} accessibilityRole="button"
                accessibilityState={{ expanded: expandedReferences }} style={styles.link}>
                <Text style={styles.linkText}>{expandedReferences ? t.hideReferences :
                  t.showReferences.replace('{count}', String(step.references.length))}</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
        {step.questions.length ? (
          <View style={styles.section} onLayout={(event) => recordPosition('questions', event.nativeEvent.layout.y)}>
            <Text style={styles.sectionTitle} accessibilityRole="header">{t.questions}</Text>
            {step.questions.map((question, index) => (
              <Text key={index} style={styles.bodyText}>
                • {question.text}{question.fallback ? ` (${t.fallback})` : ''}
              </Text>
            ))}
          </View>
        ) : null}
        {groups.map(({ type, items }) => (
          <View key={type.id} style={styles.section}
            onLayout={(event) => recordPosition(type.id, event.nativeEvent.layout.y)}>
            <View style={styles.mediaHeading}>
              <Image source={sectionIcons[type.id]} style={styles.sectionIcon} accessible={false} resizeMode="contain" />
              <Text style={styles.sectionTitle} accessibilityRole="header">{type[language]}</Text>
            </View>
            {items.map((item, index) => (
              <MediaPreview key={`${item.url}-${index}`} {...item} language={language} openLink={openLink} />
            ))}
          </View>
        ))}
        <Pressable onPress={() => openLink(step.url)} accessibilityRole="link"
          accessibilityLabel={`${t.website.replace('\n', ' ')} ↗`} style={styles.websiteLink}>
          <Image source={require('./assets/waj-logo.png')}
            style={{ width: websiteTextHeight, height: websiteTextHeight }} resizeMode="contain" accessible={false} />
          <Text style={[styles.websiteText, fontsLoaded && styles.websiteFont]}
            onLayout={(event) => setWebsiteTextHeight(event.nativeEvent.layout.height)}>{t.website} ↗</Text>
        </Pressable>
        {linkError ? <Text accessibilityRole="alert" style={styles.error}>{t.linkError}</Text> : null}
        {step.media.some((item) => youtubeVideoId(item.url)) ? <Text style={styles.privacy}>{t.mediaPrivacy}</Text> : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  toolbar: { flexDirection: 'row', alignItems: 'center', backgroundColor: theme.charcoal, minHeight: 56, paddingHorizontal: 8 },
  home: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  logo: { width: 36, height: 36 },
  menu: { flexDirection: 'row-reverse', alignItems: 'center', flexGrow: 1 },
  menuButton: { width: 44, height: 48, alignItems: 'center', justifyContent: 'center' },
  menuIcon: { width: 32, height: 32 },
  page: { flex: 1, backgroundColor: theme.background },
  content: { padding: 18, paddingBottom: 36, width: '100%', maxWidth: 850, alignSelf: 'center', gap: 18 },
  illustration: { width: '100%', maxWidth: 450, aspectRatio: 620 / 877, alignSelf: 'center', justifyContent: 'center',
    backgroundColor: theme.charcoal, borderRadius: 10, overflow: 'hidden' },
  titleBox: { width: '100%', maxWidth: 450, alignSelf: 'center', padding: 10, borderRadius: 5, backgroundColor: 'rgba(255,255,255,0.8)' },
  title: { color: theme.heading, fontSize: 16.5, fontWeight: '600', lineHeight: 22.5, textAlign: 'center', fontFamily: 'serif' },
  titleFont: { fontFamily: 'Kalam', fontSize: 22.5, fontWeight: '400', lineHeight: 30 },
  fallback: { color: theme.muted, fontSize: 13, textAlign: 'center' },
  imageError: { position: 'absolute', bottom: 0, right: 0, color: theme.surface, backgroundColor: theme.charcoal, padding: 6 },
  section: { backgroundColor: theme.surface, borderRadius: 10, padding: 16, gap: 10 },
  sectionTitle: { color: theme.heading, fontSize: 16, fontWeight: '700' },
  referencesHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  bibleButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  mediaHeading: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sectionIcon: { width: 32, height: 32 },
  bibleCredit: { color: theme.muted, fontSize: 13, lineHeight: 19 },
  passage: { gap: 5, paddingVertical: 6 },
  bodyText: { color: theme.ink, fontSize: 15, lineHeight: 23 },
  link: { minHeight: 44, justifyContent: 'center' },
  linkText: { color: theme.goldDark, fontSize: 15, fontWeight: '600', textDecorationLine: 'underline' },
  websiteLink: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 2 },
  websiteText: { color: theme.goldDark, fontSize: 18, textAlign: 'left', flexShrink: 1 },
  websiteFont: { fontFamily: 'Kalam', fontSize: 24, fontWeight: '400' },
  privacy: { color: theme.muted, fontSize: 12, lineHeight: 18 },
  error: { color: theme.error, lineHeight: 21 },
});
