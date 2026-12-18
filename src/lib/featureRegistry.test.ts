import { describe, expect, it } from 'vitest';
import { ALL_NAV_ITEMS } from '@/components/DashboardNav';
import { PAGES, type PaletteCommand } from './globalSearch';
import { buildPageCommands, buildPageIndex, foldText, rankPages } from './featureRegistry';
import { plainLabel } from './surface/surface';

const menu = buildPageCommands(ALL_NAV_ITEMS.map(({ href, label }) => ({ href, label })));
const index = buildPageIndex(PAGES, menu);
const hrefsOf = (cmds: PaletteCommand[]) => cmds.map((c) => c.href);

describe('foldText', () => {
  it('lowercases, strips accents and collapses spaces', () => {
    expect(foldText('  Caf\u00e9   CALLS ')).toBe('cafe calls');
  });
  it('unifies Arabic and Persian letter variants', () => {
    expect(foldText('\u0643\u0627\u0631')).toBe(foldText('\u06a9\u0627\u0631'));
    expect(foldText('\u0639\u0644\u064a')).toBe(foldText('\u0639\u0644\u06cc'));
  });
  it('maps Persian and Arabic-Indic digits to ASCII and drops ZWNJ', () => {
    expect(foldText('\u06f1\u06f2\u0663')).toBe('123');
    expect(foldText('\u0645\u06cc\u200c\u062e\u0648\u0627\u0647\u0645')).toBe(foldText('\u0645\u06cc\u062e\u0648\u0627\u0647\u0645'));
  });
  it('never throws on empty input', () => {
    expect(foldText('')).toBe('');
  });
});

describe('buildPageCommands', () => {
  it('skips Overview and duplicate routes', () => {
    const cmds = buildPageCommands([
      { href: '/dashboard', label: 'Overview' },
      { href: '/dashboard/calls/', label: 'Call History' },
      { href: '/dashboard/calls', label: 'Call History' },
    ]);
    expect(cmds).toHaveLength(1);
    expect(cmds[0].kind).toBe('page');
  });
  it('uses the supplied display name (translation hook)', () => {
    const [c] = buildPageCommands([{ href: '/dashboard/calls', label: 'Call History' }], () => 'Translated');
    expect(c.label).toBe('Translated');
    expect(c.keywords).toContain('Call History');
  });
  it('covers every unique menu route except Overview', () => {
    const expected = new Set(ALL_NAV_ITEMS.map((i) => i.href.toLowerCase().replace(/\/+$/, '')).filter((h) => h !== '/dashboard'));
    expect(menu.length).toBe(expected.size);
  });
});

describe('buildPageIndex', () => {
  it('keeps curated order, shortcut hints and does not duplicate routes', () => {
    expect(index[0].cmd.id).toBe(PAGES[0].id);
    const keys = index.map((e) => e.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(index.find((e) => e.cmd.href === '/dashboard/calls')?.cmd.shortcutId).toBe('nav.calls');
  });
  it('indexes far more pages than the curated list', () => {
    expect(PAGES.length).toBeLessThan(30);
    expect(index.length).toBeGreaterThan(300);
  });
});

describe('rankPages', () => {
  const perms = { can_view_billing: true, can_manage_team: true, can_edit_business_profile: true };

  it('returns the curated head for an empty query', () => {
    expect(rankPages('', index, perms, { limit: 3 }).map((c) => c.id)).toEqual(PAGES.slice(0, 3).map((c) => c.id));
  });

  it('finds pages that were never in the hand-written list', () => {
    const curated = new Set(PAGES.map((p) => p.href));
    const target = ALL_NAV_ITEMS.find((i) => !curated.has(i.href) && i.href !== '/dashboard' && !i.requiresPermission && !i.ownerOnly);
    expect(target).toBeDefined();
    const label = plainLabel(target!.href, target!.label);
    expect(hrefsOf(rankPages(label, index, perms, { limit: 12 }))).toContain(target!.href);
  });

  it('finds a renamed page by its old name and by a synonym', () => {
    expect(hrefsOf(rankPages('causal roi attribution', index, perms, { limit: 5 }))).toContain('/dashboard/causal-roi');
    expect(hrefsOf(rankPages('did ai pay off', index, perms, { limit: 5 }))).toContain('/dashboard/causal-roi');
  });

  it('every menu route is findable by its own label', () => {
    const missing = menu.filter((c) => !hrefsOf(rankPages(c.label, index, perms, { limit: 12 })).includes(c.href)).map((c) => c.href);
    expect(missing).toEqual([]);
  });

  it('tolerates a one-letter typo', () => {
    expect(hrefsOf(rankPages('invoicng', index, perms, { limit: 5 }))).toContain('/dashboard/invoicing');
  });

  it('honours permissions on curated pages', () => {
    const denied = rankPages('billing', index, { can_view_billing: false }, { limit: 20 });
    expect(hrefsOf(denied)).not.toContain('/dashboard/billing');
    expect(hrefsOf(rankPages('billing', index, { can_view_billing: true }, { limit: 20 }))).toContain('/dashboard/billing');
  });

  it('breaks ties toward frequently used pages without changing the match tier', () => {
    const a: PaletteCommand = { id: 'a', kind: 'page', label: 'Reports Alpha', href: '/dashboard/zz-alpha' };
    const b: PaletteCommand = { id: 'b', kind: 'page', label: 'Reports Beta', href: '/dashboard/zz-beta' };
    const idx = buildPageIndex([], [a, b]);
    expect(rankPages('reports', idx, perms).map((c) => c.id)).toEqual(['a', 'b']);
    expect(rankPages('reports', idx, perms, { frequent: ['/dashboard/zz-beta'] }).map((c) => c.id)).toEqual(['b', 'a']);
    // A weaker match never overtakes a stronger one just because it is used often.
    const exact: PaletteCommand = { id: 'x', kind: 'page', label: 'Reports', href: '/dashboard/zz-exact' };
    const idx2 = buildPageIndex([], [a, exact]);
    expect(rankPages('reports', idx2, perms, { frequent: ['/dashboard/zz-alpha'] })[0].id).toBe('x');
  });

  it('ranks Labs pages after regular pages on equal matches', () => {
    const labHref = '/dashboard/causal-chains';
    const regular: PaletteCommand = { id: 'r', kind: 'page', label: 'Chains Regular', href: '/dashboard/zz-regular' };
    const lab: PaletteCommand = { id: 'l', kind: 'page', label: 'Chains Lab', href: labHref };
    const idx = buildPageIndex([], [lab, regular]);
    expect(idx.find((e) => e.cmd.id === 'l')?.lab).toBe(true);
    expect(rankPages('chains', idx, perms).map((c) => c.id)).toEqual(['r', 'l']);
  });

  it('matches Persian text typed with Arabic letter variants', () => {
    const fa: PaletteCommand = { id: 'fa', kind: 'page', label: '\u06a9\u0627\u0631\u0647\u0627\u06cc \u0645\u0646', href: '/dashboard/zz-fa' };
    const idx = buildPageIndex([], [fa]);
    expect(rankPages('\u0643\u0627\u0631\u0647\u0627\u064a', idx, perms).map((c) => c.id)).toEqual(['fa']);
  });

  it('respects the limit and never returns negative-limit garbage', () => {
    expect(rankPages('a', index, perms, { limit: 4 }).length).toBeLessThanOrEqual(4);
    expect(rankPages('a', index, perms, { limit: -1 })).toEqual([]);
  });
});
