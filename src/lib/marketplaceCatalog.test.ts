import { describe, expect, it } from 'vitest';
import { MARKETPLACE_LISTINGS } from '@/lib/marketplace';
import { ALL, countByCategory, selectListings } from '@/lib/marketplaceCatalog';

const base = { category: ALL, query: '', sort: 'recommended' as const };

describe('marketplaceCatalog', () => {
  it('keeps every listing and puts featured apps first', () => {
    const out = selectListings(MARKETPLACE_LISTINGS, base);
    expect(out).toHaveLength(MARKETPLACE_LISTINGS.length);
    expect(out[0].slug).toBe('jobber');
  });

  it('combines category and search', () => {
    const out = selectListings(MARKETPLACE_LISTINGS, { ...base, category: 'CRM', query: ' hubspot ' });
    expect(out.map((l) => l.slug)).toEqual(['hubspot']);
  });

  it('sorts A to Z without mutating the source', () => {
    const before = MARKETPLACE_LISTINGS.map((l) => l.slug);
    const names = selectListings(MARKETPLACE_LISTINGS, { ...base, sort: 'az' }).map((l) => l.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
    expect(MARKETPLACE_LISTINGS.map((l) => l.slug)).toEqual(before);
  });

  it('counts categories', () => {
    const [all, ...rest] = countByCategory(MARKETPLACE_LISTINGS);
    expect(all).toEqual([ALL, MARKETPLACE_LISTINGS.length]);
    expect(rest.reduce((n, [, c]) => n + c, 0)).toBe(MARKETPLACE_LISTINGS.length);
  });
});
