import { groupRequest } from './groups.ts';

export type Progress = {
  media: { index: number; id: string | null }[];
  completed: string[];
  statuses: Record<string, 'viewed' | 'skipped'>;
  summaries: Record<string, MediaSummary>;
  can_write: boolean;
};
export type MediaSummary = { reactions: Record<string, number>; own_reaction: string; unread: number };
export type Discussion = {
  messages: { id: number; user_id: number; own: boolean; kind: 'comment' | 'question'; text: string; reply_to: number | null; created_at: string }[];
  reactions: { user_id: number; emoji: string }[];
  own_reaction: string;
};
export type InteractionContext = { token: string; groupId: number; treatmentId: number };
export const emoji = [
  '👍', '❤️', '🙏', '😊', '🤔', '🎉', '😍', '😢', '😮', '👏', '💪', '✨',
  '🔥', '💡', '🥰', '😌', '🤗', '😄', '😇', '💯', '👎', '✅', '🕊️', '💖',
] as const;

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

function positiveInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0;
}

function identity(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value);
}

function reaction(value: unknown): value is string {
  return typeof value === 'string' && (value === '' || emoji.some((item) => item === value));
}

export function parseProgress(value: unknown): Progress {
  if (!object(value) || !Array.isArray(value.media) || !Array.isArray(value.completed) ||
      !object(value.statuses) || !object(value.summaries) ||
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
    if (!ids.includes(key) || !object(item) || !object(item.reactions) || !reaction(item.own_reaction) ||
        typeof item.unread !== 'number' || !Number.isInteger(item.unread) || item.unread < 0) {
      throw new Error('Invalid media summary');
    }
    const reactions: Record<string, number> = {};
    for (const [symbol, count] of Object.entries(item.reactions)) {
      if (!reaction(symbol) || !symbol || !positiveInt(count)) throw new Error('Invalid reaction count');
      reactions[symbol] = count;
    }
    summaries[key] = { reactions, own_reaction: item.own_reaction, unread: item.unread };
  }
  if (Object.keys(summaries).length !== ids.length) throw new Error('Missing media summary');
  return { media, completed: value.completed, statuses, summaries, can_write: value.can_write };
}

export function parseDiscussion(value: unknown): Discussion {
  if (!object(value) || !Array.isArray(value.messages) || !Array.isArray(value.reactions) ||
      !reaction(value.own_reaction)) throw new Error('Invalid discussion');
  const messages = value.messages.map((item: unknown): Discussion['messages'][number] => {
    if (!object(item) || !positiveInt(item.id) || !positiveInt(item.user_id) || typeof item.own !== 'boolean' ||
        !(item.kind === 'comment' || item.kind === 'question') || typeof item.text !== 'string' ||
        !item.text.trim() || !(item.reply_to === null || positiveInt(item.reply_to)) ||
        typeof item.created_at !== 'string') throw new Error('Invalid message');
    return { id: item.id, user_id: item.user_id, own: item.own, kind: item.kind, text: item.text,
      reply_to: item.reply_to, created_at: item.created_at };
  });
  const reactions = value.reactions.map((item: unknown) => {
    if (!object(item) || !positiveInt(item.user_id) || !reaction(item.emoji) || !item.emoji) {
      throw new Error('Invalid reaction');
    }
    return { user_id: item.user_id, emoji: item.emoji };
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

export async function discussionRequest(context: InteractionContext, index: number | null, data?: object, edit = false): Promise<Discussion> {
  const path = index === null ? 'questions/' : `media/${index}/discussion/`;
  return parseDiscussion(await groupRequest(context.token, `${interactionPath(context)}${path}`,
    data ? edit ? 'PATCH' : 'POST' : 'GET', data));
}

export async function markMessagesRead(context: InteractionContext, index: number, ids: number[]): Promise<number> {
  const result = await groupRequest(context.token, `${interactionPath(context)}media/${index}/read/`, 'POST', { ids });
  if (!object(result) || typeof result.unread !== 'number' || !Number.isInteger(result.unread) || result.unread < 0) {
    throw new Error('Invalid unread count');
  }
  return result.unread;
}
