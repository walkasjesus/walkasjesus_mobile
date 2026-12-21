export type PrivateConversation = {
  id: number; other: { id: number; name: string }; unread: number; first_unread: number | null;
};
export type PrivateRecipient = { id: number; name: string };

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function id(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

export function parsePrivateRecipient(value: unknown): PrivateRecipient {
  if (!object(value) || !id(value.id) || typeof value.name !== 'string') throw new Error('Invalid recipient');
  return { id: value.id, name: value.name };
}

export function parsePrivateRecipients(value: unknown): PrivateRecipient[] {
  if (!Array.isArray(value)) throw new Error('Invalid recipients');
  return value.map(parsePrivateRecipient);
}

export function parsePrivateConversation(value: unknown): PrivateConversation {
  if (!object(value) || !id(value.id) || typeof value.unread !== 'number' ||
      !Number.isInteger(value.unread) || value.unread < 0 ||
      !(value.first_unread === null || id(value.first_unread)) ||
      (value.unread === 0) !== (value.first_unread === null)) throw new Error('Invalid private conversation');
  return { id: value.id, other: parsePrivateRecipient(value.other), unread: value.unread, first_unread: value.first_unread };
}

export function parsePrivateConversations(value: unknown): PrivateConversation[] {
  if (!Array.isArray(value)) throw new Error('Invalid private conversations');
  return value.map(parsePrivateConversation);
}
