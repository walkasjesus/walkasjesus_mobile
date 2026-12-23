export type Language = 'en' | 'nl';
export const bibleIds = ['openvertaling', 'openvertaling-parafrase', 'statenvertaling', 'asv'] as const;
export type BibleId = typeof bibleIds[number];
type LocalText = { text: string; fallback: boolean };
export type Reference = LocalText & { kind: string; passages: Record<BibleId, string | null> | null };
export type Medium = { title: string; author?: string; type: string; language: string; url: string; sourceIndex: number };
type Drawing = { url: string; author: string };
export type Step = {
  id: number;
  title: string;
  fallback: boolean;
  references: Reference[];
  questions: LocalText[];
  media: Medium[];
  drawing: Drawing | null;
  url: string;
};

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function localized(value: unknown, language: Language): LocalText {
  if (!object(value) || !object(value[language])) throw new Error('Invalid localized text');
  const text = value[language];
  if (typeof text.text !== 'string' || !text.text.trim() || typeof text.fallback !== 'boolean') {
    throw new Error('Invalid localized text');
  }
  return { text: text.text, fallback: text.fallback };
}

function webUrl(value: unknown): string {
  if (typeof value !== 'string' || !/^https?:\/\/[^\s/?#]+/i.test(value)) throw new Error('Invalid URL');
  return value;
}

function passage(value: unknown): string | null {
  if (value === null || (typeof value === 'string' && value.trim())) return value;
  throw new Error('Invalid Bible passage');
}

export function searchSteps(steps: Step[], query: string): Step[] {
  const search = query.trim().toLocaleLowerCase();
  return search ? steps.filter((step) => step.title.toLocaleLowerCase().includes(search)) : steps;
}

export function groupReferences(references: Reference[]): { kind: string; items: { reference: Reference; index: number }[] }[] {
  const order = ['primary', 'direct', 'indirect', 'otlaw', 'example', 'wisdom', 'duplicate', 'study'];
  const groups = new Map<string, { reference: Reference; index: number }[]>();
  references.forEach((reference, index) => {
    const items = groups.get(reference.kind) ?? [];
    items.push({ reference, index });
    groups.set(reference.kind, items);
  });
  return [...order, ...[...groups.keys()].filter((kind) => !order.includes(kind))]
    .filter((kind) => groups.has(kind))
    .map((kind) => ({ kind, items: groups.get(kind)! }));
}

export function parseStep(item: unknown, language: Language): Step {
  if (!object(item) || !Number.isInteger(item.id) || typeof item.id !== 'number' || item.id < 1 || item.id > 77 ||
      !object(item.translations) || !object(item.translations[language]) ||
      !Array.isArray(item.references) || !Array.isArray(item.questions) ||
      !Array.isArray(item.media) || !object(item.urls)) {
    throw new Error('Invalid step');
  }
  const title = item.translations[language];
  if (typeof title.title !== 'string' || !title.title.trim() || typeof title.fallback !== 'boolean') {
    throw new Error('Invalid step title');
  }
  const references = item.references.map((reference: unknown): Reference => {
    if (!object(reference) || typeof reference.kind !== 'string' || !reference.kind.trim()) {
      throw new Error('Invalid reference');
    }
    let passages: Record<BibleId, string | null> | null = null;
    if (reference.passages !== undefined) {
      if (!object(reference.passages) || Object.keys(reference.passages).length !== bibleIds.length) {
        throw new Error('Invalid Bible passages');
      }
      passages = {
        openvertaling: passage(reference.passages.openvertaling),
        'openvertaling-parafrase': passage(reference.passages['openvertaling-parafrase']),
        statenvertaling: passage(reference.passages.statenvertaling),
        asv: passage(reference.passages.asv),
      };
    }
    return { kind: reference.kind, ...localized(reference.display, language), passages };
  });
  const questions = item.questions.map((question: unknown) => localized(question, language));
  const media = item.media.map((medium: unknown, sourceIndex: number): Medium => {
    if (!object(medium) || typeof medium.title !== 'string' || !medium.title.trim() ||
        typeof medium.type !== 'string' || !medium.type.trim() ||
        typeof medium.language !== 'string' || !medium.language.trim() ||
        (medium.author !== undefined && typeof medium.author !== 'string')) {
      throw new Error('Invalid media');
    }
    return { title: medium.title, author: medium.author ?? '', type: medium.type, language: medium.language,
      url: webUrl(medium.url), sourceIndex };
  }).filter((medium: Medium) => ['any', 'unknown', 'en', language].includes(medium.language.toLowerCase()));
  let drawing: Drawing | null = null;
  if (item.drawing != null) {
    if (!object(item.drawing) || typeof item.drawing.author !== 'string' || !item.drawing.author.trim()) {
      throw new Error('Invalid drawing');
    }
    drawing = { url: webUrl(item.drawing.url), author: item.drawing.author };
  }
  return {
    id: item.id, title: title.title, fallback: title.fallback, references, questions, media, drawing,
    url: webUrl(item.urls[language]),
  };
}

export function parseCatalog(value: unknown, language: Language): Step[] {
  if (!object(value) || !Array.isArray(value.steps) || value.steps.length !== 77) {
    throw new Error('Invalid catalog');
  }
  const steps = value.steps.map((item: unknown) => parseStep(item, language));
  if (new Set(steps.map((step) => step.id)).size !== 77 ||
      steps.some((step) => step.id < 1 || step.id > 77)) {
    throw new Error('Invalid step numbers');
  }
  return steps;
}

export function parseLocalizedCatalog(value: unknown): Record<Language, Step[]> {
  return { en: parseCatalog(value, 'en'), nl: parseCatalog(value, 'nl') };
}
