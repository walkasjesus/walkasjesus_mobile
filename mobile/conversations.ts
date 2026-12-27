import { emoji } from './mediaInteractions.ts';

export const channelIcons = ['chat', 'prayer', 'book', 'heart', 'people'] as const;
export type ChannelIcon = typeof channelIcons[number];
export type Conversation = { id: number; step_id: number | null; name: string; icon: ChannelIcon;
  image_updated_at: string | null; unread: number; first_unread: number | null; is_pinned?: boolean };
export type ReplyPreview = { id: number; user_id: number; name: string; text: string; has_image: boolean };
export type ConversationMessage = {
  id: number; user_id: number; name: string; own: boolean; text: string; reply_to: number | null; created_at: string;
  reply: ReplyPreview | null;
  reactions: Record<string, number>; reactors: { user_id: number; name: string | null; emoji: string }[];
  own_reaction: string; read: boolean; has_image: boolean; peer_read?: boolean;
};
export type MessagePage = { messages: ConversationMessage[]; more: boolean; can_write: boolean };

export async function initialMessagePage(
  load: (cursor?: { after: number }) => Promise<MessagePage>, anchor: number | null,
) {
  const latest = await load();
  if (anchor === null || latest.messages.some((message) => message.id === anchor)) {
    return { page: latest, older: latest.more, later: false, loadContext: false };
  }
  const page = await load({ after: anchor - 1 });
  return { page, older: anchor > 1, later: page.more, loadContext: anchor > 1 };
}

export function replyExcerpt(text: string): string {
  const normalized = text.replace(/\s+/g, ' ').trim();
  return (normalized.match(/.+?(?:[.!?]+(?=\s|$)|$)/g) ?? []).slice(0, 2).map((part) => part.trim()).join(' ');
}

export function messagePagePath(path: string, cursor?: { before: number } | { after: number }): string {
  const query = new URLSearchParams();
  if (cursor) {
    if ('before' in cursor) query.set('before', String(cursor.before));
    else query.set('after', String(cursor.after));
  }
  const suffix = query.toString();
  return suffix ? `${path}?${suffix}` : path;
}

export function messageLinks(text: string): string[] {
  const found = text.match(/https?:\/\/[^\s<>"']+/gi) ?? [];
  return [...new Set(found.map((link) => {
    let value = link.replace(/[.,!?;:]+$/, '');
    while (value.endsWith(')') && (value.match(/\)/g)?.length ?? 0) > (value.match(/\(/g)?.length ?? 0)) {
      value = value.slice(0, -1);
    }
    try {
      const url = new URL(value);
      return (url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password ? value : '';
    } catch {
      return '';
    }
  }).filter(Boolean))];
}

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function id(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

function parseReply(value: unknown, replyId: number | null): ReplyPreview | null {
  if (value === null && replyId === null) return null;
  if (!object(value) || !id(value.id) || value.id !== replyId || !id(value.user_id) ||
      typeof value.name !== 'string' || typeof value.text !== 'string' || typeof value.has_image !== 'boolean') {
    throw new Error('Invalid reply preview');
  }
  return { id: value.id, user_id: value.user_id, name: value.name, text: value.text, has_image: value.has_image };
}

export function parseConversation(value: unknown): Conversation {
  if (!object(value) || !id(value.id) || !(value.step_id === null || (id(value.step_id) && value.step_id <= 77)) ||
      typeof value.name !== 'string' || (value.step_id === null && !value.name.trim()) ||
      typeof value.icon !== 'string' || !channelIcons.some((icon) => icon === value.icon) ||
      !(value.is_pinned === undefined || typeof value.is_pinned === 'boolean') ||
      !(value.image_updated_at === null || typeof value.image_updated_at === 'string') ||
      typeof value.unread !== 'number' || !Number.isInteger(value.unread) || value.unread < 0 ||
      !(value.first_unread === null || id(value.first_unread)) ||
      (value.unread === 0) !== (value.first_unread === null)) {
    throw new Error('Invalid conversation');
  }
  const icon = channelIcons.find((item) => item === value.icon);
  if (!icon) throw new Error('Invalid channel icon');
  return { id: value.id, step_id: value.step_id, name: value.name, icon,
    image_updated_at: value.image_updated_at, unread: value.unread, first_unread: value.first_unread,
    ...(value.is_pinned === undefined ? {} : { is_pinned: value.is_pinned }) };
}

export function parseConversationList(value: unknown): { conversations: Conversation[]; can_write: boolean; channel_management?: boolean } {
  if (!object(value) || !Array.isArray(value.conversations) || typeof value.can_write !== 'boolean' ||
      !(value.channel_management === undefined || typeof value.channel_management === 'boolean')) {
    throw new Error('Invalid conversation list');
  }
  const conversations = value.conversations.map(parseConversation);
  if (value.channel_management === true && conversations.some((item) => item.is_pinned === undefined)) {
    throw new Error('Missing channel pin status');
  }
  return { conversations, can_write: value.can_write,
    ...(value.channel_management === undefined ? {} : { channel_management: value.channel_management }) };
}

export function parseMessagePage(value: unknown, search?: string): MessagePage {
  if (!object(value) || !Array.isArray(value.messages) || typeof value.more !== 'boolean' || typeof value.can_write !== 'boolean') {
    throw new Error('Invalid message page');
  }
  if (search !== undefined && value.search !== search) throw new Error('Search was not applied');
  const messages = value.messages.map((item: unknown): ConversationMessage => {
    if (!object(item) || !id(item.id) || !id(item.user_id) || typeof item.name !== 'string' ||
        typeof item.own !== 'boolean' || typeof item.read !== 'boolean' || typeof item.has_image !== 'boolean' ||
        !(item.peer_read === undefined || typeof item.peer_read === 'boolean') || typeof item.text !== 'string' ||
        !(item.reply_to === null || id(item.reply_to)) || typeof item.created_at !== 'string' ||
        !object(item.reactions) || !Array.isArray(item.reactors) || typeof item.own_reaction !== 'string' ||
        (item.own_reaction !== '' && !emoji.some((reaction) => reaction === item.own_reaction))) {
      throw new Error('Invalid conversation message');
    }
    const reactions: Record<string, number> = {};
    for (const [reaction, count] of Object.entries(item.reactions)) {
      if (!emoji.some((allowed) => allowed === reaction) || !id(count)) throw new Error('Invalid conversation reaction');
      reactions[reaction] = count;
    }
    const reactors = item.reactors.map((reactor: unknown) => {
      if (!object(reactor) || !id(reactor.user_id) || !(reactor.name === null || typeof reactor.name === 'string') ||
          typeof reactor.emoji !== 'string' || !emoji.some((reaction) => reaction === reactor.emoji)) {
        throw new Error('Invalid conversation reactor');
      }
      return { user_id: reactor.user_id, name: reactor.name, emoji: reactor.emoji };
    });
    const reply = parseReply(item.reply, item.reply_to);
    return { id: item.id, user_id: item.user_id, name: item.name, own: item.own,
      text: item.text, reply_to: item.reply_to, created_at: item.created_at,
      reply,
      reactions, reactors, own_reaction: item.own_reaction, read: item.read, has_image: item.has_image,
      ...(typeof item.peer_read === 'boolean' ? { peer_read: item.peer_read } : {}) };
  });
  if (messages.some((item, index) => index > 0 && item.id <= messages[index - 1].id)) {
    throw new Error('Invalid message order');
  }
  return { messages, more: value.more, can_write: value.can_write };
}

