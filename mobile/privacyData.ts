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
