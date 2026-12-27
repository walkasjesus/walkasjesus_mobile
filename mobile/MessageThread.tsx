import { Fragment, useContext, useEffect, useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import { ActivityIndicator, AppState, Keyboard, Linking, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as Clipboard from 'expo-clipboard';
import type { Language } from './catalog';
import { initialMessagePage, messageLinks, messagePagePath, parseMessagePage } from './conversations';
import type { ConversationMessage } from './conversations';
import { groupRequest, GroupRequestError } from './groups';
import { interactionStyles } from './interactionStyles';
import { messageIsVisible } from './messageVisibility';
import FeedbackDialog from './FeedbackDialog';
import MessagePhoto from './MessagePhoto';
import ReactionPicker from './ReactionPicker';
import Avatar, { useAvatars } from './Avatar';
import { ConversationHeader, DraftPhoto, MessageActions, MessageDay, MessageStamp, messageStyles, ReadReceipt } from './MessagePresentation';
import type { ThreadHeading } from './MessagePresentation';
import { PrivateReplyNavigation } from './PrivateReplyNavigation';
import { useOffline } from './useOffline';
import { blockPage } from './privacyData';
import { messageDay } from './messageDates';
import ReplyQuote from './ReplyQuote';
import ForwardPicker from './ForwardPicker';
import { Text, TextInput } from './ReadableText';
import { theme } from './theme';
import { imageUploadData } from './imageUploads';
import ReportContribution from './ReportContribution';
import type { ReportTarget } from './privacyData';

type Props = {
  token: string; path: string; language: Language; active: boolean; firstUnread: number | null;
  privateChat?: boolean; privatePeerId?: number; canMarkRead?: boolean; onUnreadChanged: () => void;
  heading?: ThreadHeading;
  onReveal?: (y: number, alignment?: 'bottom') => void;
  onMeasureScreen: (callback: (top: number, bottom: number) => void) => void;
};

function accessRevoked(cause: unknown): boolean {
  return cause instanceof GroupRequestError && (cause.status === 401 || cause.status === 403 || cause.status === 404);
}

const copy = {
  en: {
    loading: 'Loading messages…', error: 'Messages could not be loaded or updated. Try again.',
    retry: 'Try again', later: 'Later messages', empty: 'No messages yet.',
    input: 'Your message', send: 'Send', reply: 'Reply', replyPrivate: 'Reply privately', cancel: 'Cancel',
    edit: 'Edit', save: 'Save', remove: 'Delete', confirm: 'Delete this message?',
    confirmGroup: 'Delete this message? Former members may still see their previously accessible version.',
    search: 'Search messages', searchAction: 'Search', clear: 'Clear search', noResults: 'No messages found.',
    readonly: 'You can read your accessible history.',
    sent: 'Sent', read: 'Read by recipient', member: 'Member {id}', whoReacted: 'Who reacted?', hideReactions: 'Hide reactions',
    photo: 'Add photo', photoMessage: 'Photo',
    photoError: 'The photo could not be selected. Choose a JPEG, PNG or WebP up to 10 MB. Large photos are reduced automatically.',
    shared: 'Photos and links', backToMessages: 'Back to messages', sharedEmpty: 'No photos or links on this page.',
    moreShared: 'More photos and links', sharedError: 'Photos and links could not be loaded. Try again.',
    linkError: 'The link could not be opened.',
    actions: 'Message actions', copy: 'Copy', forward: 'Forward', report: 'Report as objectionable',
    avatarError: 'Some avatars could not be loaded.',
  },
  nl: {
    loading: 'Berichten laden…', error: 'Berichten konden niet worden geladen of gewijzigd. Probeer opnieuw.',
    retry: 'Opnieuw proberen', later: 'Latere berichten', empty: 'Nog geen berichten.',
    input: 'Je bericht', send: 'Versturen', reply: 'Antwoord', replyPrivate: 'Antwoord privé', cancel: 'Annuleren',
    edit: 'Bewerken', save: 'Opslaan', remove: 'Verwijderen', confirm: 'Dit bericht verwijderen?',
    confirmGroup: 'Dit bericht verwijderen? Oud-leden kunnen hun eerder toegankelijke versie nog zien.',
    search: 'Berichten zoeken', searchAction: 'Zoeken', clear: 'Zoekopdracht wissen', noResults: 'Geen berichten gevonden.',
    readonly: 'Je kunt je toegankelijke geschiedenis lezen.',
    sent: 'Verstuurd', read: 'Gelezen door ontvanger', member: 'Lid {id}', whoReacted: 'Wie reageerde?', hideReactions: 'Reacties verbergen',
    photo: 'Foto toevoegen', photoMessage: 'Foto',
    photoError: 'De foto kon niet worden gekozen. Kies een JPEG, PNG of WebP van maximaal 10 MB. Grote foto’s worden automatisch verkleind.',
    shared: 'Foto’s en links', backToMessages: 'Terug naar berichten', sharedEmpty: 'Geen foto’s of links op deze pagina.',
    moreShared: 'Meer foto’s en links', sharedError: 'Foto’s en links konden niet worden geladen. Probeer opnieuw.',
    linkError: 'De link kon niet worden geopend.',
    actions: 'Berichtacties', copy: 'Kopiëren', forward: 'Doorsturen', report: 'Als ongewenst melden',
    avatarError: 'Sommige avatars konden niet worden geladen.',
  },
} as const;

export default function MessageThread({ token, path, language, active, firstUnread, privateChat = false, privatePeerId, canMarkRead = true, onUnreadChanged, onReveal, onMeasureScreen, heading }: Props) {
  const t = copy[language];
  const offline = useOffline();
  const replyPrivately = useContext(PrivateReplyNavigation);
  const { height: windowHeight } = useWindowDimensions();
  const [messages, setMessages] = useState<ConversationMessage[]>([]);
  const [remoteCanWrite, setCanWrite] = useState(false);
  const canWrite = remoteCanWrite && !offline.offline;
  const [older, setOlder] = useState(false);
  const [later, setLater] = useState(false);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [viewLatest, setViewLatest] = useState(false);
  const [text, setText] = useState('');
  const [reply, setReply] = useState<ConversationMessage | null>(null);
  const [edit, setEdit] = useState<number | null>(null);
  const [removeId, setRemoveId] = useState<number | null>(null);
  const [pickingPhoto, setPickingPhoto] = useState(false);
  const [photo, setPhoto] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState(false);
  const [linkError, setLinkError] = useState(false);
  const [shared, setShared] = useState(false);
  const [menu, setMenu] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const [blocked, setBlocked] = useState<boolean | null>(null);
  const [blockError, setBlockError] = useState(false);
  const [blockAttempt, setBlockAttempt] = useState(0);
  const [confirmBlock, setConfirmBlock] = useState(false);
  const [sharedMessages, setSharedMessages] = useState<ConversationMessage[]>([]);
  const [sharedMore, setSharedMore] = useState(false);
  const [sharedError, setSharedError] = useState(false);
  const [sharedLoading, setSharedLoading] = useState(false);
  const [expandedEmoji, setExpandedEmoji] = useState<number | null>(null);
  const [reactionPanel, setReactionPanel] = useState<{ id: number; emoji: string | null } | null>(null);
  const [actionsId, setActionsId] = useState<number | null>(null);
  const [forwardId, setForwardId] = useState<number | null>(null);
  const [report, setReport] = useState<ReportTarget | null>(null);
  const [viewingPhoto, setViewingPhoto] = useState(false);
  const [loadingEarlier, setLoadingEarlier] = useState(false);
  const earlierPending = useRef(false);
  const contentHeight = useRef(0);
  const scrollOffset = useRef(0);
  const prepend = useRef<{ height: number; offset: number } | null>(null);
  const bootstrapHistory = useRef(false);
  const pageScope = useRef('');
  pageScope.current = `${token}:${path}:${search}:${active}`;
  const avatars = useAvatars(token, messages.flatMap((message) => [message.user_id, ...message.reactors.map((reactor) => reactor.user_id)]));
  const [foreground, setForeground] = useState(AppState.currentState === 'active');
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const [composerFocused, setComposerFocused] = useState(false);
  const [composerHeight, setComposerHeight] = useState(0);
  const readEnabled = useRef(false);
  readEnabled.current = canMarkRead && (!privateChat || blocked === false) && !confirmBlock &&
    !offline.offline && active && foreground && !keyboardVisible && removeId === null && !loading &&
    !shared && !menu && !viewingPhoto && actionsId === null && forwardId === null && report === null && !pickingPhoto &&
    (typeof document === 'undefined' || document.visibilityState === 'visible');
  const viewport = useRef<ComponentRef<typeof ScrollView>>(null);
  const thread = useRef<ComponentRef<typeof View>>(null);
  const nodes = useRef(new Map<number, ComponentRef<typeof View>>());
  const pendingReads = useRef(new Set<number>());
  const revision = useRef(0);
  const revealPending = useRef(true);
  const initialPageLoaded = useRef(false);
  const scrollEndPending = useRef(false);
  const followLatest = useRef(false);
  const wasActive = useRef(false);
  const currentMessages = useRef(messages);
  currentMessages.current = messages;
  const callback = useRef(onUnreadChanged);
  callback.current = onUnreadChanged;

  useEffect(() => {
    let current = true;
    setBlocked(null);
    setBlockError(false);
    if (privateChat && privatePeerId !== undefined) {
      groupRequest(token, `accounts/blocks/?user_id=${privatePeerId}`).then(blockPage).then((value) => {
        if (current) setBlocked(value.blocks.includes(privatePeerId));
      }).catch((cause) => {
        console.warn('Private blocking status could not be loaded:', cause);
        if (current) setBlockError(true);
      });
    }
    return () => { current = false; };
  }, [privateChat, privatePeerId, token, blockAttempt]);

  async function changeBlock(block: boolean) {
    setConfirmBlock(false);
    await run(async () => {
      await groupRequest(token, block ? 'accounts/blocks/' : `accounts/blocks/${privatePeerId}/`,
        block ? 'POST' : 'DELETE', block ? { user_id: privatePeerId } : undefined);
      setBlocked(block);
      setCanWrite(false);
    });
  }

  function clearRevokedAccess(cause: unknown) {
    if (accessRevoked(cause)) {
      setMessages([]);
      setSharedMessages([]);
      setShared(false);
      setCanWrite(false);
      setPhoto(null);
    }
  }

  useEffect(() => {
    const app = AppState.addEventListener('change', (state) => {
      if (state !== 'active') readEnabled.current = false;
      setForeground(state === 'active');
    });
    const show = Keyboard.addListener('keyboardDidShow', () => { readEnabled.current = false; setKeyboardVisible(true); });
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardVisible(false));
    const visibility = () => {
      if (document.visibilityState !== 'visible') readEnabled.current = false;
      setForeground(AppState.currentState === 'active' && document.visibilityState === 'visible');
    };
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', visibility);
    return () => {
      app.remove(); show.remove(); hide.remove();
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', visibility);
    };
  }, []);

  async function load(cursor?: { before: number } | { after: number }) {
    const data = search
      ? await groupRequest(token, `${path}search/`, 'POST', { q: search, ...cursor })
      : await groupRequest(token, messagePagePath(path, cursor));
    const page = parseMessagePage(data, search || undefined);
    if (privateChat && page.messages.some((item) => typeof item.peer_read !== 'boolean')) {
      throw new Error('Invalid private read receipt');
    }
    return page;
  }

  useEffect(() => {
    if (!active) { wasActive.current = false; return; }
    const opening = !wasActive.current;
    wasActive.current = true;
    let current = true;
    const start = revision.current;
    setLoading(true);
    setError(false);
    setCanWrite(false);
    setMessages([]);
    const anchor = !search && !viewLatest ? firstUnread : null;
    if (opening) {
      revealPending.current = true;
      followLatest.current = anchor === null && !search;
    }
    initialPageLoaded.current = false;
    bootstrapHistory.current = false;
    prepend.current = null;
    contentHeight.current = 0;
    scrollOffset.current = 0;
    scrollEndPending.current = anchor === null && !search;
    initialMessagePage(load, anchor).then(({ page, older: hasOlder, later: hasLater, loadContext }) => {
      if (!current || start !== revision.current) return;
      bootstrapHistory.current = loadContext;
      setMessages(page.messages);
      setCanWrite(page.can_write);
      setOlder(hasOlder);
      setLater(hasLater);
      viewport.current?.scrollTo({ y: 0, animated: false });
    }).catch((cause) => {
      console.warn('Messages could not be loaded:', cause);
      if (current) { clearRevokedAccess(cause); setError(true); }
    }).finally(() => { if (current) { initialPageLoaded.current = true; setLoading(false); } });
    return () => { current = false; };
  }, [active, token, path, search, attempt, viewLatest]);

  useEffect(() => {
    if (!active || loading || !messages.length) return;
    if (bootstrapHistory.current && contentHeight.current > 0) void loadEarlier();
    const frame = requestAnimationFrame(() => {
      if (scrollEndPending.current) {
        viewport.current?.scrollToEnd({ animated: false });
        scrollEndPending.current = false;
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [active, loading, messages]);

  useEffect(() => {
    if (!active || loading || loadingEarlier || (bootstrapHistory.current && messages.length > 0 && older) || !initialPageLoaded.current ||
        !revealPending.current || !onReveal) return;
    let current = true;
    const frame = requestAnimationFrame(() => {
      thread.current?.measureInWindow((_x, y, width, height) => {
        if (current && width > 0 && height > 0) {
          revealPending.current = false;
          onReveal(y + height, 'bottom');
        }
      });
    });
    return () => { current = false; cancelAnimationFrame(frame); };
  }, [active, loading, loadingEarlier, messages, older, canWrite, onReveal]);

  useEffect(() => {
    if (!active || !keyboardVisible || !composerFocused || !onReveal) return;
    let current = true;
    const frame = requestAnimationFrame(() => {
      thread.current?.measureInWindow((_x, y, width, height) => {
        if (current && width > 0 && height > 0) onReveal(y + height, 'bottom');
      });
    });
    return () => { current = false; cancelAnimationFrame(frame); };
  }, [active, keyboardVisible, composerFocused, composerHeight, onReveal]);

  useEffect(() => { if (search) followLatest.current = false; }, [search]);

  useEffect(() => {
    if (!active || loading) return;
    let current = true;
    let running = false;
    async function refresh() {
      if (running || earlierPending.current) return;
      running = true;
      const start = revision.current;
      try {
        const loaded = currentMessages.current;
        if (!loaded.length) {
          const page = await load();
          if (current && revision.current === start) {
            setMessages(page.messages);
            setCanWrite(page.can_write);
            setOlder(page.more);
            setError(false);
          }
          return;
        }
        let cursor = loaded[0].id - 1;
        const fresh: ConversationMessage[] = [];
        let more = true;
        while (more && current && fresh.length < loaded.length + 50) {
          const page = await load({ after: cursor });
          fresh.push(...page.messages);
          more = page.more;
          if (page.messages.length) cursor = page.messages[page.messages.length - 1].id;
          else if (more) throw new Error('Invalid message cursor page');
          if (current && revision.current === start) setCanWrite(page.can_write);
        }
        if (current && revision.current === start) {
          setMessages(fresh);
          setLater(more);
          setError(false);
        }
      } catch (cause) {
        console.warn('Messages could not be refreshed:', cause);
        if (current) { clearRevokedAccess(cause); setError(true); }
      } finally { running = false; }
    }
    const timer = setInterval(() => void refresh(), 15000);
    return () => { current = false; clearInterval(timer); };
  }, [active, loading, token, path, search]);

  useEffect(() => {
    if (!readEnabled.current || !messages.length) return;
    let current = true;
    function checkVisible() {
      const unread = currentMessages.current.filter((item) => !item.own && !item.read && !pendingReads.current.has(item.id));
      if (!unread.length) return;
      viewport.current?.measureInWindow((_x, y, width, height) => {
        if (!current || !readEnabled.current || width <= 0 || height <= 0) return;
        onMeasureScreen((screenTop, screenBottom) => {
          if (!current || !readEnabled.current) return;
          const top = Math.max(0, screenTop, y);
          const bottom = Math.min(windowHeight, screenBottom, y + height);
          if (bottom <= top) return;
          const checks = unread.map((item) => new Promise<number | null>((resolve) => {
            const node = nodes.current.get(item.id);
            if (!node) { resolve(null); return; }
            node.measureInWindow((_mx, my, mw, mh) => {
              resolve(mw > 0 && messageIsVisible(my, mh, top, bottom) ? item.id : null);
            });
          }));
          void Promise.all(checks).then(async (results) => {
            if (!current || !readEnabled.current) return;
            const ids = results.filter((id): id is number => id !== null && !pendingReads.current.has(id));
            if (!ids.length) return;
            ids.forEach((id) => pendingReads.current.add(id));
            try {
              const result = await groupRequest(token, `${path}read/`, 'POST', { ids });
              if (!result || typeof result !== 'object' || !('unread' in result) || typeof result.unread !== 'number' ||
                  !Number.isInteger(result.unread) || result.unread < 0) throw new Error('Invalid read response');
              if (current) {
                revision.current += 1;
                setMessages((items) => items.map((item) => ids.includes(item.id) ? { ...item, read: true } : item));
                callback.current();
              }
            } catch (cause) {
              console.warn('Messages could not be marked read:', cause);
              if (current) setError(true);
            } finally {
              ids.forEach((id) => pendingReads.current.delete(id));
            }
          });
        });
      });
    }
    checkVisible();
    const timer = setInterval(checkVisible, 750);
    return () => { current = false; clearInterval(timer); };
  }, [active, foreground, keyboardVisible, loading, messages, path, token, windowHeight, removeId, shared, viewingPhoto,
    actionsId, forwardId, pickingPhoto, onMeasureScreen, blocked, menu, confirmBlock, canMarkRead]);

  async function loadEarlier() {
    if (earlierPending.current || loading || busy || !older || !messages.length || contentHeight.current <= 0) return;
    bootstrapHistory.current = false;
    earlierPending.current = true;
    setLoadingEarlier(true);
    revision.current += 1;
    const scope = pageScope.current;
    const first = messages[0].id;
    try {
      const page = await load({ before: messages[0].id });
      if (scope !== pageScope.current || currentMessages.current[0]?.id !== first) return;
      prepend.current = { height: contentHeight.current, offset: scrollOffset.current };
      setMessages((items) => [...page.messages, ...items]);
      setOlder(page.more);
      revision.current += 1;
    } catch (cause) {
      console.warn('Earlier messages could not be loaded:', cause);
      clearRevokedAccess(cause);
      setError(true);
    } finally { earlierPending.current = false; setLoadingEarlier(false); }
  }

  async function choosePhoto() {
    setPickingPhoto(true);
    setPhotoError(false);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], base64: true, quality: 0.8 });
      if (result.canceled) return;
      setPhoto(imageUploadData(result.assets[0]));
    } catch (cause) {
      console.warn('Message photo could not be selected:', cause);
      setPhotoError(true);
    } finally { setPickingPhoto(false); }
  }

  async function loadShared(before?: number) {
    if (sharedLoading) return;
    setSharedLoading(true);
    setSharedError(false);
    try {
      const page = parseMessagePage(await groupRequest(token, messagePagePath(path, before ? { before } : undefined)));
      setSharedMessages((items) => before ? [...page.messages, ...items] : page.messages);
      setSharedMore(page.more);
    } catch (cause) {
      console.warn('Shared photos and links could not be loaded:', cause);
      clearRevokedAccess(cause);
      setSharedError(true);
      if (accessRevoked(cause)) setError(true);
    } finally { setSharedLoading(false); }
  }

  async function openLink(url: string) {
    setLinkError(false);
    try { await Linking.openURL(url); }
    catch (cause) { console.warn('Message link could not be opened:', cause); setLinkError(true); }
  }

  function links(message: ConversationMessage) {
    return messageLinks(message.text).map((url) => <Pressable key={url} accessibilityRole="link"
      accessibilityLabel={url} onPress={() => void openLink(url)}>
      <Text style={styles.action}>{url}</Text>
    </Pressable>);
  }

  async function run(action: () => Promise<void>, reload = true) {
    if (busy) return;
    setBusy(true);
    setError(false);
    try {
      await action();
      if (reload) { revision.current += 1; setAttempt((value) => value + 1); }
      callback.current();
    } catch (cause) {
      console.warn('Message operation failed:', cause);
      setError(true);
    } finally { setBusy(false); }
  }

  function button(label: string, action: () => void, disabled = false) {
    return <Pressable accessibilityRole="button" disabled={busy || disabled} onPress={action}
      style={[interactionStyles.bar, (busy || disabled) && styles.disabled]}>
      <Text style={interactionStyles.barLabel}>{label}</Text>
    </Pressable>;
  }

  return <View ref={thread} collapsable={false} style={styles.container}>
    {heading ? <ConversationHeader {...heading} language={language} menuOpen={menu} onMenu={() => setMenu(!menu)} /> : null}
    {menu ? <MessageActions language={language} onClose={() => setMenu(false)} actions={[
      { label: t.searchAction, onPress: () => { setMenu(false); setShared(false); setShowSearch(true); } },
      { label: t.shared, onPress: () => { setMenu(false); setShared(true); setSharedMessages([]); void loadShared(); } },
      ...(privateChat && blocked !== null ? [{
        label: language === 'nl' ? blocked ? 'Account deblokkeren' : 'Account blokkeren' : blocked ? 'Unblock account' : 'Block account',
        disabled: busy || offline.offline, onPress: () => {
          setMenu(false);
          if (blocked) void changeBlock(false);
          else setConfirmBlock(true);
        },
      }] : []),
      ...(heading?.actions ?? []).map((action) => ({ ...action, onPress: () => { setMenu(false); action.onPress(); } })),
    ]} /> : null}
    <FeedbackDialog language={language} message={!confirmBlock ? '' : language === 'nl'
      ? 'Dit account blokkeren? Nieuwe privéberichten en bijbehorende meldingen stoppen in beide richtingen. Bestaande geschiedenis en groepsbijdragen blijven zichtbaar.'
      : 'Block this account? New private messages and their notifications stop in both directions. Existing history and group contributions remain visible.'}
      onClose={() => setConfirmBlock(false)} onConfirm={() => void changeBlock(true)} />
    {blockError ? <View><Text accessibilityRole="alert" style={styles.error}>{language === 'nl'
      ? 'Blokkeerinstellingen konden niet worden geladen.' : 'Blocking settings could not be loaded.'}</Text>
      {button(t.retry, () => setBlockAttempt((value) => value + 1))}
    </View> : null}
    <FeedbackDialog language={language} message={removeId === null ? '' : privateChat ? t.confirm : t.confirmGroup}
      onClose={() => setRemoveId(null)} onConfirm={() => {
        if (removeId !== null) void run(() => groupRequest(token, path, 'DELETE', { id: removeId }).then(() => {}));
        setRemoveId(null);
      }} />
    {shared ? button(t.backToMessages, () => setShared(false)) : !heading ? <Pressable accessibilityRole="button" accessibilityLabel={language === 'nl' ? 'Gespreksopties' : 'Conversation options'}
      onPress={() => setMenu(true)} style={styles.options}><Text style={styles.composerIcon}>⋯</Text></Pressable> : null}
    {linkError ? <Text accessibilityRole="alert" style={styles.error}>{t.linkError}</Text> : null}
    {shared ? <>
      {sharedLoading ? <ActivityIndicator accessibilityLabel={t.loading} color={theme.goldDark} /> : null}
      {sharedError ? <View><Text accessibilityRole="alert" style={styles.error}>{t.sharedError}</Text>
        {button(t.retry, () => void loadShared(sharedMessages[0]?.id))}
      </View> : null}
      {!sharedLoading && !sharedError && !sharedMessages.some((message) => message.has_image || messageLinks(message.text).length)
        ? <Text style={styles.muted}>{t.sharedEmpty}</Text> : null}
      {[...sharedMessages].reverse().filter((message) => message.has_image || messageLinks(message.text).length).map((message) =>
        <View key={message.id} style={[messageStyles.bubble, message.own && messageStyles.own]}>
          <Text style={styles.meta}>{message.name || t.member.replace('{id}', String(message.user_id))}</Text>
          {message.has_image ? <MessagePhoto token={token} path={`${path}${message.id}/image/`} language={language}
            active={active && foreground} /> : null}
          {links(message)}
        </View>)}
      {sharedMore && sharedMessages.length ? button(t.moreShared, () => void loadShared(sharedMessages[0].id), sharedLoading) : null}
    </> : <>
    {showSearch ? <>
    <TextInput accessibilityLabel={t.search} placeholder={t.search} value={query} onChangeText={setQuery} maxLength={200} style={styles.input} />
    {button(t.searchAction, () => setSearch(query.trim()), !query.trim())}
    {button(t.clear, () => { setSearch(''); setQuery(''); setShowSearch(false); })}
    </> : null}
    {!canWrite && !loading && !error ? <Text style={styles.muted}>{t.readonly}</Text> : null}
    {loading ? <ActivityIndicator accessibilityLabel={t.loading} color={theme.goldDark} /> : null}
    {error ? <View><Text accessibilityRole="alert" style={styles.error}>{t.error}</Text>
      {button(t.retry, () => setAttempt((value) => value + 1))}
    </View> : null}
    {avatars.error ? <Text accessibilityRole="alert" style={styles.error}>{t.avatarError}</Text> : null}
    {loadingEarlier ? <ActivityIndicator accessibilityLabel={t.loading} color={theme.goldDark} /> : null}
    <ScrollView ref={viewport} style={styles.timeline} nestedScrollEnabled scrollEventThrottle={32}
      keyboardShouldPersistTaps="handled"
      onScrollBeginDrag={() => { followLatest.current = false; }}
      onLayout={() => {
        if (followLatest.current && !loading && initialPageLoaded.current) viewport.current?.scrollToEnd({ animated: false });
      }}
      onScroll={(event) => {
        const next = event.nativeEvent.contentOffset.y;
        const upward = next < scrollOffset.current;
        scrollOffset.current = next;
        if (upward && !loading && initialPageLoaded.current) followLatest.current = false;
        if (upward && next < 80) void loadEarlier();
      }} onContentSizeChange={(_width, height) => {
        contentHeight.current = height;
        if (prepend.current) {
          const next = prepend.current.offset + height - prepend.current.height;
          prepend.current = null;
          scrollOffset.current = next;
          viewport.current?.scrollTo({ y: next, animated: false });
        } else if (height > 0 && older && (bootstrapHistory.current || height < 420)) void loadEarlier();
        if (followLatest.current && !loading && initialPageLoaded.current) viewport.current?.scrollToEnd({ animated: false });
      }}>
      {!loading && !error && !messages.length ? <Text style={styles.muted}>{search ? t.noResults : t.empty}</Text> : null}
      {messages.map((message, index) => <Fragment key={message.id}>
        {index === 0 || messageDay(message.created_at) !== messageDay(messages[index - 1].created_at)
          ? <MessageDay createdAt={message.created_at} language={language} /> : null}
        <Pressable accessibilityRole="button" accessibilityLabel={`${t.actions}: ${message.text || t.photoMessage}`}
        accessibilityState={{ expanded: actionsId === message.id }}
        onLongPress={() => setActionsId(message.id)}
        accessibilityActions={[{ name: 'activate', label: t.actions }]}
        onAccessibilityAction={() => setActionsId(message.id)}
        onPress={(event) => {
          if (event.target === event.currentTarget && 'detail' in event.nativeEvent && event.nativeEvent.detail === 0) setActionsId(message.id);
        }}
        ref={(node) => { if (node) nodes.current.set(message.id, node); else nodes.current.delete(message.id); }}
        style={[messageStyles.bubble, message.own && messageStyles.own, message.read && messageStyles.read]}>
        <View style={styles.messageHeader}>
          <Avatar name={message.name} data={avatars.values[message.user_id]} />
          <Text style={[styles.meta, styles.author]}>{message.name || t.member.replace('{id}', String(message.user_id))}</Text>
        </View>
        {message.reply ? <ReplyQuote language={language} name={message.reply.name || t.member.replace('{id}', String(message.reply.user_id))}
          text={message.reply.text} hasImage={message.reply.has_image} /> : null}
        {message.has_image ? <MessagePhoto token={token} path={`${path}${message.id}/image/`} language={language}
          active={active && foreground && !pickingPhoto && removeId === null}
          onOpenChange={setViewingPhoto} onLongPress={() => setActionsId(message.id)} /> : null}
        {message.text ? <Text>{message.text}</Text> : null}
        {links(message)}
        {Object.keys(message.reactions).length ? <ReactionPicker language={language} reactions={message.reactions} ownReaction={message.own_reaction}
          canWrite={canWrite} disabled={busy} expanded={expandedEmoji === message.id}
          onlyUsed reactors={message.reactors} avatars={avatars.values}
          onExpand={() => setExpandedEmoji(expandedEmoji === message.id ? null : message.id)}
          onFocusReaction={(emoji) => setReactionPanel({ id: message.id, emoji })}
          onBlurReaction={(emoji) => setReactionPanel((current) =>
            current?.id === message.id && current.emoji === emoji ? null : current)}
          onReact={(reaction) => void run(() => groupRequest(token, path, 'PUT', {
            id: message.id, emoji: message.own_reaction === reaction ? '' : reaction,
          }).then(() => {}))} /> : null}
        {actionsId === message.id ? <MessageActions language={language} onClose={() => setActionsId(null)} actions={[
          ...(canWrite ? [{ label: t.reply, onPress: () => { setActionsId(null); setEdit(null); setReply(message); setText(''); } }] : []),
          ...(!message.own && !offline.offline && (privateChat || replyPrivately) ? [{ label: t.replyPrivate, onPress: () => {
            setActionsId(null);
            if (privateChat) { setEdit(null); setReply(message); setText(''); }
            else replyPrivately?.(message.user_id);
          }, disabled: privateChat && !canWrite }] : []),
          { label: t.forward, onPress: () => { setForwardId(message.id); setActionsId(null); } },
          ...(message.text ? [{ label: t.copy, onPress: () => {
            void Clipboard.setStringAsync(message.text).then(() => setActionsId(null)).catch((cause) => {
              console.warn('Message could not be copied:', cause); setError(true);
            });
          } }] : []),
          ...(canWrite && message.own ? [
            { label: t.edit, onPress: () => { setActionsId(null); setReply(null); setEdit(message.id); setText(message.text); } },
          ] : []),
          ...(message.own && !offline.offline && (canWrite || privateChat) ? [
            { label: t.remove, onPress: () => { setActionsId(null); setRemoveId(message.id); } },
          ] : []),
          ...(!offline.offline ? [{ label: t.report, onPress: () => {
            setActionsId(null); setReport({ kind: privateChat ? 'private' : 'channel', id: message.id, text: message.text,
              imagePath: message.has_image ? `${path}${message.id}/image/` : undefined });
          } }] : []),
        ]}>
          {canWrite ? <ReactionPicker language={language} reactions={message.reactions} ownReaction={message.own_reaction}
            canWrite disabled={busy} expanded={expandedEmoji === message.id}
            onExpand={() => setExpandedEmoji(expandedEmoji === message.id ? null : message.id)}
            onReact={(reaction) => { setActionsId(null); void run(() => groupRequest(token, path, 'PUT', {
              id: message.id, emoji: message.own_reaction === reaction ? '' : reaction,
            }).then(() => {})); }} /> : null}
        </MessageActions> : null}
        {report?.id === message.id ? <ReportContribution token={token} language={language} target={report} onClose={() => setReport(null)} /> : null}
        {forwardId === message.id ? <ForwardPicker token={token} language={language} text={message.text}
          imagePath={message.has_image ? `${path}${message.id}/image/` : undefined}
          onClose={() => setForwardId(null)} /> : null}
        {message.reactors.length ? <Pressable accessibilityRole="button"
          accessibilityState={{ expanded: reactionPanel?.id === message.id && reactionPanel.emoji === null }}
          onPress={() => setReactionPanel((current) => current?.id === message.id && current.emoji === null
            ? null : { id: message.id, emoji: null })}>
          <Text style={styles.meta}>{reactionPanel?.id === message.id && reactionPanel.emoji === null ? t.hideReactions : t.whoReacted}</Text>
        </Pressable> : null}
        {reactionPanel?.id === message.id ? message.reactors.filter((item) =>
          reactionPanel.emoji === null || reactionPanel.emoji === item.emoji).map((item) =>
          <Text key={item.user_id} style={styles.meta}>{item.emoji} {item.name?.trim() || t.member.replace('{id}', String(item.user_id))}</Text>) : null}
        <MessageStamp createdAt={message.created_at} language={language}
          receipt={privateChat && message.own ? <ReadReceipt read={!!message.peer_read} label={message.peer_read ? t.read : t.sent} /> : undefined} />
      </Pressable></Fragment>)}
    </ScrollView>
    {later && messages.length ? button(t.later, () => void run(async () => {
      const page = await load({ after: messages[messages.length - 1].id });
      setMessages((items) => [...items, ...page.messages]);
      setLater(page.more);
    }, false)) : null}
    {canWrite ? <>
      {reply ? <ReplyQuote language={language} name={reply.name || t.member.replace('{id}', String(reply.user_id))}
        text={reply.text} hasImage={reply.has_image} /> : null}
      {reply || edit !== null ? button(t.cancel, () => { setText(''); setReply(null); setEdit(null); setPhoto(null); }) : null}
      <View style={messageStyles.composer} onLayout={(event) => setComposerHeight(event.nativeEvent.layout.height)}>
        {edit === null ? <Pressable accessibilityRole="button" accessibilityLabel={t.photo} disabled={busy || pickingPhoto}
          onPress={() => void choosePhoto()} style={messageStyles.composerButton}>
          <Text accessible={false} style={styles.composerIcon}>📎</Text>
        </Pressable> : null}
        <View style={messageStyles.composerField}>
          {photo && edit === null ? <DraftPhoto image={photo} language={language} disabled={busy}
            onRemove={() => setPhoto(null)} /> : null}
          <TextInput accessibilityLabel={t.input} placeholder={t.input} value={text} onChangeText={setText}
            onFocus={() => setComposerFocused(true)} onBlur={() => setComposerFocused(false)}
            multiline maxLength={5000} style={messageStyles.draftInput} />
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={edit === null ? t.send : t.save}
          disabled={busy || (!text.trim() && (edit !== null || !photo))}
          onPress={() => void run(async () => {
            const sending = edit === null;
            await groupRequest(token, path, edit === null ? 'POST' : 'PATCH',
              edit === null ? { text, reply_to: reply?.id ?? null, ...(photo ? { image: photo, rights_confirmed: true } : {}) } : { id: edit, text });
            if (sending) {
              revealPending.current = true;
              initialPageLoaded.current = false;
              followLatest.current = !search;
            }
            if (sending && !search) setViewLatest(true);
            setText(''); setReply(null); setEdit(null); setPhoto(null);
          })} style={[messageStyles.composerButton, (busy || (!text.trim() && (edit !== null || !photo))) && styles.disabled]}>
          <Text accessible={false} style={styles.composerIcon}>➤</Text>
        </Pressable>
      </View>
      {photoError ? <Text accessibilityRole="alert" style={styles.error}>{t.photoError}</Text> : null}
    </> : null}
    </>}
  </View>;
}

const styles = StyleSheet.create({
  container: { gap: 10 },
  options: { minHeight: 44, padding: 8, alignSelf: 'flex-end', justifyContent: 'center' },
  timeline: { maxHeight: 420 },
  messageHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  author: { flex: 1 },
  meta: { color: theme.muted, fontSize: 13 },
  muted: { color: theme.muted },
  error: { color: theme.error },
  action: { color: theme.goldDark, paddingVertical: 6 },
  input: { borderWidth: 1, borderColor: theme.line, borderRadius: 8, padding: 10, color: theme.ink, backgroundColor: theme.surface },
  disabled: { opacity: 0.5 },
  composerIcon: { color: theme.goldDark, fontSize: 22 },
});
