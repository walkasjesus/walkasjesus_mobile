import { parseGroupMediaImage } from './mediaInteractions.ts';

export type ReportKind = 'channel' | 'private' | 'media';
export type ReportTarget = { kind: ReportKind; id: number; text: string; imagePath?: string };
export const reportLabels = {
  en: {
    kinds: { channel: 'Group message', private: 'Private message', media: 'Comment or question', group_media: 'Group media' },
    reasons: { harassment: 'Harassment', privacy: 'Privacy', rights: 'Copyright or other rights', spam: 'Spam', other: 'Other', erased: 'Erased' },
  },
  nl: {
    kinds: { channel: 'Groepsbericht', private: 'Privébericht', media: 'Reactie of vraag', group_media: 'Groepsmedia' },
    reasons: { harassment: 'Ongewenst gedrag', privacy: 'Privacy', rights: 'Auteursrecht of andere rechten', spam: 'Spam', other: 'Anders', erased: 'Gewist' },
  },
} as const;
function kind(value: unknown): keyof typeof reportLabels.en.kinds {
  if (value !== 'channel' && value !== 'private' && value !== 'media' && value !== 'group_media') throw new Error('Invalid report kind');
  return value;
}
function reason(value: unknown): keyof typeof reportLabels.en.reasons {
  if (value !== 'harassment' && value !== 'privacy' && value !== 'rights' && value !== 'spam' && value !== 'other' && value !== 'erased') {
    throw new Error('Invalid report reason');
  }
  return value;
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
export function record(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) throw new Error('Invalid privacy response');
  return value;
}
export function integer(value: unknown, minimum = 0): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < minimum) throw new Error('Invalid privacy identifier or count');
  return value;
}
export function text(value: unknown): string {
  if (typeof value !== 'string') throw new Error('Invalid privacy text');
  return value;
}
function timestamp(value: unknown) {
  const parsed = text(value);
  if (!Number.isFinite(Date.parse(parsed))) throw new Error('Invalid privacy timestamp');
  return parsed;
}
function rows(value: unknown, field: string) {
  const items = record(value)[field];
  if (!Array.isArray(items)) throw new Error('Invalid privacy list');
  return items.map(record);
}
export function deletionPreview(value: unknown) {
  return rows(value, 'last_led_groups').map((item) => ({ id: integer(item.id, 1), name: text(item.name) }));
}
export function blockPage(value: unknown) {
  const data = record(value);
  return { blocks: rows(data, 'blocks').map((item) => integer(item.user_id, 1)),
    next: data.next_before === null ? null : integer(data.next_before, 1) };
}
export function reportPage(value: unknown) {
  const data = record(value);
  return { reports: rows(data, 'reports').map((item) => ({
    id: integer(item.id, 1), kind: kind(item.kind), reason: reason(item.reason), createdAt: timestamp(item.created_at),
  })), next: data.next_after === null ? null : integer(data.next_after, 1) };
}
export function reportDetail(value: unknown) {
  const data = record(value);
  return { id: integer(data.id, 1), text: text(data.text), reason: reason(data.reason),
    explanation: text(data.explanation), image: data.image === null ? null : parseGroupMediaImage({ image: data.image }) };
}
export function inactivePage(value: unknown) {
  const data = record(value);
  return { accounts: rows(data, 'accounts').map((item) => ({
    id: integer(item.id, 1), name: text(item.name), email: text(item.email),
    lastActivity: timestamp(item.last_activity_at), warningAt: timestamp(item.warning_at),
  })), next: data.next_after === null ? null : integer(data.next_after, 1) };
}
export function grantPage(value: unknown) {
  const data = record(value);
  return { grants: rows(data, 'grants').map((item) => ({
    id: integer(item.id, 1), groupId: integer(item.group_id, 1), userId: integer(item.user_id, 1),
    start: timestamp(item.started_at), end: timestamp(item.ended_at), revoked: item.revoked_at === null ? false : !!timestamp(item.revoked_at),
  })), next: data.next_before === null ? null : integer(data.next_before, 1) };
}
export function privacyJobs(value: unknown) {
  const data = record(value);
  return { pending: integer(data.pending), jobs: rows(data, 'jobs').map((item) => ({
    id: integer(item.id, 1), attempts: integer(item.attempts), error: text(item.error),
  })) };
}
