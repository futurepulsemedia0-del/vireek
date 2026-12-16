import { describe, expect, it } from 'vitest';
import { ALL_NAV_ITEMS } from '@/components/DashboardNav';
import { AREAS, activeArea, buildAreas } from './navAreas';

const items = ALL_NAV_ITEMS.map(({ href, label }) => ({ href, label }));

describe('navAreas', () => {
  it('places every page except Overview exactly once', () => {
    const placed = buildAreas(items).flatMap((g) => [...g.tabs, ...g.rest].map((i) => i.href));
    const expected = [...new Set(items.map((i) => i.href))].filter((h) => h !== '/dashboard');
    expect(placed.sort()).toEqual(expected.sort());
  });

  it('only names tabs that exist in the menu', () => {
    const hrefs = new Set(items.map((i) => i.href));
    for (const a of AREAS) for (const t of [...a.tabs, ...(a.also ?? [])]) expect(hrefs.has(t), `${a.id}: ${t}`).toBe(true);
  });

  it('never lists a page as a tab of two areas', () => {
    const all = AREAS.flatMap((a) => [...a.tabs, ...(a.also ?? [])]);
    expect(new Set(all).size).toBe(all.length);
  });

  it('finds the area of detail pages and ignores Overview', () => {
    const groups = buildAreas(items);
    expect(activeArea(groups, '/dashboard/jobs/123')?.group.area.id).toBe('schedule');
    expect(activeArea(groups, '/dashboard')).toBeNull();
  });
});
