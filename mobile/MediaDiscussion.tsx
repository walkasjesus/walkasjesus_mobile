import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import * as ImagePicker from 'expo-image-picker';
import type { Language } from './catalog';
import { discussionRequest, groupDiscussionMessages, interactionPath, markMessagesRead } from './mediaInteractions';
import type { Discussion, InteractionContext, MediaSummary } from './mediaInteractions';
import FeedbackDialog from './FeedbackDialog';
import { interactionStyles } from './interactionStyles';
import { Text, TextInput } from './ReadableText';
import ReactionPicker from './ReactionPicker';
import { theme } from './theme';
import { useNotificationSettings } from './notifications';
import { useAvatars, usePhotoAgreement } from './Avatar';
import ForwardPicker from './ForwardPicker';
import MessagePhoto from './MessagePhoto';

const copy = {
  en: {
    loading: 'Loading comments and questions…', error: 'Could not load or save comments and questions. Please try again.',
    retry: 'Try again', emptyComments: 'No comments yet.', emptyQuestions: 'No questions yet.', member: 'Member {id}',
    comments: 'Comments', questions: 'Questions', groupQuestions: 'Group questions', question: 'Question',
    comment: 'Comment', answer: 'Answer', reply: 'Reply', replying: 'Replying to {name}',
    replyTo: 'Reply to {name}', cancelReply: 'Cancel reply', edit: 'Edit', cancelEdit: 'Cancel editing',
    remove: 'Delete', confirmRemove: 'Delete this message? Former members may still see their previously accessible version.',
    commentInput: 'Your comment', questionInput: 'Your question', replyInput: 'Your reply', editInput: 'Edit message',
    send: 'Send', save: 'Save',
    unread: '{count} unread messages', unreadOne: '1 unread message',
    readOnly: 'You can read your accessible history.',
    whoReacted: 'Who reacted', hideReactions: 'Hide reactions', loadingReactions: 'Loading reactions…',
    reactionError: 'Could not load reactions. Please try again.', noReactions: 'No reactions yet.',
    actions: 'Message actions', copy: 'Copy', forward: 'Forward', photo: 'Add photo', removePhoto: 'Remove photo',
    react: 'Choose a reaction',
    photoSelected: 'Photo selected', avatarError: 'Some avatars could not be loaded.',
    agreement: 'I only share photos I have permission to share and respect the privacy of others.',
  },
  nl: {
    loading: 'Reacties en vragen laden…', error: 'Reacties en vragen konden niet worden geladen of opgeslagen. Probeer opnieuw.',
    retry: 'Opnieuw proberen', emptyComments: 'Nog geen reacties.', emptyQuestions: 'Nog geen vragen.', member: 'Lid {id}',
    comments: 'Reacties', questions: 'Vragen', groupQuestions: 'Vragen van de groep', question: 'Vraag',
    comment: 'Reactie', answer: 'Antwoord', reply: 'Beantwoorden', replying: 'Antwoord aan {name}',
    replyTo: 'Antwoord aan {name}', cancelReply: 'Antwoord annuleren', edit: 'Bewerken', cancelEdit: 'Bewerken annuleren',
    remove: 'Verwijderen', confirmRemove: 'Dit bericht verwijderen? Oud-leden kunnen hun eerder toegankelijke versie nog zien.',
    commentInput: 'Je reactie', questionInput: 'Je vraag', replyInput: 'Je antwoord', editInput: 'Bericht bewerken',
    send: 'Versturen', save: 'Opslaan',
    unread: '{count} ongelezen berichten', unreadOne: '1 ongelezen bericht',
    readOnly: 'Je kunt je toegankelijke geschiedenis lezen.',
    whoReacted: 'Wie reageerde', hideReactions: 'Reacties verbergen', loadingReactions: 'Reacties laden…',
    reactionError: 'Reacties konden niet worden geladen. Probeer opnieuw.', noReactions: 'Nog geen reacties.',
    actions: 'Berichtacties', copy: 'Kopiëren', forward: 'Doorsturen', photo: 'Foto toevoegen', removePhoto: 'Foto verwijderen',
    react: 'Kies een reactie',
    photoSelected: 'Foto gekozen', avatarError: 'Sommige avatars konden niet worden geladen.',
    agreement: 'Ik deel alleen foto’s waarvoor ik toestemming heb en houd rekening met de privacy van anderen.',
  },
} as const;

type Props = {
  context: InteractionContext; index: number | null; language: Language; canWrite: boolean;
  summary?: MediaSummary; onSummary?: (update: Partial<MediaSummary>) => void; groupMediaId?: number;
  questionsUnread?: number; onQuestionsRead?: (unread: number) => void;
};
type Section = 'comment' | 'question';
type ReplyTarget = { id: number; userId: number; name: string | null } | null;
type Draft = { text: string; reply: ReplyTarget; editId: number | null; prior: { text: string; reply: ReplyTarget } | null };
const emptyDraft = (): Draft => ({ text: '', reply: null, editId: null, prior: null });
const restoreDraft = (draft: Draft): Draft => draft.prior
  ? { ...draft.prior, editId: null, prior: null } : emptyDraft();

export default function MediaDiscussion({ context, index, language, canWrite, summary, onSummary, groupMediaId,
  questionsUnread, onQuestionsRead }: Props) {
  const t = copy[language];
  const { values: notificationPreferences } = useNotificationSettings();
  const [section, setSection] = useState<Section | null>(null);
  const [discussion, setDiscussion] = useState<Discussion | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [feedback, setFeedback] = useState(false);
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [moreEmoji, setMoreEmoji] = useState(false);
  const [reactionPanel, setReactionPanel] = useState<string | null>(null);
  const [reactionLoading, setReactionLoading] = useState(false);
  const [reactionError, setReactionError] = useState(false);
  const [reactionAttempt, setReactionAttempt] = useState(0);
  const reactionRevision = useRef(0);
  const mounted = useRef(false);
  const submitting = useRef(false);
  const summaryCallback = useRef(onSummary);
  summaryCallback.current = onSummary;
  const questionsReadCallback = useRef(onQuestionsRead);
  questionsReadCallback.current = onQuestionsRead;
  const observedQuestionsUnread = useRef<number | undefined>(questionsUnread);
  const [drafts, setDrafts] = useState<Record<Section, Draft>>({ comment: emptyDraft(), question: emptyDraft() });
  const [photos, setPhotos] = useState<Record<Section, string | null>>({ comment: null, question: null });
  const [actionsId, setActionsId] = useState<number | null>(null);
  const [forwardId, setForwardId] = useState<number | null>(null);
  const [expandedMessageEmoji, setExpandedMessageEmoji] = useState<number | null>(null);
  const agreement = usePhotoAgreement(context.token);
  const avatars = useAvatars(context.token, [
    ...(discussion?.messages.flatMap((message) => message.reactors.map((reactor) => reactor.user_id)) ?? []),
    ...(discussion?.reactions.map((reaction) => reaction.user_id) ?? []),
    ...(summary?.reactors.map((reaction) => reaction.user_id) ?? []),
  ]);
  const { token, groupId, treatmentId } = context;
  const discussionPath = `${interactionPath(context)}${groupMediaId !== undefined ? `group-media/${groupMediaId}/discussion/`
    : index === null ? 'questions/' : `media/${index}/discussion/`}`;

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    if (!section) return;
    let active = true;
    const requestContext = { token, groupId, treatmentId };
    setLoading(true);
    setError(false);
    discussionRequest(requestContext, index, undefined, 'POST', groupMediaId).then(async (value) => {
      if (!active) return;
      setDiscussion(value);
      const visibleMessages = index === null ? value.messages : groupDiscussionMessages(value.messages)[section];
      const ids = visibleMessages.filter((message) => !message.own).map((message) => message.id);
      const unread = await markMessagesRead(requestContext, index, ids, groupMediaId);
      if (active) {
        if (index === null) {
          questionsReadCallback.current?.(unread.unread);
          if (unread.unread) setAttempt((value) => value + 1);
        } else summaryCallback.current?.(unread);
      }
    }).catch(() => {
      if (active) {
        console.warn('Media discussion could not be loaded or marked read');
        setError(true);
      }
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [token, groupId, treatmentId, index, groupMediaId, section, attempt]);

  useEffect(() => {
    if (index === null && section && questionsUnread !== undefined &&
        observedQuestionsUnread.current !== undefined && questionsUnread > observedQuestionsUnread.current) {
      setAttempt((value) => value + 1);
    }
    observedQuestionsUnread.current = questionsUnread;
  }, [index, section, questionsUnread]);

  useEffect(() => {
    if (!reactionPanel) return;
    let active = true;
    const revision = reactionRevision.current;
    setReactionLoading(true);
    setReactionError(false);
    discussionRequest({ token, groupId, treatmentId }, index, undefined, 'POST', groupMediaId).then((value) => {
      if (active && revision === reactionRevision.current) setDiscussion(value);
    }).catch(() => {
      if (active) {
        console.warn('Media reactions could not be loaded');
        setReactionError(true);
      }
    }).finally(() => { if (active) setReactionLoading(false); });
    return () => { active = false; };
  }, [token, groupId, treatmentId, index, groupMediaId, reactionPanel, reactionAttempt]);

  async function submit(data: object, clearSection?: Section, method: 'POST' | 'PATCH' | 'DELETE' = 'POST') {
    if (submitting.current || loading) return;
    submitting.current = true;
    reactionRevision.current += 1;
    setBusy(true);
    setError(false);
    try {
      const result = await discussionRequest(context, index, data, method, groupMediaId);
      if (!mounted.current) return;
      setDiscussion(result);
      if (index !== null) {
        const reactions: Record<string, number> = {};
        result.reactions.forEach((item) => { reactions[item.emoji] = (reactions[item.emoji] ?? 0) + 1; });
        summaryCallback.current?.({ reactions, reactors: result.reactions, own_reaction: result.own_reaction });
      }
      if (clearSection) setDrafts((value) => ({
        ...value, [clearSection]: method === 'PATCH' ? restoreDraft(value[clearSection]) : emptyDraft(),
      }));
      if (clearSection && method === 'POST') setPhotos((value) => ({ ...value, [clearSection]: null }));
    } catch {
      if (mounted.current) {
        console.warn('Media discussion could not be saved');
        setError(true);
        setFeedback(true);
      }
    } finally {
      submitting.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  const groups = discussion ? groupDiscussionMessages(discussion.messages) : null;
  const memberName = (userId: number, name: string | null) => name?.trim() || t.member.replace('{id}', String(userId));
  const sections: Section[] = index === null ? ['question'] : ['question', 'comment'];

  async function choosePhoto(value: Section) {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], base64: true, quality: 0.8 });
      if (result.canceled) return;
      const image = result.assets[0]?.base64;
      if (!image || image.length > 2_000_000) throw new Error('Image missing or too large');
      setPhotos((current) => ({ ...current, [value]: image }));
    } catch (cause) {
      console.warn('Discussion photo could not be selected:', cause);
      setError(true); setFeedback(true);
    }
  }

  return (
    <View style={styles.container}>
      <FeedbackDialog language={language} message={feedback ? t.error : ''} onClose={() => setFeedback(false)} />
      <FeedbackDialog language={language} message={deleteId === null ? '' : t.confirmRemove}
        onClose={() => setDeleteId(null)} onConfirm={() => {
          if (deleteId !== null) void submit({ id: deleteId }, section ?? undefined, 'DELETE');
          setDeleteId(null);
        }} />
      <FeedbackDialog language={language} message={agreement.confirm ? t.agreement : ''}
        onClose={agreement.cancel} onConfirm={() => void agreement.accept()} />
      {agreement.error ? <Text accessibilityRole="alert" style={styles.error}>{t.error}</Text> : null}
      {avatars.error ? <Text accessibilityRole="alert" style={styles.error}>{t.avatarError}</Text> : null}
      {summary ? (
        <>
          {Object.keys(summary.reactions).length ? <ReactionPicker language={language} reactions={summary.reactions} ownReaction={summary.own_reaction}
            canWrite={canWrite} disabled={busy || loading} expanded={false} onExpand={() => {}}
            onlyUsed reactors={summary.reactors} avatars={avatars.values} onFocusReaction={setReactionPanel}
            onBlurReaction={(item) => setReactionPanel((current) => current === item ? null : current)}
            onReact={(item) => void submit({ kind: 'reaction', emoji: summary.own_reaction === item ? '' : item })} /> : null}
          {canWrite ? <Pressable accessibilityRole="button" accessibilityLabel={t.react}
            accessibilityState={{ expanded: moreEmoji }} onPress={() => setMoreEmoji(!moreEmoji)}
            style={styles.actionButton}><Text style={styles.action}>😊 {moreEmoji ? '−' : '+'}</Text></Pressable> : null}
          {canWrite && moreEmoji ? <ReactionPicker language={language} reactions={summary.reactions} ownReaction={summary.own_reaction}
            canWrite disabled={busy || loading} expanded onExpand={() => setMoreEmoji(false)}
            onReact={(item) => { setMoreEmoji(false); void submit({ kind: 'reaction', emoji: summary.own_reaction === item ? '' : item }); }} /> : null}
          {Object.keys(summary.reactions).length ? (
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: reactionPanel === 'all' }} aria-expanded={reactionPanel === 'all'}
              accessibilityLabel={reactionPanel === 'all' ? t.hideReactions : t.whoReacted}
              onPress={() => setReactionPanel((current) => current === 'all' ? null : 'all')} style={styles.namesButton}>
              <Text style={styles.meta}>{reactionPanel === 'all' ? t.hideReactions : t.whoReacted}</Text>
            </Pressable>
          ) : null}
          {reactionPanel ? <View style={styles.reactionPanel}>
            {reactionLoading ? <ActivityIndicator accessibilityLabel={t.loadingReactions} color={theme.goldDark} /> : null}
            {reactionError ? <>
              <Text accessibilityRole="alert" style={styles.error}>{t.reactionError}</Text>
              <Pressable accessibilityRole="button" onPress={() => setReactionAttempt((current) => current + 1)}>
                <Text style={styles.action}>{t.retry}</Text>
              </Pressable>
            </> : !reactionLoading && discussion ? (
              discussion.reactions.filter((item) => reactionPanel === 'all' || item.emoji === reactionPanel).length
                ? discussion.reactions.filter((item) => reactionPanel === 'all' || item.emoji === reactionPanel).map((item) => (
                  <Text key={item.user_id} style={styles.meta}>{item.emoji} {item.name?.trim() || t.member.replace('{id}', String(item.user_id))}</Text>
                ))
                : <Text style={styles.muted}>{t.noReactions}</Text>
            ) : null}
          </View> : null}
        </>
      ) : null}
      {sections.map((value) => {
        const expanded = section === value;
        const draft = drafts[value];
        const messages = index === null && groups ? [...groups.question, ...groups.comment] : groups?.[value] ?? [];
        const label = index === null ? t.groupQuestions : value === 'comment' ? t.comments : t.questions;
        const showNotification = value === 'question' ? notificationPreferences?.questions : notificationPreferences?.reactions;
        const unread = showNotification ? index === null ? questionsUnread ?? 0 : summary?.unread_by_section[value] ?? 0 : 0;
        return (
          <View key={value} style={styles.container}>
            <Pressable accessibilityRole="button" accessibilityLabel={`${label}${unread ? `. ${unread === 1 ? t.unreadOne : t.unread.replace('{count}', String(unread))}` : ''}`}
              accessibilityState={{ expanded, disabled: busy }} aria-expanded={expanded} disabled={busy}
              onPress={() => setSection(expanded ? null : value)} style={interactionStyles.bar}>
              {unread ? <Text accessible={false} style={styles.unreadBadge}>{unread}</Text> : null}
              <Text accessible={false} style={interactionStyles.barIcon}>{value === 'comment' ? '💬' : '?'}</Text>
              <Text style={interactionStyles.barLabel}>{label}</Text>
              <Text accessible={false} style={interactionStyles.barIcon}>{expanded ? '−' : '+'}</Text>
            </Pressable>
            {expanded ? (
              <View style={styles.panel}>
                {loading ? <ActivityIndicator accessibilityLabel={t.loading} color={theme.goldDark} /> : null}
                {error ? <View>
                  <Text accessibilityRole="alert" style={styles.error}>{t.error}</Text>
                  <Pressable onPress={() => setAttempt((current) => current + 1)} accessibilityRole="button">
                    <Text style={styles.action}>{t.retry}</Text>
                  </Pressable>
                </View> : null}
                {discussion && !loading ? (
                  <>
                    {!messages.length ? <Text style={styles.muted}>{value === 'comment' ? t.emptyComments : t.emptyQuestions}</Text> : null}
                    {messages.map((message) => {
                      const parent = discussion.messages.find((candidate) => candidate.id === message.reply_to);
                      return (
                        <View key={message.id} style={[styles.message, message.reply_to !== null && styles.reply]}>
                          <View style={styles.messageHeader}>
                            <Text style={[styles.meta, styles.messageAuthor]}>{memberName(message.user_id, message.name)} · {value === 'question' && parent ? t.answer : t[message.kind]}</Text>
                            {canWrite && message.own ? <Pressable onPress={() => setDrafts((current) => ({
                              ...current, [value]: { text: message.text, editId: message.id, reply: null,
                                prior: current[value].editId ? current[value].prior
                                  : { text: current[value].text, reply: current[value].reply } },
                            }))} accessibilityRole="button" accessibilityLabel={t.edit} style={styles.editButton}>
                              <Text style={styles.editText}>{t.edit}</Text>
                            </Pressable> : null}
                            {canWrite && message.can_delete ? <Pressable onPress={() => setDeleteId(message.id)}
                              disabled={busy} accessibilityRole="button" accessibilityLabel={t.remove} style={styles.editButton}>
                              <Text style={styles.editText}>{t.remove}</Text>
                            </Pressable> : null}
                          </View>
                          {parent ? <Text style={styles.meta}>{t.replyTo.replace('{name}', memberName(parent.user_id, parent.name))}</Text> : null}
                          <Pressable accessibilityRole="button" accessibilityLabel={`${t.actions}: ${message.text || t.photoSelected}`}
                            accessibilityState={{ expanded: actionsId === message.id }}
                            onLongPress={() => setActionsId(message.id)}
                            onPress={() => setActionsId(actionsId === message.id ? null : message.id)}>
                            <Text style={styles.body}>{message.text || t.photoSelected}</Text>
                          </Pressable>
                          {message.has_image ? <MessagePhoto token={token} language={language} active={expanded}
                            path={`${discussionPath}${message.id}/image/`} /> : null}
                          {message.reactors.length ? <ReactionPicker language={language}
                            reactions={message.reactors.reduce<Record<string, number>>((counts, item) => {
                              counts[item.emoji] = (counts[item.emoji] ?? 0) + 1; return counts;
                            }, {})} ownReaction={message.own_reaction} canWrite={canWrite} disabled={busy}
                            onlyUsed reactors={message.reactors} avatars={avatars.values} expanded={false}
                            onExpand={() => {}} onReact={(emoji) => void submit({ kind: 'message_reaction',
                              message_id: message.id, emoji: message.own_reaction === emoji ? '' : emoji })} /> : null}
                          {actionsId === message.id ? <View style={styles.actions}>
                            {canWrite ? <ReactionPicker language={language} reactions={{}} ownReaction={message.own_reaction}
                              canWrite disabled={busy} expanded={expandedMessageEmoji === message.id}
                              onExpand={() => setExpandedMessageEmoji(expandedMessageEmoji === message.id ? null : message.id)}
                              onReact={(emoji) => { setActionsId(null); void submit({ kind: 'message_reaction',
                                message_id: message.id, emoji: message.own_reaction === emoji ? '' : emoji }); }} /> : null}
                            <View style={styles.choiceRow}>
                              {canWrite ? <Pressable onPress={() => {
                                setActionsId(null);
                                setDrafts((current) => ({
                                  ...current, [value]: { ...(current[value].editId ? restoreDraft(current[value]) : current[value]),
                                    editId: null, reply: { id: message.id, userId: message.user_id, name: message.name } },
                                }));
                              }} accessibilityRole="button" style={styles.actionButton}><Text style={styles.action}>{t.reply}</Text></Pressable> : null}
                              <Pressable accessibilityRole="button" onPress={() => { setActionsId(null); setForwardId(message.id); }}>
                                <Text style={styles.action}>{t.forward}</Text>
                              </Pressable>
                              {message.text ? <Pressable accessibilityRole="button" onPress={() => {
                                void Clipboard.setStringAsync(message.text).then(() => setActionsId(null)).catch((cause) => {
                                  console.warn('Discussion message could not be copied:', cause); setError(true);
                                });
                              }}><Text style={styles.action}>{t.copy}</Text></Pressable> : null}
                            </View>
                          </View> : null}
                          {forwardId === message.id ? <ForwardPicker token={token} language={language} text={message.text}
                            imagePath={message.has_image ? `${discussionPath}${message.id}/image/` : undefined}
                            onClose={() => setForwardId(null)} /> : null}
                        </View>
                      );
                    })}
                    {canWrite ? (
                      <>
                        {draft.reply || draft.editId ? <View style={styles.choiceRow}>
                          {draft.reply ? <Text style={styles.meta}>{t.replying.replace('{name}', memberName(draft.reply.userId, draft.reply.name))}</Text> : null}
                          <Pressable onPress={() => setDrafts((current) => ({
                            ...current, [value]: draft.editId ? restoreDraft(current[value]) : { ...current[value], reply: null },
                          }))} accessibilityRole="button">
                            <Text style={styles.action}>{draft.editId ? t.cancelEdit : t.cancelReply}</Text>
                          </Pressable>
                        </View> : null}
                        <View style={styles.composer}>
                          {!draft.editId ? <Pressable accessibilityRole="button" accessibilityLabel={t.photo} disabled={busy}
                            onPress={() => void agreement.request(() => void choosePhoto(value))} style={styles.composerButton}>
                            <Text accessible={false} style={styles.composerIcon}>📎</Text>
                          </Pressable> : null}
                          <TextInput value={draft.text} onChangeText={(text) => setDrafts((current) => ({
                            ...current, [value]: { ...current[value], text },
                          }))} accessibilityLabel={draft.editId ? t.editInput : draft.reply ? t.replyInput : value === 'comment' ? t.commentInput : t.questionInput}
                            multiline maxLength={5000} editable={!busy} style={styles.input} />
                          <Pressable accessibilityRole="button" accessibilityLabel={draft.editId ? t.save : t.send}
                            disabled={busy || (!draft.text.trim() && (draft.editId !== null || !photos[value]))}
                            onPress={() => void submit(draft.editId ? { id: draft.editId, text: draft.text } : {
                              kind: draft.reply ? 'comment' : value, text: draft.text,
                              ...(draft.reply ? { reply_to: draft.reply.id } : {}),
                              ...(photos[value] ? { image: photos[value], rights_confirmed: true } : {}),
                            }, value, draft.editId ? 'PATCH' : 'POST')} style={styles.composerButton}>
                            <Text accessible={false} style={[styles.composerIcon, (busy || (!draft.text.trim() && (draft.editId !== null || !photos[value]))) && styles.disabled]}>➤</Text>
                          </Pressable>
                        </View>
                        {photos[value] && !draft.editId ? <View style={styles.choiceRow}>
                          <Text style={styles.meta}>{t.photoSelected}</Text>
                          <Pressable accessibilityRole="button" onPress={() => setPhotos((current) => ({ ...current, [value]: null }))}>
                            <Text style={styles.action}>{t.removePhoto}</Text>
                          </Pressable>
                        </View> : null}
                      </>
                    ) : <Text style={styles.muted}>{t.readOnly}</Text>}
                  </>
                ) : null}
              </View>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 6 },
  panel: { padding: 10, borderWidth: 1, borderColor: theme.line, borderRadius: 8, gap: 10 },
  unreadBadge: { position: 'absolute', top: -9, left: -9, minWidth: 22, height: 22,
    borderRadius: 11, overflow: 'hidden', backgroundColor: '#bd3434', color: '#fff',
    textAlign: 'center', fontSize: 12, fontWeight: '700', lineHeight: 22, zIndex: 1 },
  namesButton: { alignSelf: 'flex-start', minHeight: 36, justifyContent: 'center' },
  reactionPanel: { padding: 8, borderWidth: 1, borderColor: theme.line, borderRadius: 8, gap: 4 },
  selected: { backgroundColor: '#eee8d8', borderColor: theme.line, borderWidth: 1 },
  message: { padding: 10, backgroundColor: theme.background, borderRadius: 8, gap: 4 },
  messageHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  messageAuthor: { flex: 1 },
  editButton: { minHeight: 44, minWidth: 44, alignItems: 'flex-end', justifyContent: 'center' },
  editText: { color: theme.goldDark, fontSize: 12, letterSpacing: 0.3 },
  reply: { marginLeft: 16 },
  meta: { color: theme.muted, fontSize: 13, fontWeight: '600' },
  body: { color: theme.ink, fontSize: 15, lineHeight: 22 },
  muted: { color: theme.muted, lineHeight: 20 },
  error: { color: theme.error, lineHeight: 20 },
  choiceRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  actionButton: { minHeight: 44, justifyContent: 'center' },
  action: { color: theme.goldDark, letterSpacing: 1 },
  disabled: { opacity: 0.45 },
  input: { flex: 1, minWidth: 0, minHeight: 44, maxHeight: 140, borderWidth: 1, borderColor: theme.line, borderRadius: 8, padding: 10,
    textAlignVertical: 'top', color: theme.ink, backgroundColor: theme.surface },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 4 },
  composerButton: { width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  composerIcon: { color: theme.goldDark, fontSize: 22 },
  actions: { borderWidth: 1, borderColor: theme.line, borderRadius: 8, padding: 4 },
});
