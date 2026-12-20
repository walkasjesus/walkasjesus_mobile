export function parseKjvAvailability(value: unknown): boolean {
  if (value === null || typeof value !== 'object' || Array.isArray(value) ||
      typeof (value as Record<string, unknown>).available !== 'boolean') {
    throw new Error('Invalid KJV availability');
  }
  return (value as { available: boolean }).available;
}

export function parseKjvPassages(value: unknown, count: number): (string | null)[] {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Invalid KJV passages');
  }
  const passages = (value as Record<string, unknown>).passages;
  if (!Array.isArray(passages) || passages.length !== count ||
      passages.some((item) => item !== null && (typeof item !== 'string' || !item.trim()))) {
    throw new Error('Invalid KJV passages');
  }
  return passages;
}
