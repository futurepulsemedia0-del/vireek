import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FOCUSED_DEFAULT_SINCE, SIMPLE_NAV_HREFS, filterToSimpleNav, isSimpleModeActive } from './simpleMode';

const base = { isTechnician: false, fullNavigationFlag: false, choice: null };
const newer = '2030-01-01T00:00:00Z';
const older = '2020-01-01T00:00:00Z';

describe('isSimpleModeActive', () => {
  it('is the permanent default for new accounts and never for older ones', () => {
    expect(isSimpleModeActive({ ...base, createdAt: newer })).toBe(true);
    expect(isSimpleModeActive({ ...base, createdAt: FOCUSED_DEFAULT_SINCE })).toBe(true);
    expect(isSimpleModeActive({ ...base, createdAt: older })).toBe(false);
  });
  it("respects the person's choice over the account default", () => {
    expect(isSimpleModeActive({ ...base, createdAt: older, choice: 'focused' })).toBe(true);
    expect(isSimpleModeActive({ ...base, createdAt: newer, choice: 'full' })).toBe(false);
  });
  it('never trims technicians or flagged tenants, and fails toward the full menu', () => {
    expect(isSimpleModeActive({ ...base, createdAt: newer, isTechnician: true, choice: 'focused' })).toBe(false);
    expect(isSimpleModeActive({ ...base, createdAt: newer, fullNavigationFlag: true })).toBe(false);
    expect(isSimpleModeActive({ ...base, createdAt: null })).toBe(false);
    expect(isSimpleModeActive({ ...base, createdAt: 'garbage' })).toBe(false);
  });
});

describe('simple navigation', () => {
  it('stays a small set of unique entries', () => {
    expect(SIMPLE_NAV_HREFS.length).toBeLessThanOrEqual(20);
    expect(new Set(SIMPLE_NAV_HREFS).size).toBe(SIMPLE_NAV_HREFS.length);
  });
  it('filters by href and keeps order of the input', () => {
    const items = [{ href: '/dashboard/x' }, { href: '/dashboard/jobs' }, { href: '/dashboard' }];
    expect(filterToSimpleNav(items).map((i) => i.href)).toEqual(['/dashboard/jobs', '/dashboard']);
  });
  it('every simple href is a real route and a real nav entry (static check of App.tsx and DashboardNav.tsx)', () => {
    const app = readFileSync(resolve(__dirname, '../App.tsx'), 'utf8');
    const nav = readFileSync(resolve(__dirname, '../components/DashboardNav.tsx'), 'utf8');
    for (const h of SIMPLE_NAV_HREFS) {
      expect(app.includes(`path="${h}"`), `route missing: ${h}`).toBe(true);
      expect(nav.includes(`href: '${h}'`), `nav entry missing: ${h}`).toBe(true);
    }
  });
});
