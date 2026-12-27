import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Platform, Pressable, StyleSheet, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import type { Language } from './catalog';
import { channelIcons, parseConversation, parseConversationList } from './conversations';
import type { ChannelIcon, Conversation } from './conversations';
import FeedbackDialog from './FeedbackDialog';
import { groupRequest } from './groups';
import type { Treatment } from './groups';
import { interactionStyles } from './interactionStyles';
import MessageThread from './MessageThread';
import { imageUploadData } from './imageUploads';
import { parseGroupMediaImage } from './mediaInteractions';
import { useNotificationSettings } from './notifications';
import { Text, TextInput } from './ReadableText';
import { theme } from './theme';
import { CornerBadge } from './StatusIndicators';
import { MessageActions } from './MessagePresentation';

const copy = {
  en: {
    messages: 'Channels', help: 'Choose a channel or start a conversation about a group step.',
    empty: 'No channels yet.', channel: 'New channel', create: 'Create channel', step: 'Step {number}: {title}',
    loading: 'Loading channels…', error: 'Could not load or update channels. Try again.',
    retry: 'Try again', unreadOne: '1 unread message', unread: '{count} unread messages',
    chooseIcon: 'Channel icon', chat: 'Chat', prayer: 'Prayer', book: 'Book', heart: 'Heart', people: 'People',
    chooseImage: 'Choose channel image', imageChosen: 'Channel image selected', retryImage: 'Retry image upload',
    confirmImage: 'Replace the current channel image for the group?',
    imageError: 'The channel image could not be loaded or saved. Choose a JPEG, PNG or WebP up to 10 MB. Large photos are reduced automatically.',
    options: 'Channel options', closeOptions: 'Close channel options', edit: 'Edit channel', save: 'Save',
    cancel: 'Cancel', pin: 'Pin for the group', unpin: 'Unpin for the group', pinned: 'Pinned',
    name: 'Channel name', updateServer: 'Update the app server to edit or pin channels.',
  },
  nl: {
    messages: 'Kanalen', help: 'Kies een kanaal of begin een gesprek over een groepsstap.',
    empty: 'Nog geen kanalen.', channel: 'Nieuw kanaal', create: 'Kanaal maken', step: 'Stap {number}: {title}',
    loading: 'Kanalen laden…', error: 'Kanalen konden niet worden geladen of gewijzigd. Probeer opnieuw.',
    retry: 'Opnieuw proberen', unreadOne: '1 ongelezen bericht', unread: '{count} ongelezen berichten',
    chooseIcon: 'Kanaalpictogram', chat: 'Gesprek', prayer: 'Gebed', book: 'Boek', heart: 'Hart', people: 'Mensen',
    chooseImage: 'Kanaalafbeelding kiezen', imageChosen: 'Kanaalafbeelding gekozen', retryImage: 'Afbeelding opnieuw uploaden',
    confirmImage: 'De huidige kanaalafbeelding voor de groep vervangen?',
    imageError: 'De kanaalafbeelding kon niet worden geladen of opgeslagen. Kies een JPEG, PNG of WebP van maximaal 10 MB. Grote foto’s worden automatisch verkleind.',
    options: 'Kanaalopties', closeOptions: 'Kanaalopties sluiten', edit: 'Kanaal wijzigen', save: 'Opslaan',
    cancel: 'Annuleren', pin: 'Vastpinnen voor de groep', unpin: 'Losmaken voor de groep', pinned: 'Vastgepind',
    name: 'Kanaalnaam', updateServer: 'Werk de appserver bij om kanalen te wijzigen of vast te pinnen.',
  },
} as const;

const iconImages: Record<ChannelIcon, string> = { chat: '💬', prayer: '🙏', book: '📖', heart: '❤️', people: '👥' };

function ChannelAvatar({ item, token, path, drawing, language }: {
  item: Conversation; token: string; path: string; drawing?: string; language: Language;
}) {
  const [image, setImage] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    setImage(null);
    setFailed(false);
    if (item.image_updated_at) {
      groupRequest(token, `${path}${item.id}/image/`).then(parseGroupMediaImage).then((value) => {
        if (current) setImage(value);
      }).catch((cause) => {
        console.warn('Channel image could not be loaded:', cause);
        if (current) setFailed(true);
      });
    }
    return () => { current = false; };
  }, [token, path, item.id, item.image_updated_at, attempt]);
  return <View>
    {drawing || image ? <Image source={{ uri: drawing || image || '' }} style={styles.image} accessible={false} /> :
      <Text accessible={false} style={styles.icon}>{iconImages[item.icon]}</Text>}
    {failed ? <Pressable accessibilityRole="button" accessibilityLabel={`${copy[language].imageError} ${copy[language].retry}`}
      onPress={(event) => { event.stopPropagation(); setAttempt((value) => value + 1); }}><Text style={styles.error}>!</Text></Pressable> : null}
  </View>;
}

type Props = {
  token: string; groupId: number; language: Language; leader: boolean; treatments: Treatment[]; active: boolean;
  onUnreadChanged?: () => void;
  onThreadChange?: (open: boolean) => void;
  onRevealThread?: (y: number, alignment?: 'bottom') => void;
  onMeasureScreen: (callback: (top: number, bottom: number) => void) => void;
};

export default function GroupConversations({ token, groupId, language, leader, treatments, active, onUnreadChanged, onRevealThread, onMeasureScreen, onThreadChange }: Props) {
  const t = copy[language];
  const { values: preferences } = useNotificationSettings();
  const [conversations, setConversations] = useState<Conversation[] | null>(null);
  const [selected, setSelected] = useState<Conversation | null>(null);
  const [canWrite, setCanWrite] = useState(false);
  const [managementSupported, setManagementSupported] = useState(false);
  const [actions, setActions] = useState<{ item: Conversation } | { step: Treatment } | null>(null);
  const [editing, setEditing] = useState<Conversation | null>(null);
  const [editName, setEditName] = useState('');
  const [editIcon, setEditIcon] = useState<ChannelIcon>('chat');
  const [channel, setChannel] = useState('');
  const [icon, setIcon] = useState<ChannelIcon>('chat');
  const [pendingImage, setPendingImage] = useState<string | null>(null);
  const [confirmImage, setConfirmImage] = useState(false);
  const [pickingImage, setPickingImage] = useState(false);
  const [imageError, setImageError] = useState(false);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const imageAfterActions = useRef<Conversation | null>(null);
  const listRevision = useRef(0);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const base = `groups/${groupId}/conversations/`;

  useEffect(() => {
    onThreadChange?.(selected !== null);
    return () => onThreadChange?.(false);
  }, [selected !== null, onThreadChange]);

  useEffect(() => {
    if (!actions && Platform.OS !== 'ios') finishActionModal();
  }, [actions]);

  useEffect(() => {
    if (!active || selected) { setLoading(false); return; }
    let current = true;
    let running = false;
    async function refresh(initial = false) {
      if (running) return;
      running = true;
      const revision = listRevision.current;
      if (initial) setLoading(true);
      try {
        const result = parseConversationList(await groupRequest(token, base));
        if (current && revision === listRevision.current) { setConversations(result.conversations); setCanWrite(result.can_write);
          setManagementSupported(result.channel_management === true); setError(false); }
      } catch (cause) {
        console.warn('Channels could not be loaded:', cause);
        if (current && revision === listRevision.current) { setConversations(null); setCanWrite(false); setError(true); }
      } finally {
        running = false;
        if (current && initial) setLoading(false);
      }
    }
    void refresh(true);
    const timer = setInterval(() => void refresh(), 15000);
    return () => { current = false; clearInterval(timer); };
  }, [active, selected, token, base, attempt]);

  async function run(action: () => Promise<void>) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError(false);
    try { await action(); }
    catch (cause) { console.warn('Channel operation failed:', cause); setError(true); }
    finally { pending.current = false; setBusy(false); }
  }

  async function uploadImage(item: Conversation, image: string) {
    await groupRequest(token, `${base}${item.id}/image/`, 'PUT', { image, rights_confirmed: true });
    const updated = parseConversationList(await groupRequest(token, base)).conversations.find((entry) => entry.id === item.id);
    if (!updated) throw new Error('Updated channel is unavailable');
    setSelected(updated);
    setPendingImage(null);
    setImageError(false);
  }

  async function chooseImage(target = selected) {
    if (pending.current) return;
    pending.current = true;
    setPickingImage(true);
    setBusy(true);
    setImageError(false);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], base64: true, quality: 0.8 });
      if (result.canceled) return;
      const image = imageUploadData(result.assets[0]);
      setPendingImage(image);
      if (target) await uploadImage(target, image);
    } catch (cause) {
      console.warn('Channel image could not be selected or uploaded:', cause);
      setImageError(true);
    } finally {
      pending.current = false;
      setPickingImage(false);
      setBusy(false);
    }
  }

  function finishActionModal() {
    const item = imageAfterActions.current;
    if (!item) return;
    imageAfterActions.current = null;
    if (item.image_updated_at) setConfirmImage(true);
    else void chooseImage(item);
  }

  function button(label: string, action: () => void, disabled = false) {
    return <Pressable accessibilityRole="button" disabled={busy || disabled} onPress={action}
      style={[interactionStyles.bar, (busy || disabled) && styles.disabled]}>
      <Text style={interactionStyles.barLabel}>{label}</Text>
    </Pressable>;
  }

  const uniqueSteps = treatments.filter((treatment, index) =>
    treatments.findIndex((other) => other.step_id === treatment.step_id) === index);
  const title = (item: Conversation) => item.step_id === null ? item.name : t.step
    .replace('{number}', String(item.step_id))
    .replace('{title}', treatments.find((treatment) => treatment.step_id === item.step_id)?.content[language].title ?? '');

  async function updateChannel(item: Conversation, changes: { name?: string; icon?: ChannelIcon; is_pinned?: boolean }) {
    listRevision.current += 1;
    const updated = parseConversation(await groupRequest(token, `${base}${item.id}/`, 'PATCH', changes));
    if ((changes.name !== undefined && updated.name !== changes.name.trim()) ||
        (changes.icon !== undefined && updated.icon !== changes.icon) ||
        (changes.is_pinned !== undefined && updated.is_pinned !== changes.is_pinned)) {
      throw new Error('The server did not apply the channel update');
    }
    const result = parseConversationList(await groupRequest(token, base));
    if (result.channel_management !== true) throw new Error('Channel management is unavailable');
    listRevision.current += 1;
    setConversations(result.conversations);
  }

  function optionButton(open: () => void, label: string) {
    return <Pressable accessibilityRole="button" accessibilityLabel={`${t.options}: ${label}`}
      disabled={busy} onPress={open} style={styles.options}><Text accessible={false} style={styles.optionsText}>⋯</Text></Pressable>;
  }

  return <View style={styles.container}>
    <FeedbackDialog language={language} message={confirmImage ? t.confirmImage : ''}
      onClose={() => setConfirmImage(false)} onConfirm={() => { setConfirmImage(false); void chooseImage(); }} />
    {!selected ? <Text accessibilityRole="header" style={styles.heading}>{t.messages}</Text> : null}
    {imageError ? <Text accessibilityRole="alert" style={styles.error}>{t.imageError}</Text> : null}
    {loading ? <ActivityIndicator accessibilityLabel={t.loading} color={theme.goldDark} /> : null}
    {error ? <View><Text accessibilityRole="alert" style={styles.error}>{t.error}</Text>
      {button(t.retry, () => setAttempt((value) => value + 1))}
    </View> : null}
    {!selected && leader && canWrite && conversations && !managementSupported ?
      <Text accessibilityRole="alert" style={styles.error}>{t.updateServer}</Text> : null}
    <MessageActions language={language} closeLabel={t.closeOptions} visible={actions !== null}
      keyboardAware={editing !== null} onDismiss={finishActionModal}
      onClose={() => { if (!busy) { setActions(null); setEditing(null); setError(false); } }} actions={actions && !editing ? [
      ...('item' in actions && actions.item.step_id === null ? [{
        label: t.edit, onPress: () => {
          setEditName(actions.item.name); setEditIcon(actions.item.icon); setEditing(actions.item);
        },
      }, {
        label: t.chooseImage, onPress: () => {
          const item = actions.item;
          setActions(null); setSelected(item);
          if (Platform.OS === 'web') {
            if (item.image_updated_at) setConfirmImage(true); else void chooseImage(item);
          } else imageAfterActions.current = item;
        },
      }] : []),
      { label: 'item' in actions && actions.item.is_pinned ? t.unpin : t.pin, onPress: () => {
        const target = actions; setActions(null);
        void run(async () => {
          const item = 'item' in target ? target.item : parseConversation(await groupRequest(token,
            `groups/${groupId}/steps/${target.step.step_id}/conversation/`, 'POST'));
          await updateChannel(item, { is_pinned: !item.is_pinned });
        });
      } },
    ] : []}>
      {editing ? <View style={styles.editor}>
        <Text accessibilityRole="header" style={styles.heading}>{t.edit}</Text>
        <TextInput accessibilityLabel={t.name} value={editName} onChangeText={setEditName} maxLength={100} style={styles.input} />
        <Text>{t.chooseIcon}</Text>
        <View accessibilityRole="radiogroup" style={styles.icons}>{channelIcons.map((item) => <Pressable key={item}
          accessibilityRole="radio" accessibilityLabel={t[item]} accessibilityState={{ checked: editIcon === item }}
          disabled={busy} onPress={() => setEditIcon(item)} style={[styles.iconChoice, editIcon === item && styles.iconSelected]}>
          <Text>{iconImages[item]}</Text>
        </Pressable>)}</View>
        {error ? <Text accessibilityRole="alert" style={styles.error}>{t.error}</Text> : null}
        {button(t.save, () => { if (editing) void run(async () => {
          await updateChannel(editing, { name: editName, icon: editIcon }); setEditing(null); setActions(null);
        }); }, !editName.trim())}
        {button(t.cancel, () => { setEditing(null); setActions(null); setError(false); })}
      </View> : null}
    </MessageActions>
    {selected ? <>
      <MessageThread key={selected.id} token={token} path={`${base}${selected.id}/messages/`} language={language}
        heading={{ title: title(selected),
          avatar: <ChannelAvatar item={selected} token={token} path={base}
            drawing={treatments.find((item) => item.step_id === selected.step_id)?.content[language].drawing?.url} language={language} />,
          onBack: () => { setSelected(null); setPendingImage(null); setImageError(false); },
          actions: leader && canWrite && selected.step_id === null ? [
            { label: t.chooseImage, onPress: () => selected.image_updated_at ? setConfirmImage(true) : void chooseImage(), disabled: busy },
            ...(pendingImage ? [{ label: t.retryImage, onPress: () => void run(async () => uploadImage(selected, pendingImage)), disabled: busy }] : []),
          ] : [],
        }}
        active={active && !confirmImage && !pickingImage} firstUnread={selected.first_unread} onUnreadChanged={() => onUnreadChanged?.()}
        onReveal={onRevealThread} onMeasureScreen={onMeasureScreen} />
    </> : <>
      <Text style={styles.muted}>{t.help}</Text>
      {conversations && !conversations.length && !uniqueSteps.length ? <Text style={styles.muted}>{t.empty}</Text> : null}
      {conversations?.map((item) => {
        const step = treatments.find((treatment) => treatment.step_id === item.step_id)?.content[language];
        const unread = preferences?.group_messages ? item.unread : 0;
        const manage = leader && canWrite && managementSupported;
        const label = title(item);
        return <View key={item.id} style={[interactionStyles.bar, styles.channel]}>
          <Pressable accessibilityRole="button" onPress={() => setSelected(item)}
            onLongPress={manage ? () => setActions({ item }) : undefined}
            accessibilityLabel={`${label}${item.is_pinned ? `, ${t.pinned}` : ''}${unread ? `, ${unread === 1 ? t.unreadOne : t.unread.replace('{count}', String(unread))}` : ''}`}
            style={styles.channelContent}>
            <ChannelAvatar item={item} token={token} path={base} drawing={step?.drawing?.url} language={language} />
            <Text style={[interactionStyles.barLabel, styles.channelLabel]}>{label}</Text>
            {item.is_pinned ? <Text accessibilityLabel={t.pinned}>📌</Text> : null}
            <CornerBadge count={unread} />
          </Pressable>
          {manage ? optionButton(() => setActions({ item }), label) : null}
        </View>;
      })}
      {canWrite && uniqueSteps.filter((item) => !conversations?.some((conversation) => conversation.step_id === item.step_id))
        .map((item) => {
          const label = t.step.replace('{number}', String(item.step_id)).replace('{title}', item.content[language].title);
          const manage = leader && managementSupported;
          return <View key={item.step_id} style={[interactionStyles.bar, styles.channel, busy && styles.disabled]}>
            <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={busy} style={styles.channelContent}
              onLongPress={manage ? () => setActions({ step: item }) : undefined}
              onPress={() => void run(async () => setSelected(parseConversation(await groupRequest(token,
                `groups/${groupId}/steps/${item.step_id}/conversation/`, 'POST'))))}>
              {item.content[language].drawing ? <Image source={{ uri: item.content[language].drawing.url }} style={styles.image} accessible={false} /> :
                <Text accessible={false} style={styles.icon}>💬</Text>}
              <Text style={[interactionStyles.barLabel, styles.channelLabel]}>{label}</Text>
            </Pressable>
            {manage ? optionButton(() => setActions({ step: item }), label) : null}
          </View>;
        })}
      {leader && canWrite ? <>
        <TextInput accessibilityLabel={t.channel} placeholder={t.channel} value={channel} onChangeText={setChannel}
          maxLength={100} style={styles.input} />
        <Text>{t.chooseIcon}</Text>
        <View accessibilityRole="radiogroup" style={styles.icons}>{channelIcons.map((item) => <Pressable key={item} accessibilityRole="radio"
          accessibilityLabel={t[item]} accessibilityState={{ checked: icon === item }} aria-checked={icon === item} onPress={() => setIcon(item)}
          style={[styles.iconChoice, icon === item && styles.iconSelected]}><Text>{iconImages[item]}</Text></Pressable>)}</View>
        {button(t.chooseImage, () => void chooseImage())}
        {pendingImage ? <Text>{t.imageChosen}</Text> : null}
        {button(t.create, () => void run(async () => {
          const created = parseConversation(await groupRequest(token, base, 'POST', { name: channel, icon }));
          setSelected(created);
          setChannel('');
          if (pendingImage) {
            try { await uploadImage(created, pendingImage); }
            catch (cause) { console.warn('Channel image upload failed:', cause); setImageError(true); }
          }
        }), !channel.trim())}
      </> : null}
    </>}
  </View>;
}

const styles = StyleSheet.create({
  container: { gap: 10 },
  heading: { fontSize: 22, fontWeight: '700', color: theme.ink },
  muted: { color: theme.muted },
  error: { color: theme.error },
  input: { borderWidth: 1, borderColor: theme.line, borderRadius: 8, padding: 10, color: theme.ink, backgroundColor: theme.surface },
  channel: { position: 'relative', flexDirection: 'row', alignItems: 'center', gap: 4, paddingRight: 6 },
  channelContent: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  channelLabel: { flex: 1 },
  options: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  optionsText: { color: theme.goldDark, fontSize: 24 },
  editor: { width: '100%', gap: 10 },
  icon: { fontSize: 23, width: 36, textAlign: 'center' },
  image: { width: 36, height: 36, borderRadius: 18 },
  icons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  iconChoice: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: theme.line, borderRadius: 8 },
  iconSelected: { borderColor: theme.goldDark, borderWidth: 2 },
  disabled: { opacity: 0.5 },
});
