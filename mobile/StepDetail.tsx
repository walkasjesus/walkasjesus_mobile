import { useEffect, useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import { FlatList, Image, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { groupReferences } from './catalog';
import { boundedScrollPosition } from './scrollPosition';
import type { Language, Step } from './catalog';
import BibleSelector from './BibleSelector';
import type { BiblePreference } from './BibleSelector';
import { groupMedia } from './mediaGroups';
import { sectionIcons } from './mediaIcons';
import type { SectionIcon } from './mediaIcons';
import MediaPreview from './MediaPreview';
import PreparationPanel from './PreparationPanel';
import MediaDiscussion from './MediaDiscussion';
import GroupStepMedia from './GroupStepMedia';
import GroupIcon from './GroupIcon';
import { getProgress, setProgress as saveProgress } from './mediaInteractions';
import type { InteractionContext, Progress } from './mediaInteractions';
import type { GroupDrawing } from './groups';
import FeedbackDialog from './FeedbackDialog';
import FittedText from './FittedText';
import { fitTextScale } from './fitText';
import { interactionStyles } from './interactionStyles';
import CompletionControls from './CompletionControls';
import { Text } from './ReadableText';
import { theme } from './theme';
import { youtubeVideoId } from './youtubePreview';
import { useNotificationSettings } from './notifications';
import QuestionProposals from './QuestionProposals';
import GroupQuestions from './GroupQuestions';
import SongPreview, { StepSongsHeader, useStepSongs } from './SongPreview';
import { GuestSpotifyPermission } from './SongSettings';
import { linkDetails } from './linkPreviewData';
import { useOffline } from './useOffline';

const copy = {
  en: {
    home: 'Back to the 77 steps',
    references: 'Bible references',
    questions: 'Questions for reflection',
    groupMedia: 'Group media',
    preparation: 'Private preparation',
    jump: 'Go to: {section}',
    fallback: 'English text',
    unavailable: 'This passage is unavailable in this translation.',
    outdated: 'Bible texts are unavailable: the app catalog needs to be refreshed.',
    kjvLoading: 'Loading KJV passages…',
    kjvError: 'KJV passages could not be loaded or are unavailable in your location.',
    referenceGroups: { direct: 'Direct Bible references', indirect: 'Indirect Bible references',
      otlaw: 'Old Testament law', example: 'Examples', wisdom: 'Wisdom',
      duplicate: 'Parallel references', study: 'Further study', other: 'Other references' },
    selectBible: 'Change Bible translation',
    settingsError: 'The settings could not be saved or loaded.',
    mediaPrivacy: 'YouTube previews contact YouTube and may share your IP address.',
    website: 'Explore this step further\non walkasjesus.org',
    linkError: 'The link could not be opened.',
    illustrationUnavailable: 'Illustration unavailable',
    progressLoading: 'Loading your progress…',
    progressError: 'Your progress could not be loaded or saved. Please try again.',
    retry: 'Try again', viewed: 'Viewed', listened: 'Listened', read: 'Read', skipped: 'Skipped',
    allViewed: 'All viewed', allListened: 'All listened', allSkipped: 'All skipped',
    unavailableInteraction: 'Interactions are unavailable for this older media item.',
    pending: '{count} remaining',
    unreadMessages: '{count} unread messages',
    unreadMessage: '1 unread message',
  },
  nl: {
    home: 'Terug naar de 77 stappen',
    references: 'Bijbelverwijzingen',
    questions: 'Vragen om over na te denken',
    groupMedia: 'Media van de groep',
    preparation: 'Privé notities bij deze stap',
    jump: 'Ga naar: {section}',
    fallback: 'Engelstalige tekst',
    unavailable: 'Deze tekst is niet beschikbaar in deze vertaling.',
    outdated: 'Bijbelteksten zijn niet beschikbaar: de appcatalogus moet worden vernieuwd.',
    kjvLoading: 'KJV-teksten laden…',
    kjvError: 'KJV-teksten konden niet worden geladen of zijn niet beschikbaar op jouw locatie.',
    referenceGroups: { direct: 'Directe Bijbelverwijzingen', indirect: 'Indirecte Bijbelverwijzingen',
      otlaw: 'Oudtestamentische wet', example: 'Voorbeelden', wisdom: 'Wijsheid',
      duplicate: 'Parallelle verwijzingen', study: 'Verdere studie', other: 'Overige verwijzingen' },
    selectBible: 'Bijbelvertaling wijzigen',
    settingsError: 'De instellingen konden niet worden opgeslagen of geladen.',
    mediaPrivacy: 'YouTube-voorbeelden maken verbinding met YouTube en kunnen je IP-adres delen.',
    website: 'Onderzoek deze stap dieper\nop wandelalsjezus.nl',
    linkError: 'De link kon niet worden geopend.',
    illustrationUnavailable: 'Illustratie niet beschikbaar',
    progressLoading: 'Je voortgang laden…',
    progressError: 'Je voortgang kon niet worden geladen of opgeslagen. Probeer opnieuw.',
    retry: 'Opnieuw proberen', viewed: 'Bekeken', listened: 'Geluisterd', read: 'Gelezen', skipped: 'Skipped',
    allViewed: 'Alles bekeken', allListened: 'Alles geluisterd', allSkipped: 'Alles geskipped',
    unavailableInteraction: 'Interacties zijn niet beschikbaar voor dit oudere media-item.',
    pending: '{count} nog te doen',
    unreadMessages: '{count} ongelezen berichten',
    unreadMessage: '1 ongelezen bericht',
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
  preparation: InteractionContext | null;
  accountToken: string | null;
  groupDrawing: GroupDrawing | null;
  toolbarImagesLocal: Partial<Record<SectionIcon | 'home', string>>;
  contextNotice?: string;
  contextActionLabel: string;
  onContextAction: () => void;
};

export default function StepDetail({
  step, language, bible, bibleCredit, settingsReady, settingsError, kjvAvailable, onChooseBible,
  kjvPassages, kjvError, fontsLoaded, linkError, onHome, openLink, preparation, groupDrawing,
  contextNotice, contextActionLabel, onContextAction, accountToken, toolbarImagesLocal,
}: Props) {
  const t = copy[language];
  const { dataRevision } = useOffline();
  const { values: notificationPreferences } = useNotificationSettings();
  const groups = groupMedia(step.media);
  const narrow = useWindowDimensions().width <= 400;
  const songCollection = useStepSongs(step.id, step.media.some((item) => item.type === 'song' || item.type === 'podcast'), language);
  const [expandedReferences, setExpandedReferences] = useState<Record<string, boolean>>({});
  const [showBibleSelector, setShowBibleSelector] = useState(false);
  const [showPreparation, setShowPreparation] = useState(false);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [progressError, setProgressError] = useState(false);
  const [progressFeedback, setProgressFeedback] = useState(false);
  const [progressBusy, setProgressBusy] = useState(false);
  const [progressAttempt, setProgressAttempt] = useState(0);
  const [groupMediaPending, setGroupMediaPending] = useState<number | null>(null);
  const [groupMediaJump, setGroupMediaJump] = useState(0);
  const [questionRevision, setQuestionRevision] = useState(0);
  const [imageFailed, setImageFailed] = useState(false);
  const [failedToolbarImages, setFailedToolbarImages] = useState<(SectionIcon | 'groupMedia' | 'home')[]>([]);
  const [websiteTextHeight, setWebsiteTextHeight] = useState(48);
  const [websiteWidth, setWebsiteWidth] = useState(0);
  const [websiteNaturalSize, setWebsiteNaturalSize] = useState({ width: 0, height: 0 });
  const content = useRef<ComponentRef<typeof ScrollView>>(null);
  const menu = useRef<ComponentRef<typeof ScrollView>>(null);
  const positions = useRef<Record<string, number>>({});
  const pendingJump = useRef<{ id: string; offset: number } | null>(null);
  const contentHeight = useRef(0);
  const viewportHeight = useRef(0);
  const summaryRevision = useRef(0);

  useEffect(() => { setFailedToolbarImages([]); }, [toolbarImagesLocal]);

  const token = preparation?.token;
  const groupId = preparation?.groupId;
  const treatmentId = preparation?.treatmentId;
  const groupImage = preparation && groupDrawing?.groupId === preparation.groupId ? groupDrawing.url : null;
  useEffect(() => {
    let active = true;
    setProgress(null);
    setProgressError(false);
    if (!token || !groupId || !treatmentId) return () => { active = false; };
    getProgress({ token, groupId, treatmentId }).then((value) => {
      if (active) setProgress(value);
    }).catch(() => {
      if (active) {
        console.warn('Treatment progress could not be loaded');
        setProgressError(true);
      }
    });
    return () => { active = false; };
  }, [token, groupId, treatmentId, progressAttempt, dataRevision]);

  useEffect(() => {
    if (!token || !groupId || !treatmentId) return;
    let active = true;
    let running = false;
    const timer = setInterval(() => {
      if (running) return;
      running = true;
      const revision = summaryRevision.current;
      getProgress({ token, groupId, treatmentId }).then((value) => {
        if (active && revision === summaryRevision.current) {
          setProgress((current) => current ? {
            ...current, summaries: value.summaries, questions_unread: value.questions_unread,
          } : current);
        }
      }).catch(() => {
        if (active) {
          console.warn('Media notifications could not be refreshed');
          setProgressError(true);
        }
      }).finally(() => { running = false; });
    }, 30000);
    return () => { active = false; clearInterval(timer); };
  }, [token, groupId, treatmentId]);

  async function changeProgress(keys: string[], status: 'viewed' | 'skipped' | 'pending') {
    if (!preparation || progressBusy || !keys.length) return;
    setProgressBusy(true);
    setProgressError(false);
    try {
      summaryRevision.current += 1;
      const revision = summaryRevision.current;
      const next = await saveProgress(preparation, keys, status);
      setProgress((current) => current && revision !== summaryRevision.current
        ? { ...next, summaries: current.summaries, questions_unread: current.questions_unread } : next);
    } catch {
      console.warn('Treatment progress could not be saved');
      setProgressError(true);
      setProgressFeedback(true);
    } finally {
      setProgressBusy(false);
    }
  }

  const mediaKey = (index: number) => progress?.media[index]?.id ?? null;
  const isDone = (key: string) => !!progress?.completed.includes(key);
  const sections: { id: SectionIcon | 'groupMedia'; label: string; remaining: number }[] = [
    ...(step.questions.length || preparation || accountToken ? [{ id: 'questions' as const, label: t.questions,
      remaining: notificationPreferences?.questions ? progress?.questions_unread ?? 0 : 0 }] : []),
    ...(preparation && progress?.can_write ? [{ id: 'groupMedia' as const, label: t.groupMedia,
      remaining: notificationPreferences?.group_media ? groupMediaPending ?? 0 : 0 }] : []),
    ...(step.references.length ? [{ id: 'references' as const, label: t.references,
      remaining: progress && !isDone('bible') ? 1 : 0 }] : []),
    ...groups.map(({ type, items }) => ({ id: type.id, label: type[language],
      remaining: items.filter((item) => {
        const key = mediaKey(item.sourceIndex);
        return key && !isDone(key);
      }).length })),
  ];

  function completion(keys: string[], label: string, all = false) {
    return progress ? <CompletionControls progress={progress} keys={keys} busy={progressBusy}
      viewedLabel={label} skippedLabel={all ? t.allSkipped : t.skipped}
      onChange={(selectedKeys, status) => void changeProgress(selectedKeys, status)} /> : null;
  }

  function flushJump() {
    const pending = pendingJump.current;
    if (!pending || !contentHeight.current || !viewportHeight.current) return;
    const position = positions.current[pending.id];
    if (position === undefined) return;
    pendingJump.current = null;
    content.current?.scrollTo({
      y: boundedScrollPosition(position + pending.offset, contentHeight.current, viewportHeight.current),
      animated: true,
    });
  }

  function jump(id: string) {
    if (id === 'groupMedia' && groupMediaPending) {
      pendingJump.current = null;
      setGroupMediaJump((value) => value + 1);
      return;
    }
    pendingJump.current = { id, offset: 0 };
    flushJump();
  }

  function recordPosition(id: string, position: number) {
    positions.current[id] = position;
    if (pendingJump.current?.id === id) flushJump();
  }

  return (
    <View style={styles.screen}>
      <FeedbackDialog language={language} message={progressFeedback ? t.progressError : ''}
        onClose={() => setProgressFeedback(false)} />
      <View style={styles.toolbar}>
        <Pressable onPress={onHome} accessibilityRole="button" accessibilityLabel={t.home} style={styles.home}>
          {failedToolbarImages.includes('home') ? <Text style={styles.homeFallback}>‹</Text> :
            <Image source={toolbarImagesLocal.home ? { uri: toolbarImagesLocal.home } : require('./assets/waj-logo.png')}
              style={styles.logo} resizeMode="contain" accessible={false}
              onError={() => { console.warn('Home toolbar image could not be loaded'); setFailedToolbarImages((current) => [...current, 'home']); }} />}
        </Pressable>
        <ScrollView
          ref={menu} horizontal showsHorizontalScrollIndicator
          contentContainerStyle={styles.menu}
          onLayout={() => menu.current?.scrollToEnd({ animated: false })}
          onContentSizeChange={() => menu.current?.scrollToEnd({ animated: false })}
        >
          {sections.map((section) => (
            <Pressable key={section.id} onPress={() => jump(section.id)} accessibilityRole="button"
              accessibilityLabel={`${t.jump.replace('{section}', section.label)}${section.remaining
                ? `, ${(section.id === 'questions'
                  ? section.remaining === 1 ? t.unreadMessage : t.unreadMessages
                  : t.pending).replace('{count}', String(section.remaining))}` : ''}`} style={styles.menuButton}>
              {section.id === 'groupMedia' ? <GroupIcon url={groupImage} /> :
                failedToolbarImages.includes(section.id) ? <Text style={styles.menuFallback} numberOfLines={3}>{section.label}</Text> :
                <Image source={toolbarImagesLocal[section.id] ? { uri: toolbarImagesLocal[section.id] } : sectionIcons[section.id]}
                  style={styles.menuIcon} accessible={false} resizeMode="contain"
                  onError={() => { console.warn(`Toolbar image could not be loaded: ${section.id}`); setFailedToolbarImages((current) => [...current, section.id]); }} />}
              {section.remaining ? <Text style={styles.menuBadge} accessible={false}>{section.remaining}</Text> : null}
            </Pressable>
          ))}
        </ScrollView>
      </View>
      {/* On iPad, tapping the section toolbar also triggers iOS's scroll-to-top gesture. */}
      <ScrollView ref={content} style={styles.page} contentContainerStyle={[styles.content, narrow && styles.narrowContent]}
        scrollsToTop={Platform.OS !== 'ios' || !Platform.isPad}
        automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled"
        onLayout={(event) => { viewportHeight.current = event.nativeEvent.layout.height; flushJump(); }}
        onContentSizeChange={(_width, height) => { contentHeight.current = height; flushJump(); }}>
        <View style={styles.titleBox}>
          <Text style={[styles.title, fontsLoaded && styles.titleFont]} accessibilityRole="header">{step.title}</Text>
          {step.fallback ? <Text style={styles.fallback}>{t.fallback}</Text> : null}
        </View>
        <View style={styles.illustration}>
          {step.drawing && !imageFailed ? <Image
            source={{ uri: step.drawing.url }}
            style={StyleSheet.absoluteFill}
            resizeMode="cover"
            accessible={false}
            onError={() => setImageFailed(true)}
          /> : null}
          {step.drawing && imageFailed ? (
            <Text style={styles.imageError}>{t.illustrationUnavailable}</Text>
          ) : null}
        </View>

        {contextNotice ? <View style={styles.section}>
          <Text accessibilityRole="alert" style={styles.bodyText}>{contextNotice}</Text>
          <Pressable accessibilityRole="button" onPress={onContextAction} style={interactionStyles.bar}>
            <Text style={interactionStyles.barLabel}>{contextActionLabel}</Text>
          </Pressable>
        </View> : null}

        {preparation && (!progress || progressError) ? (
          <View style={styles.section}>
            <Text accessibilityRole={progressError ? 'alert' : undefined} style={progressError ? styles.error : styles.bodyText}>
                {progressError ? t.progressError : t.progressLoading}
            </Text>
            {progressError ? <Pressable accessibilityRole="button" onPress={() => setProgressAttempt((value) => value + 1)}
              style={styles.link}><Text style={styles.linkText}>{t.retry}</Text></Pressable> : null}
          </View>
        ) : null}
        {preparation && progress ? (
          <View style={styles.section}>
            <Pressable onPress={() => setShowPreparation((value) => !value)} accessibilityRole="button"
              accessibilityState={{ expanded: showPreparation }} aria-expanded={showPreparation} style={interactionStyles.bar}>
              <Text style={interactionStyles.barLabel}>{t.preparation}</Text>
              <Text accessible={false} style={interactionStyles.barIcon}>{showPreparation ? '−' : '+'}</Text>
            </Pressable>
            {showPreparation ? <PreparationPanel language={language} {...preparation}
              hasReferences={step.references.length > 0} progress={progress} progressBusy={progressBusy}
              onChangeProgress={(keys, status) => void changeProgress(keys, status)} /> : null}
          </View>
        ) : null}
        {step.questions.length || (preparation && progress) || accountToken ? (
          <View style={styles.section} onLayout={(event) => recordPosition('questions', event.nativeEvent.layout.y)}>
            <Text style={styles.sectionTitle} accessibilityRole="header">{t.questions}</Text>
            {step.questions.map((question, index) => (
              <Text key={index} style={styles.bodyText}>
                • {question.text}{question.fallback ? ` (${t.fallback})` : ''}
              </Text>
            ))}
            {preparation && progress ? <GroupQuestions key={`${preparation.token}:${preparation.groupId}:${preparation.treatmentId}:questions`}
              context={preparation} language={language} revision={questionRevision}
              unread={progress.questions_unread} onRead={(unread) => {
                summaryRevision.current += 1;
                setProgress((current) => current ? { ...current, questions_unread: unread } : current);
              }} /> : null}
            {accountToken ? <QuestionProposals token={accountToken} stepId={step.id} language={language}
              context={progress?.can_write ? preparation ?? undefined : undefined}
              onShared={() => setQuestionRevision((value) => value + 1)} /> : null}
          </View>
        ) : null}
        {preparation && progress ? (
          <View onLayout={(event) => recordPosition('groupMedia', event.nativeEvent.layout.y)}>
            <GroupStepMedia key={`${preparation.token}:${preparation.groupId}:${preparation.treatmentId}`}
              context={preparation} stepId={step.id} language={language} openLink={openLink} groupDrawing={groupImage} canWrite={progress.can_write}
              onPendingChange={setGroupMediaPending} jumpRequest={groupMediaJump}
              onJumpToOffset={(offset) => {
                pendingJump.current = { id: 'groupMedia', offset };
                flushJump();
              }} />
          </View>
        ) : null}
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
            {progress ? completion(['bible'], t.read) : null}
            {showBibleSelector ? (
              <View>
                <BibleSelector bible={bible} language={language} settingsReady={settingsReady}
                  kjvAvailable={kjvAvailable} onChoose={onChooseBible} />
                {settingsError ? <Text accessibilityRole="alert" style={styles.error}>{t.settingsError}</Text> : null}
              </View>
            ) : null}
            {groupReferences(step.references).map(({ kind, items }) => {
              const primary = kind === 'primary';
              const expanded = primary || (expandedReferences[kind] ?? kind === 'direct');
              const label = Object.prototype.hasOwnProperty.call(t.referenceGroups, kind)
                ? t.referenceGroups[kind as keyof typeof t.referenceGroups] : t.referenceGroups.other;
              return (
                <View key={kind}>
                  {!primary ? (
                    <Pressable onPress={() => setExpandedReferences((value) => ({ ...value, [kind]: !expanded }))}
                      accessibilityRole="button" accessibilityState={{ expanded }} aria-expanded={expanded} style={interactionStyles.bar}>
                      <Text style={interactionStyles.barLabel}>{label}</Text>
                      <Text accessible={false} style={interactionStyles.barIcon}>{expanded ? '−' : '+'}</Text>
                    </Pressable>
                  ) : null}
                  {expanded ? items.map(({ reference, index }) => (
                    <View key={index} style={styles.passage}>
                      <Text style={primary ? styles.sectionTitle : styles.referenceTitle}>
                        {reference.text}{reference.fallback ? ` (${t.fallback})` : ''}
                      </Text>
                      <Text style={[styles.bodyText, primary && styles.primaryText]}>
                        {bible === 'kjv' ? (
                          kjvError ? t.kjvError : !kjvPassages ? t.kjvLoading :
                            kjvPassages[index] || t.unavailable
                        ) : reference.passages ? reference.passages[bible] || t.unavailable : t.outdated}
                      </Text>
                    </View>
                  )) : null}
                </View>
              );
            })}
          </View>
        ) : null}
        {groups.map(({ type, items }) => {
          const keys = items.flatMap((item) => {
            const key = mediaKey(item.sourceIndex);
            return key ? [key] : [];
          });
          const listened = type.id === 'song' || type.id === 'podcast';
          const renderCard = ({ item, index }: { item: typeof items[number]; index: number }) => (
            <View key={`${item.url}-${index}`} style={[styles.mediaItem, index % 2 === 1 && styles.alternateMedia,
              type.id === 'shorts' && styles.shortCard,
              narrow && (listened || linkDetails(item.url)?.spotify) && styles.narrowMedia]}>
              {listened ? <SongPreview medium={item} songs={songCollection.value} loading={songCollection.loading} language={language} openLink={openLink} />
                : <MediaPreview {...item} language={language} openLink={openLink} shortVideo={type.id === 'shorts'} />}
              {progress && preparation ? mediaKey(item.sourceIndex) ? (
                <>
                  <MediaDiscussion key={`${preparation.token}:${preparation.groupId}:${preparation.treatmentId}:${item.sourceIndex}`}
                    context={preparation} index={item.sourceIndex}
                    language={language} canWrite={progress.can_write} summary={progress.summaries[mediaKey(item.sourceIndex)!]}
                    onSummary={(update) => {
                      const key = mediaKey(item.sourceIndex);
                      if (!key) return;
                      summaryRevision.current += 1;
                      setProgress((current) => current && current.summaries[key] ? {
                        ...current, summaries: { ...current.summaries, [key]: { ...current.summaries[key], ...update } },
                      } : current);
                    }} />
                  {completion([mediaKey(item.sourceIndex)!], listened ? t.listened : t.viewed)}
                </>
              ) : <Text style={styles.unavailable}>{t.unavailableInteraction}</Text> : null}
            </View>
          );
          return (
          <View key={type.id} style={[styles.section,
            narrow && (listened || items.some((item) => linkDetails(item.url)?.spotify)) && styles.narrowSection]}
            onLayout={(event) => recordPosition(type.id, event.nativeEvent.layout.y)}>
            <View style={styles.mediaHeading}>
              <Image source={sectionIcons[type.id]} style={styles.sectionIcon} accessible={false} resizeMode="contain" />
              <Text style={styles.sectionTitle} accessibilityRole="header">{type[language]}</Text>
            </View>
            {listened ? <StepSongsHeader language={language} media={items} collection={songCollection} openLink={openLink} /> : null}
            {progress?.can_write && keys.length ? (
              completion(keys, listened ? t.allListened : t.allViewed, true)
            ) : null}
            {type.id === 'shorts' ? (
              <FlatList horizontal data={items} renderItem={renderCard}
                keyExtractor={(item, index) => `${item.url}-${index}`}
                initialNumToRender={2} maxToRenderPerBatch={2} windowSize={3}
                showsHorizontalScrollIndicator accessibilityLabel={type[language]} contentContainerStyle={styles.shortsStrip} />
            ) : items.map((item, index) => renderCard({ item, index }))}
            {listened ? <GuestSpotifyPermission language={language} action="withdraw" /> : null}
          </View>
          );
        })}
        <Pressable onPress={() => openLink(step.url)} accessibilityRole="link"
          accessibilityLabel={t.website.replace('\n', ' ')} style={styles.websiteLink}
          onLayout={(event) => setWebsiteWidth(event.nativeEvent.layout.width)}>
          <Image source={require('./assets/waj-logo.png')}
            style={{ width: websiteTextHeight, height: websiteTextHeight }} resizeMode="contain" accessible={false} />
          <FittedText text={t.website} lines={2} style={[styles.websiteText, fontsLoaded && styles.websiteFont]}
            widthLimit={websiteNaturalSize.width > 0 && websiteWidth > 2
              ? websiteNaturalSize.width * fitTextScale(websiteWidth - 2, websiteNaturalSize.width + websiteNaturalSize.height)
              : undefined}
            onNaturalSizeChange={(width, height) => setWebsiteNaturalSize({ width, height })}
            onHeightChange={setWebsiteTextHeight} />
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
  menuFallback: { color: theme.surface, fontSize: 9, lineHeight: 11, textAlign: 'center' },
  homeFallback: { color: theme.surface, fontSize: 30 },
  menuBadge: { position: 'absolute', top: 0, right: 0, minWidth: 18, borderRadius: 9, overflow: 'hidden',
    backgroundColor: theme.error, color: theme.surface, textAlign: 'center', fontSize: 11, fontWeight: '700', paddingHorizontal: 3 },
  page: { flex: 1, backgroundColor: theme.background },
  content: { padding: 18, paddingBottom: 36, width: '100%', maxWidth: 850, alignSelf: 'center', gap: 18 },
  narrowContent: { paddingHorizontal: 8 },
  narrowSection: { paddingHorizontal: 0 },
  narrowMedia: { paddingHorizontal: 0 },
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
  mediaItem: { gap: 6, borderWidth: 1, borderColor: theme.line, borderRadius: 10, padding: 10 },
  alternateMedia: { backgroundColor: theme.softGold },
  shortsStrip: { gap: 12, paddingBottom: 8 },
  shortCard: { width: 348 },
  unavailable: { color: theme.muted, fontSize: 13, lineHeight: 19 },
  sectionIcon: { width: 32, height: 32 },
  bibleCredit: { color: theme.muted, fontSize: 13, lineHeight: 19 },
  passage: { gap: 5, paddingVertical: 6 },
  referenceTitle: { color: theme.heading, fontSize: 16 },
  bodyText: { color: theme.ink, fontSize: 15, lineHeight: 23 },
  primaryText: { fontWeight: '700' },
  link: { minHeight: 44, justifyContent: 'center' },
  linkText: { color: theme.goldDark, fontSize: 15, letterSpacing: 1, textDecorationLine: 'underline' },
  websiteLink: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 2 },
  websiteText: { color: theme.goldDark, fontSize: 18, textAlign: 'left', flexShrink: 1 },
  websiteFont: { fontFamily: 'Kalam', fontSize: 24, fontWeight: '400' },
  privacy: { color: theme.muted, fontSize: 12, lineHeight: 18 },
  error: { color: theme.error, lineHeight: 21 },
});
