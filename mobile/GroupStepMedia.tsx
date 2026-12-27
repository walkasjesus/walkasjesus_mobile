import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Image, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import type { Language } from './catalog';
import { groupRequest, GroupRequestError } from './groups';
import { interactionPath, parseMediaSummary } from './mediaInteractions';
import type { InteractionContext, MediaSummary } from './mediaInteractions';
import { groupMediaLinkWarning, latestPendingGroupMedium, mediaTypes, pendingGroupMediaCount } from './mediaGroups';
import { sectionIcons } from './mediaIcons';
import CompletionControls from './CompletionControls';
import MediaDiscussion from './MediaDiscussion';
import GroupMediaPreview from './GroupMediaPreview';
import { linkDetails } from './linkPreviewData';
import GroupIcon from './GroupIcon';
import FeedbackDialog from './FeedbackDialog';
import { interactionStyles } from './interactionStyles';
import { Text, TextInput } from './ReadableText';
import { theme } from './theme';
import { CheckIndicator } from './StatusIndicators';
import { useNotificationSettings } from './notifications';
import { useOffline } from './useOffline';

type Props = { context: InteractionContext; stepId: number; language: Language; openLink: (url: string) => void;
  groupDrawing: string | null; onPendingChange: (count: number | null) => void;
  jumpRequest: number; onJumpToOffset: (offset: number) => void; canWrite?: boolean };
type ItemBase = { id: number; title: string; author: string; url: string; media_type: string; language: string };
type Item = ItemBase & { status: 'viewed' | 'skipped' | null; summary: MediaSummary; image_updated_at: string | null;
  can_delete: boolean; youtube_identified_player: boolean };
type ReviewStatus = 'not_submitted' | 'unsent' | 'failed' | 'pending' | 'approved' | 'rejected';
type Review = { status: ReviewStatus; rejection_reason: string; is_public: boolean; applicant_feedback: string | null; published_step_id: number | null };
const allowedTypes = mediaTypes.filter((type) => type.id !== 'other' && type.id !== 'wajvideo');
const shortWidth = 200;
const shortGap = 10;
const shortPadding = 9;
const copy = {
  en: {
    title: 'Group media', description: 'These links are visible to active group members only.',
    archive: 'Historical group media: read-only within your permitted history.',
    empty: 'No group media yet.', add: 'Add media', name: 'Title', author: 'Creator / author (optional)', url: 'Link',
    type: 'Media type', language: 'Language', any: 'Language independent', save: 'Save link',
    error: 'Could not load or save group media. Check the link and try again.', retry: 'Try again',
    shortsError: 'Check the title, language and link. Use a YouTube Shorts, Instagram Reel, TikTok video or Facebook Reel link.',
    shortsHint: 'Only the link format is checked; video availability is not verified.',
    shortUnverified: 'This YouTube link does not identify itself as a Short. If you continue, it will be saved as a Shorts link for the same video. The app cannot verify whether the video is actually a Short.',
    shortOtherType: 'This is a YouTube Shorts link, but you selected another media type. The app cannot determine its content. Continue with the selected type?',
    loading: 'Loading group media…',
    pending: '{count} remaining',
    itemPending: 'Not yet viewed or skipped',
    viewed: 'Viewed', listened: 'Listened', skipped: 'Skipped', allViewed: 'All viewed', allSkipped: 'All skipped',
    review: 'Share with all groups', reviewError: 'The review request or status could not be loaded. Please try again.',
    reflect: 'A good fit for this step?', rights: 'Sharing and usage rights',
    fit: 'Do you think {type} would be a valuable addition to this step?',
    compact: 'Do you think {type} is compact enough for people coming to this step without prior knowledge?',
    subjects: { song: 'this song', movie: 'this movie', shortmovie: 'this short video', shorts: 'this Short',
      wajvideo: 'this Walk as Jesus video', sermon: 'this sermon', podcast: 'this podcast',
      testimony: 'this testimony', blog: 'this blog', book: 'this book', other: 'this resource' },
    confirmReview: 'Share the step number, title, creator/author, link, media type and language with the website for public review? No account, group or chat details are sent. By confirming, you declare that sharing and the proposed publication are permitted. A reviewer will check the source and rights.',
    noLongerPublic: 'Not currently public',
    remove: 'Remove group media', removeError: 'The group media could not be removed. Please try again.',
    confirmRemove: 'Permanently remove this group media and its comments and reactions? Any website submission or publication remains unchanged.',
    moved: 'Published under step {step}.', feedback: 'Reviewer feedback',
    reviewStates: { not_submitted: 'Not proposed', unsent: 'Not yet sent', failed: 'Sending failed; please retry',
      pending: 'Awaiting review', approved: 'Approved', rejected: 'Rejected' },
    reasons: { too_many_resources: 'There are already many resources for this step.',
      not_in_line_with_preaching: 'The resource does not fit the teaching.', not_compact_or_encouraging: 'The resource is not sufficiently compact or encouraging.' },
  },
  nl: {
    title: 'Media van de groep', description: 'Deze links zijn alleen zichtbaar voor actieve groepsleden.',
    archive: 'Historische groepsmedia: alleen lezen binnen je toegestane geschiedenis.',
    empty: 'Nog geen groepsmedia.', add: 'Media toevoegen', name: 'Titel', author: 'Maker / auteur (optioneel)', url: 'Link',
    type: 'Mediatype', language: 'Taal', any: 'Taalonafhankelijk', save: 'Link opslaan',
    error: 'Groepsmedia konden niet worden geladen of opgeslagen. Controleer de link en probeer opnieuw.',
    shortsError: 'Controleer de titel, taal en link. Gebruik een link naar een YouTube Short, Instagram Reel, TikTok-video of Facebook Reel.',
    shortsHint: 'Alleen de vorm van de link wordt gecontroleerd, niet of de video beschikbaar is.',
    shortUnverified: 'Deze YouTube-link is niet herkenbaar als Short. Als je doorgaat, wordt dezelfde video als Shorts-link opgeslagen. De app kan niet controleren of de video echt een Short is.',
    shortOtherType: 'Dit is een YouTube Shorts-link, maar je hebt een ander mediatype gekozen. De app kan de inhoud niet bepalen. Doorgaan met het gekozen type?',
    retry: 'Opnieuw proberen', loading: 'Groepsmedia laden…',
    pending: '{count} nog te doen',
    itemPending: 'Nog niet bekeken of geskipt',
    viewed: 'Bekeken', listened: 'Geluisterd', skipped: 'Skipped', allViewed: 'Alles bekeken', allSkipped: 'Alles geskipt',
    review: 'Deel met alle groepen', reviewError: 'Het reviewverzoek of de status kon niet worden opgehaald. Probeer opnieuw.',
    reflect: 'Een mooie aanvulling op deze stap?', rights: 'Delen en gebruiksrechten',
    fit: 'Denk je dat {type} echt een mooie aanvulling is op deze stap?',
    compact: 'Is {type} denk je compact genoeg voor mensen die hier blanco inkomen?',
    subjects: { song: 'dit lied', movie: 'deze film', shortmovie: 'deze korte video', shorts: 'deze Short',
      wajvideo: 'deze Wandel als Jezus-video', sermon: 'deze preek', podcast: 'deze podcast',
      testimony: 'deze getuigenis', blog: 'deze blog', book: 'dit boek', other: 'dit media-item' },
    confirmReview: 'Stapnummer, titel, maker/auteur, link, mediatype en taal met de website delen voor openbare review? Er worden geen account-, groeps- of chatgegevens verstuurd. Door te bevestigen verklaar je dat delen en de voorgestelde publicatie zijn toegestaan. Een beoordelaar controleert de bron en rechten.',
    noLongerPublic: 'Momenteel niet openbaar',
    remove: 'Groepsmedia verwijderen', removeError: 'De groepsmedia konden niet worden verwijderd. Probeer opnieuw.',
    confirmRemove: 'Deze groepsmedia en de reacties definitief verwijderen? Een ingediend voorstel of gepubliceerde media op de website blijven bestaan.',
    moved: 'Gepubliceerd bij stap {step}.', feedback: 'Toelichting van de beoordelaar',
    reviewStates: { not_submitted: 'Niet voorgesteld', unsent: 'Nog niet verzonden', failed: 'Verzenden mislukt; probeer opnieuw',
      pending: 'Wacht op beoordeling', approved: 'Goedgekeurd', rejected: 'Afgewezen' },
    reasons: { too_many_resources: 'Er zijn al veel media voor deze stap.',
      not_in_line_with_preaching: 'De inhoud past niet bij de verkondiging.', not_compact_or_encouraging: 'De inhoud is niet voldoende compact of bemoedigend.' },
  },
} as const;

function parseItem(item: unknown): ItemBase {
    if (!item || typeof item !== 'object' || !('id' in item) || typeof item.id !== 'number' ||
        !Number.isInteger(item.id) || item.id < 1 || !('title' in item) || typeof item.title !== 'string' ||
        !item.title.trim() || !('url' in item) || typeof item.url !== 'string' ||
        !/^https?:\/\//i.test(item.url) || !('media_type' in item) || typeof item.media_type !== 'string' ||
        !('language' in item) || typeof item.language !== 'string' ||
        ('author' in item && typeof item.author !== 'string')) throw new Error('Invalid group medium');
    return { id: item.id, title: item.title, author: 'author' in item ? String(item.author) : '',
      url: item.url, media_type: item.media_type, language: item.language };
}

function parseItems(value: unknown): Item[] {
  if (!Array.isArray(value)) throw new Error('Invalid group media');
  return value.map((item: unknown) => {
    const base = parseItem(item);
    if (!item || typeof item !== 'object' || !('status' in item) ||
        !(item.status === null || item.status === 'viewed' || item.status === 'skipped') || !('summary' in item) ||
        !('image_updated_at' in item) || !(item.image_updated_at === null || typeof item.image_updated_at === 'string') ||
        ('can_delete' in item && typeof item.can_delete !== 'boolean') ||
        ('youtube_identified_player' in item && typeof item.youtube_identified_player !== 'boolean')) {
      throw new Error('Invalid group media progress');
    }
    return { ...base, status: item.status, summary: parseMediaSummary(item.summary),
      image_updated_at: item.image_updated_at, can_delete: 'can_delete' in item && item.can_delete === true,
      youtube_identified_player: 'youtube_identified_player' in item && item.youtube_identified_player === true };
  });
}

function parseReview(value: unknown): Review {
  const states: ReviewStatus[] = ['not_submitted', 'unsent', 'failed', 'pending', 'approved', 'rejected'];
  if (!value || typeof value !== 'object' || !('status' in value) ||
      typeof value.status !== 'string' || !states.some((status) => status === value.status) ||
      !('rejection_reason' in value) || typeof value.rejection_reason !== 'string' ||
      !('is_public' in value) || typeof value.is_public !== 'boolean' ||
      !('applicant_feedback' in value) || !(value.applicant_feedback === null || typeof value.applicant_feedback === 'string') ||
      !('published_step_id' in value) || !(value.published_step_id === null ||
        (typeof value.published_step_id === 'number' && Number.isInteger(value.published_step_id) &&
          value.published_step_id >= 1 && value.published_step_id <= 77))) throw new Error('Invalid review status');
  const status = states.find((item) => item === value.status);
  if (!status) throw new Error('Invalid review status');
  return { status, rejection_reason: value.rejection_reason, is_public: value.is_public,
    applicant_feedback: value.applicant_feedback, published_step_id: value.published_step_id };
}

export default function GroupStepMedia({ context, stepId, language, openLink, groupDrawing, onPendingChange, jumpRequest, onJumpToOffset, canWrite: remoteCanWrite = true }: Props) {
  const narrow = useWindowDimensions().width <= 400;
  const t = copy[language];
  const offline = useOffline();
  const canWrite = remoteCanWrite && !offline.offline;
  const { values: notificationPreferences } = useNotificationSettings();
  const [expanded, setExpanded] = useState(true);
  const [adding, setAdding] = useState(false);
  const [items, setItems] = useState<Item[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [shortsError, setShortsError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [url, setUrl] = useState('');
  const [mediaType, setMediaType] = useState<string>('song');
  const [mediaLanguage, setMediaLanguage] = useState<string>(language);
  const [linkWarning, setLinkWarning] = useState<ReturnType<typeof groupMediaLinkWarning>>(null);
  const [reviews, setReviews] = useState<Record<number, Review>>({});
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewError, setReviewError] = useState(false);
  const [confirmId, setConfirmId] = useState<number | null>(null);
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState(false);
  const [progressBusy, setProgressBusy] = useState(false);
  const [progressError, setProgressError] = useState(false);
  const revision = useRef(0);
  const lastJump = useRef(0);
  const [jumpTarget, setJumpTarget] = useState<number | null>(null);
  const contentPosition = useRef<number | null>(null);
  const itemPositions = useRef<Record<number, number>>({});
  const shortsPosition = useRef<number | null>(null);
  const shortsList = useRef<FlatList<Item>>(null);
  const path = `${interactionPath(context)}group-media/`;
  const pending = !canWrite ? 0 : items === null ? null : pendingGroupMediaCount(items);
  const statuses: Record<string, 'viewed' | 'skipped'> = {};
  for (const item of items ?? []) if (item.status) statuses[String(item.id)] = item.status;
  const reviewType = mediaTypes.find((type) => type.id === items?.find((item) => item.id === confirmId)?.media_type)?.id ?? 'other';

  useEffect(() => {
    onPendingChange(pending);
  }, [pending, onPendingChange]);

  useEffect(() => () => onPendingChange(null), [onPendingChange]);

  useEffect(() => {
    if (!jumpRequest || lastJump.current === jumpRequest) return;
    lastJump.current = jumpRequest;
    const target = latestPendingGroupMedium(items ?? []);
    if (!target) {
      onJumpToOffset(0);
      return;
    }
    setJumpTarget(target.id);
    setExpanded(true);
  }, [jumpRequest, items, onJumpToOffset]);

  function jumpToTarget() {
    if (!expanded || jumpTarget === null || contentPosition.current === null) return;
    const target = items?.find((item) => item.id === jumpTarget && item.status === null);
    if (!target) {
      setJumpTarget(null);
      onJumpToOffset(0);
      return;
    }
    if (target.media_type === 'shorts') {
      const index = items?.filter((item) => item.media_type === 'shorts').findIndex((item) => item.id === target.id) ?? -1;
      if (shortsPosition.current === null || !shortsList.current || index < 0) return;
      shortsList.current.scrollToIndex({ index, animated: true, viewPosition: 0 });
      onJumpToOffset(contentPosition.current + shortsPosition.current);
    } else {
      const position = itemPositions.current[target.id];
      if (position === undefined) return;
      onJumpToOffset(contentPosition.current + position);
    }
    setJumpTarget(null);
  }

  useEffect(() => { jumpToTarget(); }, [jumpTarget, expanded, items]);

  useEffect(() => {
    let active = true;
    let running = false;
    async function refresh(initial = false) {
      if (running) return;
      running = true;
      const start = revision.current;
      if (initial) setLoading(true);
      try {
        const result = parseItems(await groupRequest(context.token, path));
        if (active && start === revision.current) {
          setItems(result);
          setError(false);
        }
      } catch (failure) {
        console.warn('Group media could not be loaded:', failure);
        if (active) {
          if (failure instanceof GroupRequestError && (failure.status === 403 || failure.status === 404)) setItems(null);
          setError(true);
        }
      } finally {
        running = false;
        if (active && initial) setLoading(false);
      }
    }
    void refresh(true);
    const timer = setInterval(() => void refresh(), 30000);
    return () => { active = false; clearInterval(timer); };
  }, [context.token, path, attempt]);

  function requestSave() {
    const warning = groupMediaLinkWarning(url, mediaType);
    if (warning) setLinkWarning(warning);
    else void save(url);
  }

  async function save(link: string) {
    setLoading(true);
    setError(false);
    setShortsError(false);
    try {
      parseItem(await groupRequest(context.token, path, 'POST', {
        title, author, url: link, media_type: mediaType, language: mediaLanguage,
      }));
      revision.current += 1;
      setTitle('');
      setAuthor('');
      setUrl('');
      setAdding(false);
      setAttempt((value) => value + 1);
    } catch (failure) {
      console.warn('Group media could not be saved:', failure);
      if (mediaType === 'shorts' && failure instanceof GroupRequestError && failure.status === 400) setShortsError(true);
      else setError(true);
      setLoading(false);
    }
  }

  async function changeProgress(keys: string[], status: 'viewed' | 'skipped' | 'pending') {
    if (progressBusy) return;
    setProgressBusy(true);
    setError(false);
    revision.current += 1;
    try {
      for (let offset = 0; offset < keys.length; offset += 500) {
        const batch = new Set(keys.slice(offset, offset + 500));
        const result = await groupRequest(context.token, path, 'PUT', { ids: [...batch].map(Number), status });
        if (!result || typeof result !== 'object' || !('statuses' in result) ||
            !result.statuses || typeof result.statuses !== 'object' ||
            Object.keys(result.statuses).length !== batch.size ||
            !Object.entries(result.statuses).every(([id, value]) =>
              batch.has(id) && value === (status === 'pending' ? null : status))) throw new Error('Invalid group media status');
        revision.current += 1;
        setItems((current) => current?.map((value) => batch.has(String(value.id))
          ? { ...value, status: status === 'pending' ? null : status } : value) ?? null);
      }
    } catch (failure) {
      console.warn('Group media progress could not be saved:', failure);
      if (failure instanceof GroupRequestError && (failure.status === 403 || failure.status === 404)) setItems(null);
      setError(true);
      setProgressError(true);
    } finally {
      setProgressBusy(false);
    }
  }

  async function review(itemId: number, action: 'status' | 'submit' = 'status') {
    if (reviewBusy) return;
    setReviewBusy(true);
    setReviewError(false);
    try {
      const value = await groupRequest(context.token, `${path}${itemId}/review/`,
        action === 'status' ? 'GET' : 'POST',
        action === 'submit' ? { rights_confirmed: true } : undefined);
      const state = parseReview(value);
      setReviews((current) => ({ ...current, [itemId]: state }));
      if (action === 'status' && ['not_submitted', 'unsent', 'failed'].includes(state.status)) setConfirmId(itemId);
    } catch (failure) {
      console.warn('Website review request failed:', failure);
      setReviewError(true);
    } finally {
      setReviewBusy(false);
    }
  }

  async function remove(itemId: number) {
    if (deleteBusy) return;
    setDeleteBusy(true);
    setDeleteError(false);
    try {
      await groupRequest(context.token, `${path}${itemId}/`, 'DELETE', { confirmed: true });
      revision.current += 1;
      setItems((current) => current?.filter((item) => item.id !== itemId) ?? null);
      setAttempt((value) => value + 1);
    } catch (failure) {
      console.warn('Group media could not be removed:', failure);
      setDeleteError(true);
    } finally {
      setDeleteBusy(false);
    }
  }

  function renderItem(item: Item) {
    const state = reviews[item.id];
    const type = mediaTypes.find((value) => value.id === item.media_type);
    const reason = state?.rejection_reason && Object.prototype.hasOwnProperty.call(t.reasons, state.rejection_reason)
      ? t.reasons[state.rejection_reason as keyof typeof t.reasons] : '';
    return (
      <View key={item.id} style={[styles.mediaItem, (items?.findIndex((value) => value.id === item.id) ?? 0) % 2 === 1 && styles.alternateMedia,
        item.media_type === 'shorts' && styles.shortCard, narrow && linkDetails(item.url)?.spotify && styles.narrowMedia]}
        onLayout={(event) => {
          if (item.media_type !== 'shorts') itemPositions.current[item.id] = event.nativeEvent.layout.y;
          jumpToTarget();
        }}>
        {canWrite && item.status === null && notificationPreferences?.group_media ? <Text accessibilityLabel={t.itemPending} style={styles.itemPendingBadge}>1</Text> : null}
        <View style={styles.mediaHeader}>
          <Image source={sectionIcons[type?.id ?? 'other']} style={styles.mediaIcon} resizeMode="contain" accessible={false} />
          <Text style={styles.muted}>{type?.[language] ?? item.media_type} · {item.language}</Text>
        </View>
        <View>
          <GroupMediaPreview title={item.author ? `${item.title} - ${item.author}` : item.title}
            url={item.url} language={language} openLink={openLink} token={context.token}
            path={`${path}${item.id}/`} imageUpdatedAt={item.image_updated_at} shortVideo={item.youtube_identified_player}
            reserveActionSpace={canWrite && item.can_delete} />
          {canWrite && item.can_delete ? <Pressable accessibilityRole="button" accessibilityLabel={`${t.remove}: ${item.title}`}
            disabled={deleteBusy} onPress={() => setDeleteId(item.id)} style={styles.removeButton}>
            <Text accessible={false} style={styles.removeIcon}>×</Text>
          </Pressable> : null}
        </View>
        <MediaDiscussion context={context} index={item.id} groupMediaId={item.id} language={language} canWrite={canWrite}
          summary={item.summary} onSummary={(update) => {
            revision.current += 1;
            setItems((current) => current?.map((value) => value.id === item.id
              ? { ...value, summary: { ...value.summary, ...update } } : value) ?? null);
          }} />
        <CompletionControls progress={{ can_write: canWrite, statuses: item.status ? { [String(item.id)]: item.status } : {} }}
          keys={[String(item.id)]} busy={progressBusy} stacked={item.media_type === 'shorts'}
          viewedLabel={item.media_type === 'song' || item.media_type === 'podcast' ? t.listened : t.viewed}
          skippedLabel={t.skipped} onChange={(keys, status) => void changeProgress(keys, status)} />
        {canWrite ? <Pressable accessibilityRole="button" disabled={reviewBusy} onPress={() => void review(item.id)}
          style={[interactionStyles.bar, reviewBusy && styles.disabled]}>
          <Text style={interactionStyles.barLabel}>{t.review}</Text>
        </Pressable> : null}
        {state ? <Text style={styles.muted}>{t.reviewStates[state.status]}{reason ? `: ${reason}` : ''}</Text> : null}
        {state?.published_step_id && state.published_step_id !== stepId ?
          <Text style={styles.muted}>{t.moved.replace('{step}', String(state.published_step_id))}</Text> : null}
        {state?.applicant_feedback ? <Text style={styles.muted}>{t.feedback}: {state.applicant_feedback}</Text> : null}
        {state?.status === 'approved' && !state.is_public ? <Text style={styles.muted}>{t.noLongerPublic}</Text> : null}
      </View>
    );
  }

  return (
    <View style={[styles.section, narrow && items?.some((item) => linkDetails(item.url)?.spotify) && styles.narrowMedia]}>
      <FeedbackDialog language={language} message={reviewError ? t.reviewError : ''} onClose={() => setReviewError(false)} />
      <FeedbackDialog language={language} message={progressError ? t.error : ''} onClose={() => setProgressError(false)} />
      <FeedbackDialog language={language} message={deleteError ? t.removeError : ''} onClose={() => setDeleteError(false)} />
      <FeedbackDialog language={language} message={linkWarning ? t[linkWarning.reason] : ''}
        onClose={() => setLinkWarning(null)} onConfirm={() => {
          if (linkWarning) void save(linkWarning.url);
          setLinkWarning(null);
        }} />
      <FeedbackDialog language={language} message={deleteId === null ? '' : t.confirmRemove}
        onClose={() => setDeleteId(null)} onConfirm={() => {
          if (deleteId !== null) void remove(deleteId);
          setDeleteId(null);
        }} />
      <FeedbackDialog language={language} message={confirmId === null ? '' : t.confirmReview} compact
        onClose={() => setConfirmId(null)} onConfirm={() => {
          if (confirmId !== null) void review(confirmId, 'submit');
          setConfirmId(null);
        }}>
        <Text accessibilityRole="header" style={styles.reviewHeading}>{t.reflect}</Text>
        <Text style={styles.reviewQuestion}>{t.fit.replace('{type}', t.subjects[reviewType])}</Text>
        <Text style={styles.reviewQuestion}>{t.compact.replace('{type}', t.subjects[reviewType])}</Text>
        <Text accessibilityRole="header" style={styles.reviewHeading}>{t.rights}</Text>
      </FeedbackDialog>
      <Pressable onPress={() => {
        if (expanded) {
          contentPosition.current = null;
          itemPositions.current = {};
          shortsPosition.current = null;
        }
        setExpanded(!expanded);
      }} accessibilityRole="button"
        accessibilityLabel={`${t.title}${pending && notificationPreferences?.group_media ? `, ${t.pending.replace('{count}', String(pending))}` : ''}`}
        accessibilityState={{ expanded }} aria-expanded={expanded} style={interactionStyles.bar}>
        {pending && notificationPreferences?.group_media ? <Text accessible={false} style={styles.pendingBadge}>{pending}</Text> : null}
        <GroupIcon url={groupDrawing} />
        <Text style={interactionStyles.barLabel}>{t.title}</Text>
        <Text accessible={false} style={interactionStyles.barIcon}>{expanded ? '−' : '+'}</Text>
      </Pressable>
      {!expanded && error ? <View>
        <Text accessibilityRole="alert" style={styles.error}>{t.error}</Text>
        <Pressable accessibilityRole="button" onPress={() => setAttempt((value) => value + 1)}>
          <Text style={styles.action}>{t.retry}</Text>
        </Pressable>
      </View> : null}
      {expanded ? (
        <View style={styles.content} onLayout={(event) => {
          contentPosition.current = event.nativeEvent.layout.y;
          jumpToTarget();
        }}>
          <Text style={styles.muted}>{remoteCanWrite ? t.description : t.archive}</Text>
          {canWrite ? <Pressable accessibilityRole="button" accessibilityState={{ expanded: adding }}
            onPress={() => setAdding(!adding)} style={[interactionStyles.bar, styles.addButton]}>
            <Text style={styles.addButtonText}>{t.add} {adding ? '−' : '+'}</Text>
          </Pressable> : null}
          {canWrite && adding ? <>
            <Text style={styles.label}>{t.name}</Text>
            <TextInput accessibilityLabel={t.name} value={title} onChangeText={setTitle} maxLength={128} style={styles.input} />
            <Text style={styles.label}>{t.author}</Text>
            <TextInput accessibilityLabel={t.author} value={author} onChangeText={setAuthor} maxLength={64} style={styles.input} />
            <Text style={styles.label}>{t.url}</Text>
            <TextInput accessibilityLabel={t.url} value={url} onChangeText={setUrl}
              autoCapitalize="none" autoCorrect={false} maxLength={300} style={styles.input} />
            {mediaType === 'shorts' ? <Text style={styles.muted}>{t.shortsHint}</Text> : null}
            <Text style={styles.label}>{t.type}</Text>
            <View style={styles.choices}>{allowedTypes.map((type) => (
              <Pressable key={type.id} accessibilityRole="radio" accessibilityState={{ checked: mediaType === type.id }}
                onPress={() => setMediaType(type.id)} style={styles.choice}>
                <CheckIndicator checked={mediaType === type.id} round /><Text style={styles.action}>{type[language]}</Text>
              </Pressable>
            ))}</View>
            <Text style={styles.label}>{t.language}</Text>
            <View style={styles.choices}>{[
              { value: 'en', label: 'English' }, { value: 'nl', label: 'Nederlands' }, { value: 'any', label: t.any },
            ].map((option) => (
              <Pressable key={option.value} accessibilityRole="radio" accessibilityState={{ checked: mediaLanguage === option.value }}
                onPress={() => setMediaLanguage(option.value)} style={styles.choice}>
                <CheckIndicator checked={mediaLanguage === option.value} round /><Text style={styles.action}>{option.label}</Text>
              </Pressable>
            ))}</View>
            <Pressable accessibilityRole="button" disabled={loading || !title.trim() || !url.trim()} onPress={requestSave}
              style={[interactionStyles.bar, styles.addButton, (loading || !title.trim() || !url.trim()) && styles.disabled]}>
              <Text style={styles.addButtonText}>{t.save}</Text>
            </Pressable>
          </> : null}
          {canWrite && items?.length ? <CompletionControls progress={{ can_write: canWrite, statuses }}
            keys={items.map((item) => String(item.id))} busy={progressBusy}
            viewedLabel={t.allViewed} skippedLabel={t.allSkipped}
            onChange={(keys, status) => void changeProgress(keys, status)} /> : null}
          {loading ? <ActivityIndicator accessibilityLabel={t.loading} color={theme.goldDark} /> : null}
          {error ? <View>
            <Text accessibilityRole="alert" style={styles.error}>{t.error}</Text>
            <Pressable accessibilityRole="button" onPress={() => setAttempt((value) => value + 1)}>
              <Text style={styles.action}>{t.retry}</Text>
            </Pressable>
          </View> : null}
          {shortsError ? <Text accessibilityRole="alert" style={styles.error}>{t.shortsError}</Text> : null}
          {!loading && items && !items.length ? <Text style={styles.muted}>{t.empty}</Text> : null}
          {items?.filter((item) => item.media_type !== 'shorts').map(renderItem)}
          {items?.some((item) => item.media_type === 'shorts') ? <View onLayout={(event) => {
            shortsPosition.current = event.nativeEvent.layout.y;
            jumpToTarget();
          }}>
            <Text style={styles.label}>Shorts &amp; Reels</Text>
            <FlatList ref={shortsList} horizontal data={items.filter((item) => item.media_type === 'shorts')}
              renderItem={({ item }) => renderItem(item)} keyExtractor={(item) => String(item.id)}
              getItemLayout={(_, index) => ({ length: shortWidth, offset: shortPadding + (shortWidth + shortGap) * index, index })}
              onLayout={jumpToTarget}
              initialNumToRender={2} maxToRenderPerBatch={2} windowSize={3}
              showsHorizontalScrollIndicator accessibilityLabel="Shorts & Reels" contentContainerStyle={styles.shortsStrip} />
          </View> : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { backgroundColor: theme.surface, borderRadius: 10, padding: 16 },
  narrowMedia: { paddingHorizontal: 0 },
  content: { gap: 8, paddingTop: 10 },
  addButton: { backgroundColor: theme.gold, borderColor: theme.goldDark, justifyContent: 'center' },
  addButtonText: { color: theme.charcoal, fontWeight: '700', textAlign: 'center' },
  reviewHeading: { color: theme.heading, fontSize: 15, fontWeight: '700', lineHeight: 21 },
  reviewQuestion: { color: theme.ink, fontSize: 14, lineHeight: 20 },
  muted: { color: theme.muted, lineHeight: 20 },
  error: { color: theme.error, lineHeight: 20 },
  action: { color: theme.goldDark, letterSpacing: 0.5 },
  label: { color: theme.heading, fontWeight: '600' },
  input: { borderWidth: 1, borderColor: theme.line, borderRadius: 8, padding: 10, color: theme.ink, backgroundColor: theme.surface },
  removeButton: { position: 'absolute', right: 0, top: 0, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  removeIcon: { color: '#b32525', fontSize: 28, fontWeight: '700' },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  shortsStrip: { gap: shortGap, paddingTop: shortPadding, paddingHorizontal: shortPadding, paddingBottom: 8 },
  mediaItem: { gap: 8, padding: 10, borderWidth: 1, borderColor: theme.line, borderRadius: 10, marginBottom: 8 },
  alternateMedia: { backgroundColor: theme.softGold },
  mediaHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  mediaIcon: { width: 30, height: 30 },
  pendingBadge: { position: 'absolute', top: -9, left: -9, minWidth: 22, height: 22,
    borderRadius: 11, overflow: 'hidden', backgroundColor: '#bd3434', color: '#fff',
    textAlign: 'center', fontSize: 12, fontWeight: '700', lineHeight: 22, zIndex: 1 },
  itemPendingBadge: { position: 'absolute', top: -9, right: -9, minWidth: 22, height: 22,
    borderRadius: 11, overflow: 'hidden', backgroundColor: '#bd3434', color: '#fff',
    textAlign: 'center', fontSize: 12, fontWeight: '700', lineHeight: 22, zIndex: 1 },
  shortCard: { width: shortWidth, padding: 10, borderWidth: 1, borderColor: theme.line, borderRadius: 8 },
  choice: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 4 },
  disabled: { opacity: 0.45 },
});
