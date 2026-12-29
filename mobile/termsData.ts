export type TermsConsent = { terms_version: string; terms_accepted: true };
export type TermsDocument = {
  version: string; title: string; notice: string; accepted: boolean;
  sections: { title: string; body: string }[]; links: { title: string; url: string }[];
};

export function parseTerms(value: unknown): TermsDocument {
  if (!value || typeof value !== 'object' || !('version' in value) || typeof value.version !== 'string' || !value.version ||
      !('title' in value) || typeof value.title !== 'string' || !('notice' in value) || typeof value.notice !== 'string' ||
      !('accepted' in value) || typeof value.accepted !== 'boolean' || !('sections' in value) || !Array.isArray(value.sections) ||
      !value.sections.length || !('links' in value) || !Array.isArray(value.links)) throw new Error('Invalid terms');
  const sections = value.sections.map((part: unknown) => {
    if (!part || typeof part !== 'object' || !('title' in part) || typeof part.title !== 'string' ||
        !('body' in part) || typeof part.body !== 'string') throw new Error('Invalid terms section');
    return { title: part.title, body: part.body };
  });
  const links = value.links.map((link: unknown) => {
    if (!link || typeof link !== 'object' || !('title' in link) || typeof link.title !== 'string' ||
        !('url' in link) || typeof link.url !== 'string' || !/^https:\/\//.test(link.url)) throw new Error('Invalid terms link');
    return { title: link.title, url: link.url };
  });
  return { version: value.version, title: value.title, notice: value.notice, accepted: value.accepted, sections, links };
}

export function parseAcceptedTerms(value: unknown, version: string): TermsDocument {
  const document = parseTerms(value);
  if (!document.accepted || document.version !== version) throw new Error('Terms acceptance was not confirmed');
  return document;
}
