import { describe, expect, it } from 'vitest';
import { buildSiteIndex, searchSite } from './siteSearch';
import { allNews } from './news';

describe('site search and news', () => {
  const index = buildSiteIndex();
  it('covers all four sources and never links into the dashboard', () => {
    expect(new Set(index.map((e) => e.type)).size).toBe(4);
    expect(index.some((e) => e.href.startsWith('/dashboard'))).toBe(false);
  });
  it('returns nothing for empty or unknown queries', () => {
    expect(searchSite(index, ' ')).toEqual([]);
    expect(searchSite(index, 'zzzzqqq')).toEqual([]);
  });
  it('lists news newest first', () => {
    const times = allNews().map((n) => Date.parse(n.date));
    expect(times.every((t, i) => !Number.isNaN(t) && (i === 0 || times[i - 1] >= t))).toBe(true);
  });
});
