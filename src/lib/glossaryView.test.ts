import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GLOSSARY_CATEGORIES, GLOSSARY_TERMS, getSortedTerms } from './glossary';
import { displayOrder, filterTerms, groupByLetter, letterOf, relatedByCategory } from './glossaryView';

const terms = getSortedTerms();

describe('glossary view', () => {
  it('buckets numeric terms under #', () => {
    expect(letterOf('10DLC')).toBe('#');
    expect(letterOf('hvac')).toBe('H');
  });

  it('searches names first and ignores punctuation', () => {
    expect(filterTerms(terms, 'textback', null)[0].slug).toBe('sms-text-back');
    expect(filterTerms(terms, 'token', null)[0].slug).toBe('token');
    expect(filterTerms(terms, '???', null)).toEqual([]);
  });

  it('keeps every term exactly once when grouped', () => {
    const grouped = groupByLetter(terms).flatMap(([, list]) => list);
    expect(new Set(grouped.map((t) => t.slug)).size).toBe(terms.length);
    expect(displayOrder(terms, false)).toEqual(grouped);
  });

  it('suggests peers from the same category, never itself', () => {
    for (const term of terms) {
      const peers = relatedByCategory(terms, term);
      expect(peers.every((p) => p.category === term.category && p.slug !== term.slug)).toBe(true);
    }
  });
});

describe('glossary data', () => {
  it('has unique slugs and known categories', () => {
    expect(new Set(GLOSSARY_TERMS.map((t) => t.slug)).size).toBe(GLOSSARY_TERMS.length);
    const known = new Set(GLOSSARY_CATEGORIES.map((c) => c.slug));
    expect(GLOSSARY_TERMS.filter((t) => !known.has(t.category))).toEqual([]);
  });

  it('only links to routes and anchors that exist', () => {
    const app = readFileSync('src/App.tsx', 'utf8');
    const routes = [...app.matchAll(/path="(\/[^"*]*)"/g)].map((m) => new RegExp(`^${m[1].replace(/:[^/]+/g, '[^/]+')}$`));
    for (const link of GLOSSARY_TERMS.flatMap((t) => t.relatedLinks ?? [])) {
      const [path, anchor] = link.href.split('#');
      expect(routes.some((r) => r.test(path)), link.href).toBe(true);
      if (path === '/glossary' && anchor) expect(GLOSSARY_TERMS.some((t) => t.slug === anchor), link.href).toBe(true);
    }
  });
});
