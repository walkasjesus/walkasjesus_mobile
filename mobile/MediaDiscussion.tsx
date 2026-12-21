import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import type { Language } from './catalog';
import { discussionRequest, emoji, groupDiscussionMessages, markMessagesRead } from './mediaInteractions';
import type { Discussion, InteractionContext, MediaSummary } from './mediaInteractions';
import FeedbackDialog from './FeedbackDialog';
import { interactionStyles } from './interactionStyles';
import { Text, TextInput } from './ReadableText';
import { theme } from './theme';

const copy = {
  en: {
    loading: 'Loading comments and questions…', error: 'Could not load or save comments and questions. Please try again.',
    retry: 'Try again', emptyComments: 'No comments yet.', emptyQuestions: 'No questions yet.', member: 'Member {id}',
    comments: 'Comments', questions: 'Questions', groupQuestions: 'Group questions', question: 'Question',
    comment: 'Comment', answer: 'Answer', reply: 'Reply', replying: 'Replying to member {id}',
    replyTo: 'Reply to member {id}', cancelReply: 'Cancel reply', edit: 'Edit', cancelEdit: 'Cancel editing',
    commentInput: 'Your comment', questionInput: 'Your question', replyInput: 'Your reply', editInput: 'Edit message',
    send: 'Send', save: 'Save', react: 'React with {emoji}', count: '{emoji}: {count} reactions',
    countOne: '{emoji}: 1 reaction', moreEmoji: 'Show more emoji', fewerEmoji: 'Show fewer emoji',
    unread: '{count} unread messages', unreadOne: '1 unread message',
    readOnly: 'You can read your accessible history.',
  },
  nl: {
    loading: 'Reacties en vragen laden…', error: 'Reacties en vragen konden niet worden geladen of opgeslagen. Probeer opnieuw.',
    retry: 'Opnieuw proberen', emptyComments: 'Nog geen reacties.', emptyQuestions: 'Nog geen vragen.', member: 'Lid {id}',
    comments: 'Reacties', questions: 'Vragen', groupQuestions: 'Vragen van de groep', question: 'Vraag',
    comment: 'Reactie', answer: 'Antwoord', reply: 'Beantwoorden', replying: 'Antwoord aan lid {id}',
    replyTo: 'Antwoord aan lid {id}', cancelReply: 'Antwoord annuleren', edit: 'Bewerken', cancelEdit: 'Bewerken annuleren',
    commentInput: 'Je reactie', questionInput: 'Je vraag', replyInput: 'Je antwoord', editInput: 'Bericht bewerken',
    send: 'Versturen', save: 'Opslaan', react: 'Reageer met {emoji}', count: '{emoji}: {count} reacties',
    countOne: '{emoji}: 1 reactie', moreEmoji: 'Toon meer emoji', fewerEmoji: 'Toon minder emoji',
    unread: '{count} ongelezen berichten', unreadOne: '1 ongelezen bericht',
    readOnly: 'Je kunt je toegankelijke geschiedenis lezen.',
  },
} as const;

type Props = {
  context: InteractionContext; index: number | null; language: Language; canWrite: boolean;
  summary?: MediaSummary; onSummary?: (update: Partial<MediaSummary>) => void;
};
type Section = 'comment' | 'question';
type ReplyTarget = { id: number; userId: number } | null;
type Draft = { text: string; reply: ReplyTarget; editId: number | null; prior: { text: string; reply: ReplyTarget } | null };
const emptyDraft = (): Draft => ({ text: '', reply: null, editId: null, prior: null });
const restoreDraft = (draft: Draft): Draft => draft.prior
  ? { ...draft.prior, editId: null, prior: null } : emptyDraft();

export default function MediaDiscussion({ context, index, language, canWrite, summary, onSummary }: Props) {
  const t = copy[language];
  const [section, setSection] = useState<Section | null>(null);
  const [discussion, setDiscussion] = useState<Discussion | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [feedback, setFeedback] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [moreEmoji, setMoreEmoji] = useState(false);
  const mounted = useRef(false);
  const submitting = useRef(false);
  const summaryCallback = useRef(onSummary);
  summaryCallback.current = onSummary;
  const [drafts, setDrafts] = useState<Record<Section, Draft>>({ comment: emptyDraft(), question: emptyDraft() });
  const { token, groupId, treatmentId } = context;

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
    discussionRequest(requestContext, index).then(async (value) => {
      if (!active) return;
      setDiscussion(value);
      if (index !== null) {
        const ids = groupDiscussionMessages(value.messages)[section].filter((message) => !message.own).map((message) => message.id);
        const unread = await markMessagesRead(requestContext, index, ids);
        if (active) summaryCallback.current?.({ unread });
      }
    }).catch(() => {
      if (active) {
        console.warn('Media discussion could not be loaded or marked read');
        setError(true);
      }
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [token, groupId, treatmentId, index, section, attempt]);

  async function submit(data: object, clearSection?: Section, edit = false) {
    if (submitting.current || loading) return;
    submitting.current = true;
    setBusy(true);
    setError(false);
    try {
      const result = await discussionRequest(context, index, data, edit);
      if (!mounted.current) return;
      setDiscussion(result);
      if (index !== null) {
        const reactions: Record<string, number> = {};
        result.reactions.forEach((item) => { reactions[item.emoji] = (reactions[item.emoji] ?? 0) + 1; });
        summaryCallback.current?.({ reactions, own_reaction: result.own_reaction });
      }
      if (clearSection) setDrafts((value) => ({
        ...value, [clearSection]: edit ? restoreDraft(value[clearSection]) : emptyDraft(),
      }));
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

  function emojiButton(item: string) {
    if (!summary) return null;
    const count = summary.reactions[item] ?? 0;
    const selected = summary.own_reaction === item;
    return (
      <Pressable key={item} accessibilityRole="button" disabled={!canWrite || busy || loading}
        accessibilityLabel={`${t.react.replace('{emoji}', item)}. ${(count === 1 ? t.countOne : t.count).replace('{emoji}', item).replace('{count}', String(count))}`}
        accessibilityState={{ selected, disabled: !canWrite || busy || loading }} aria-pressed={selected}
        onPress={() => void submit({ kind: 'reaction', emoji: selected ? '' : item })}
        style={[styles.emoji, selected && styles.selected]}>
        <Text style={styles.emojiText}>{item}{count ? ` ${count}` : ''}</Text>
      </Pressable>
    );
  }

  const groups = discussion ? groupDiscussionMessages(discussion.messages) : null;
  const primaryEmoji: string[] = emoji.slice(0, 4);
  if (summary?.own_reaction && !primaryEmoji.includes(summary.own_reaction)) primaryEmoji[3] = summary.own_reaction;
  const sections: Section[] = index === null ? ['question'] : ['question', 'comment'];

  return (
    <View style={styles.container}>
      <FeedbackDialog language={language} message={feedback ? t.error : ''} onClose={() => setFeedback(false)} />
      {summary ? (
        <>
          <View style={styles.emojiContainer}>
            <ScrollView horizontal showsHorizontalScrollIndicator style={styles.emojiScroll} contentContainerStyle={styles.emojiRow}>
              {primaryEmoji.map(emojiButton)}
            </ScrollView>
            <Pressable accessibilityRole="button" accessibilityLabel={moreEmoji ? t.fewerEmoji : t.moreEmoji}
              accessibilityState={{ expanded: moreEmoji }} aria-expanded={moreEmoji}
              onPress={() => setMoreEmoji(!moreEmoji)} style={styles.emoji}>
              <Text style={styles.action}>{moreEmoji ? '▲' : '▼'}</Text>
            </Pressable>
            {summary.unread ? (
              <Pressable accessibilityRole="button" accessibilityLabel={summary.unread === 1 ? t.unreadOne : t.unread.replace('{count}', String(summary.unread))}
                onPress={() => setSection(section === 'comment' ? 'question' : 'comment')} style={styles.emoji}>
                <Text style={styles.meta}>💬 {summary.unread}</Text>
              </Pressable>
            ) : null}
          </View>
          {moreEmoji ? <View style={styles.emojiGrid}>
            {emoji.filter((item) => !primaryEmoji.includes(item)).map(emojiButton)}
          </View> : null}
        </>
      ) : null}
      {sections.map((value) => {
        const expanded = section === value;
        const draft = drafts[value];
        const messages = index === null && groups ? [...groups.question, ...groups.comment] : groups?.[value] ?? [];
        const label = index === null ? t.groupQuestions : value === 'comment' ? t.comments : t.questions;
        return (
          <View key={value} style={styles.container}>
            <Pressable accessibilityRole="button" accessibilityLabel={label}
              accessibilityState={{ expanded, disabled: busy }} aria-expanded={expanded} disabled={busy}
              onPress={() => setSection(expanded ? null : value)} style={interactionStyles.bar}>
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
                            <Text style={[styles.meta, styles.messageAuthor]}>{t.member.replace('{id}', String(message.user_id))} · {value === 'question' && parent ? t.answer : t[message.kind]}</Text>
                            {canWrite && message.own ? <Pressable onPress={() => setDrafts((current) => ({
                              ...current, [value]: { text: message.text, editId: message.id, reply: null,
                                prior: current[value].editId ? current[value].prior
                                  : { text: current[value].text, reply: current[value].reply } },
                            }))} accessibilityRole="button" accessibilityLabel={t.edit} style={styles.editButton}>
                              <Text style={styles.editText}>{t.edit}</Text>
                            </Pressable> : null}
                          </View>
                          {parent ? <Text style={styles.meta}>{t.replyTo.replace('{id}', String(parent.user_id))}</Text> : null}
                          <Text style={styles.body}>{message.text}</Text>
                          {canWrite ? <View style={styles.choiceRow}>
                            <Pressable onPress={() => setDrafts((current) => ({
                              ...current, [value]: { ...(current[value].editId ? restoreDraft(current[value]) : current[value]),
                                editId: null, reply: { id: message.id, userId: message.user_id } },
                            }))} accessibilityRole="button" style={styles.actionButton}>
                              <Text style={styles.action}>{t.reply}</Text>
                            </Pressable>
                          </View> : null}
                        </View>
                      );
                    })}
                    {canWrite ? (
                      <>
                        {draft.reply || draft.editId ? <View style={styles.choiceRow}>
                          {draft.reply ? <Text style={styles.meta}>{t.replying.replace('{id}', String(draft.reply.userId))}</Text> : null}
                          <Pressable onPress={() => setDrafts((current) => ({
                            ...current, [value]: draft.editId ? restoreDraft(current[value]) : { ...current[value], reply: null },
                          }))} accessibilityRole="button">
                            <Text style={styles.action}>{draft.editId ? t.cancelEdit : t.cancelReply}</Text>
                          </Pressable>
                        </View> : null}
                        <TextInput value={draft.text} onChangeText={(text) => setDrafts((current) => ({
                          ...current, [value]: { ...current[value], text },
                        }))} accessibilityLabel={draft.editId ? t.editInput : draft.reply ? t.replyInput : value === 'comment' ? t.commentInput : t.questionInput}
                          multiline maxLength={5000} editable={!busy} style={styles.input} />
                        <Pressable accessibilityRole="button" disabled={busy || !draft.text.trim()}
                          onPress={() => void submit(draft.editId ? { id: draft.editId, text: draft.text } : {
                            kind: draft.reply ? 'comment' : value, text: draft.text,
                            ...(draft.reply ? { reply_to: draft.reply.id } : {}),
                          }, value, !!draft.editId)} style={styles.actionButton}>
                          <Text style={[styles.action, (busy || !draft.text.trim()) && styles.disabled]}>{draft.editId ? t.save : t.send}</Text>
                        </Pressable>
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
  emojiContainer: { flexDirection: 'row', alignItems: 'center' },
  emojiScroll: { flex: 1 },
  emojiRow: { flexDirection: 'row', gap: 2 },
  emojiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 2 },
  emoji: { minWidth: 40, minHeight: 44, justifyContent: 'center', alignItems: 'center', borderRadius: 8, padding: 3 },
  emojiText: { fontSize: 15, color: theme.ink },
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
  input: { minHeight: 80, borderWidth: 1, borderColor: theme.line, borderRadius: 8, padding: 10,
    textAlignVertical: 'top', color: theme.ink, backgroundColor: theme.surface },
});
