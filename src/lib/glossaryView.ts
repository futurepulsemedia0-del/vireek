import type { GlossaryTerm } from '@/lib/glossary';

/** Bucket for terms that do not start with a Latin letter, e.g. "10DLC". */
export const NUMERIC_BUCKET = '#';
export const LETTERS = [NUMERIC_BUCKET, ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];

export function letterOf(term: string): string {
  const first = term.trim().charAt(0).toUpperCase();
  return first >= 'A' && first <= 'Z' ? first : NUMERIC_BUCKET;
}

export function letterAnchor(letter: string): string {
  return letter === NUMERIC_BUCKET ? 'letter-num' : `letter-${letter}`;
}

/** Lowercase, without accents or punctuation, so "textback" finds "Text-Back". */
function fold(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
}

function rank(term: GlossaryTerm, needle: string): number {
  const name = fold(term.term);
  if (name.startsWith(needle)) return 0;
  if (name.includes(needle)) return 1;
  return fold(term.definition).includes(needle) ? 2 : -1;
}

/** Keeps the incoming order without a query; with one, name matches come first. */
export function filterTerms(terms: GlossaryTerm[], query: string, category: string | null): GlossaryTerm[] {
  const inCategory = category ? terms.filter((t) => t.category === category) : terms;
  const needle = fold(query);
  if (!needle) return query.trim() ? [] : inCategory;
  return inCategory
    .map((term) => ({ term, score: rank(term, needle) }))
    .filter((r) => r.score >= 0)
    .sort((a, b) => a.score - b.score)
    .map((r) => r.term);
}

export function groupByLetter(terms: GlossaryTerm[]): Array<[string, GlossaryTerm[]]> {
  const groups = new Map<string, GlossaryTerm[]>();
  for (const term of terms) {
    const letter = letterOf(term.term);
    groups.set(letter, [...(groups.get(letter) ?? []), term]);
  }
  return LETTERS.filter((l) => groups.has(l)).map((l) => [l, groups.get(l) ?? []]);
}

/** Flattens the groups so that "previous" and "next" follow what is on screen. */
export function displayOrder(terms: GlossaryTerm[], searching: boolean): GlossaryTerm[] {
  return searching ? terms : groupByLetter(terms).flatMap(([, list]) => list);
}

export function relatedByCategory(terms: GlossaryTerm[], current: GlossaryTerm, limit = 4): GlossaryTerm[] {
  const peers = terms.filter((t) => t.category === current.category);
  const at = peers.findIndex((t) => t.slug === current.slug);
  return Array.from({ length: Math.min(limit, peers.length - 1) }, (_, i) => peers[(at + i + 1) % peers.length]);
}
