import { groupRequest } from './groups.ts';

export type Progress = {
  media: { index: number; id: string | null }[];
  completed: string[];
  statuses: Record<string, 'viewed' | 'skipped'>;
  summaries: Record<string, MediaSummary>;
  questions_unread: number;
  can_write: boolean;
};
type UnreadCounts = { question: number; comment: number };
export type MediaSummary = { reactions: Record<string, number>; reactors: { user_id: number; emoji: string; name: string | null }[];
  own_reaction: string; unread: number; unread_by_section: UnreadCounts };
export type Discussion = {
  messages: { id: number; user_id: number; name: string | null; own: boolean; can_delete: boolean; kind: 'comment' | 'question'; text: string; reply_to: number | null; created_at: string;
    has_image: boolean; reactors: { user_id: number; emoji: string; name: string | null }[]; own_reaction: string }[];
  reactions: { user_id: number; emoji: string; name: string | null }[];
  own_reaction: string;
};
export type InteractionContext = { token: string; groupId: number; treatmentId: number };
export const emoji = [
  '👍', '❤️', '🙏', '😊', '🤔', '🎉', '😍', '😢', '😮', '👏', '💪', '✨',
  '🔥', '💡', '🥰', '😌', '🤗', '😄', '😇', '💯', '👎', '✅', '🕊️', '💖',
] as const;

export function visibleReactionEmoji(
  reactions: Record<string, number>, ownReaction: string, canWrite: boolean,
  availableWidth: number, widths: Record<string, number>,
): string[] {
  const used = emoji.filter((item) => reactions[item] || item === ownReaction);
  const result: string[] = [...used];
  if (!canWrite) return result;
  for (const candidate of emoji.slice(0, 4)) {
    if (result.length >= 4) break;
    if (result.includes(candidate)) continue;
    const needed = [...result, candidate].reduce((total, item) => total + (widths[item] ?? 40), 0)
      + result.length * 2;
    if (needed <= availableWidth) result.push(candidate);
  }
  return result;
}

export function groupDiscussionMessages(messages: Discussion['messages']): Record<'comment' | 'question', Discussion['messages']> {
  const byId = new Map(messages.map((message) => [message.id, message]));
  const groups: Record<'comment' | 'question', Discussion['messages']> = { comment: [], question: [] };
  const resolved = new Map<number, number>();
  const threads = new Map<number, Discussion['messages']>();
  for (const message of messages) {
    let current = message;
    const chain = new Set<number>();
    while (!resolved.has(current.id)) {
      if (chain.has(current.id)) throw new Error('Invalid reply cycle');
      chain.add(current.id);
      if (current.reply_to === null) {
        resolved.set(current.id, current.id);
        break;
      }
      const parent = byId.get(current.reply_to);
      if (!parent) throw new Error('Invalid reply');
      current = parent;
    }
    const rootId = resolved.get(current.id);
    if (!rootId) throw new Error('Invalid reply');
    chain.forEach((id) => resolved.set(id, rootId));
    const thread = threads.get(rootId) ?? [];
    thread.push(message);
    threads.set(rootId, thread);
  }
  for (const [id, thread] of threads) {
    const root = byId.get(id);
    if (!root) throw new Error('Invalid reply');
    groups[root.kind].push(...thread);
  }
  return groups;
}

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function parseGroupMediaImage(value: unknown): string {
  if (!object(value) || typeof value.image !== 'string' || value.image.length > 7_000_000 ||
      !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value.image) || !value.image) {
    throw new Error('Invalid image response');
  }
  return `data:image/jpeg;base64,${value.image}`;
}

function positiveInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0;
}

function unreadCounts(value: unknown, total: unknown): UnreadCounts {
  if (!object(value) || typeof value.question !== 'number' || !Number.isInteger(value.question) || value.question < 0 ||
      typeof value.comment !== 'number' || !Number.isInteger(value.comment) || value.comment < 0 ||
      typeof total !== 'number' || value.question + value.comment !== total) throw new Error('Invalid unread counts');
  return { question: value.question, comment: value.comment };
}

function identity(value: unknown): value is string {
  return typeof value === 'string' && (
    /^[a-z0-9]{10}$/.test(value) ||
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value)
  );
}

function reaction(value: unknown): value is string {
  return typeof value === 'string' && (value === '' || emoji.some((item) => item === value));
}

export function parseProgress(value: unknown): Progress {
  if (!object(value) || !Array.isArray(value.media) || !Array.isArray(value.completed) ||
      !object(value.statuses) || !object(value.summaries) ||
      typeof value.questions_unread !== 'number' || !Number.isInteger(value.questions_unread) || value.questions_unread < 0 ||
      typeof value.can_write !== 'boolean') throw new Error('Invalid progress');
  const media = value.media.map((item: unknown, index: number) => {
    if (!object(item) || item.index !== index || !(item.id === null || identity(item.id))) {
      throw new Error('Invalid media identity');
    }
    return { index, id: item.id };
  });
  const ids = media.flatMap((item) => item.id ? [item.id] : []);
  const allowed = new Set([...ids, 'bible']);
  if (new Set(ids).size !== ids.length || value.completed.some((key: unknown) =>
    typeof key !== 'string' || !allowed.has(key)) ||
    new Set(value.completed).size !== value.completed.length) throw new Error('Invalid completion');
  const statuses: Progress['statuses'] = {};
  for (const [key, status] of Object.entries(value.statuses)) {
    if (!allowed.has(key) || !value.completed.includes(key) || (status !== 'viewed' && status !== 'skipped')) {
      throw new Error('Invalid progress status');
    }
    statuses[key] = status;
  }
  if (Object.keys(statuses).length !== value.completed.length) throw new Error('Missing progress status');
  const summaries: Progress['summaries'] = {};
  for (const [key, item] of Object.entries(value.summaries)) {
    if (!ids.includes(key)) throw new Error('Invalid media summary');
    summaries[key] = parseMediaSummary(item);
  }
  if (Object.keys(summaries).length !== ids.length) throw new Error('Missing media summary');
  return { media, completed: value.completed, statuses, summaries, questions_unread: value.questions_unread, can_write: value.can_write };
}

export function parseMediaSummary(item: unknown): MediaSummary {
  if (!object(item) || !object(item.reactions) || !reaction(item.own_reaction) ||
      !(item.reactors === undefined || Array.isArray(item.reactors)) ||
      typeof item.unread !== 'number' || !Number.isInteger(item.unread) || item.unread < 0) {
    throw new Error('Invalid media summary');
  }
  const reactions: Record<string, number> = {};
  for (const [symbol, count] of Object.entries(item.reactions)) {
    if (!reaction(symbol) || !symbol || !positiveInt(count)) throw new Error('Invalid reaction count');
    reactions[symbol] = count;
  }
  const reactors = (item.reactors ?? []).map((person: unknown) => {
    if (!object(person) || !positiveInt(person.user_id) || !reaction(person.emoji) || !person.emoji ||
        !(person.name === null || typeof person.name === 'string')) throw new Error('Invalid media reactor');
    return { user_id: person.user_id, emoji: person.emoji, name: person.name };
  });
  return { reactions, reactors, own_reaction: item.own_reaction, unread: item.unread,
    unread_by_section: unreadCounts(item.unread_by_section, item.unread) };
}

export function parseDiscussion(value: unknown): Discussion {
  if (!object(value) || !Array.isArray(value.messages) || !Array.isArray(value.reactions) ||
      !reaction(value.own_reaction)) throw new Error('Invalid discussion');
  const messages = value.messages.map((item: unknown): Discussion['messages'][number] => {
    if (!object(item) || !positiveInt(item.id) || !positiveInt(item.user_id) || typeof item.own !== 'boolean' || typeof item.can_delete !== 'boolean' ||
        !(item.name === undefined || item.name === null || typeof item.name === 'string') ||
        !(item.kind === 'comment' || item.kind === 'question') || typeof item.text !== 'string' ||
        !(item.has_image === undefined || typeof item.has_image === 'boolean') ||
        (!item.text.trim() && !item.has_image) || !(item.reply_to === null || positiveInt(item.reply_to)) ||
        !(item.reactors === undefined || Array.isArray(item.reactors)) ||
        !(item.own_reaction === undefined || reaction(item.own_reaction)) ||
        typeof item.created_at !== 'string') throw new Error('Invalid message');
    const reactors = (item.reactors ?? []).map((reactor: unknown) => {
      if (!object(reactor) || !positiveInt(reactor.user_id) || !reaction(reactor.emoji) || !reactor.emoji ||
          !(reactor.name === null || typeof reactor.name === 'string')) throw new Error('Invalid message reactor');
      return { user_id: reactor.user_id, emoji: reactor.emoji, name: reactor.name };
    });
    return { id: item.id, user_id: item.user_id, name: item.name ?? null, own: item.own, can_delete: item.can_delete, kind: item.kind, text: item.text,
      reply_to: item.reply_to, created_at: item.created_at, has_image: item.has_image ?? false,
      reactors, own_reaction: item.own_reaction ?? '' };
  });
  const reactions = value.reactions.map((item: unknown) => {
    if (!object(item) || !positiveInt(item.user_id) || !reaction(item.emoji) || !item.emoji ||
        !(item.name === undefined || item.name === null || typeof item.name === 'string')) {
      throw new Error('Invalid reaction');
    }
    return { user_id: item.user_id, emoji: item.emoji, name: item.name ?? null };
  });
  if (new Set(messages.map((item) => item.id)).size !== messages.length) throw new Error('Invalid message IDs');
  groupDiscussionMessages(messages);
  return { messages, reactions, own_reaction: value.own_reaction };
}

export function interactionPath(context: InteractionContext): string {
  return `groups/${context.groupId}/treatments/${context.treatmentId}/`;
}

export async function getProgress(context: InteractionContext): Promise<Progress> {
  return parseProgress(await groupRequest(context.token, `${interactionPath(context)}progress/`));
}

export async function setProgress(context: InteractionContext, keys: string[], status: 'viewed' | 'skipped' | 'pending'): Promise<Progress> {
  return parseProgress(await groupRequest(context.token, `${interactionPath(context)}progress/`, 'PUT', { keys, status }));
}

export async function discussionRequest(context: InteractionContext, index: number | null, data?: object,
  method: 'POST' | 'PATCH' | 'DELETE' = 'POST', groupMediaId?: number): Promise<Discussion> {
  const path = groupMediaId !== undefined ? `group-media/${groupMediaId}/discussion/`
    : index === null ? 'questions/' : `media/${index}/discussion/`;
  return parseDiscussion(await groupRequest(context.token, `${interactionPath(context)}${path}`,
    data ? method : 'GET', data));
}

export async function markMessagesRead(context: InteractionContext, index: number | null, ids: number[],
  groupMediaId?: number): Promise<Pick<MediaSummary, 'unread' | 'unread_by_section'>> {
  const path = groupMediaId !== undefined ? `group-media/${groupMediaId}/read/`
    : index === null ? 'questions/read/' : `media/${index}/read/`;
  const result = await groupRequest(context.token, `${interactionPath(context)}${path}`, 'POST', { ids });
  if (!object(result) || typeof result.unread !== 'number' || !Number.isInteger(result.unread) || result.unread < 0) {
    throw new Error('Invalid unread count');
  }
  return { unread: result.unread, unread_by_section: unreadCounts(result.unread_by_section, result.unread) };
}
