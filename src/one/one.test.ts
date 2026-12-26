// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LEGACY_STAFF_ALIASES, consoleRedirect, isCustomerPath, parseEnabledHosts, toConsolePath } from '@/lib/hosts';
import { LANGUAGES } from '@/lib/i18n';
import { ALIASES, parseStaffRoutes, staffOnlyModules } from '../../scripts/one/staff-routes.mjs';
import { staffStubPlugin } from '../../scripts/one/vite-plugin.mjs';
import { decideGate, type GateInput } from './gate';
import { groupOf, titleFor } from './nav';

const app = readFileSync('src/App.tsx', 'utf8');
const routes = parseStaffRoutes(app);

describe('staff route table', () => {
  it('covers every StaffRoute in App.tsx and agrees with the Worker mapping', () => {
    expect(routes.length).toBeGreaterThanOrEqual(80);
    expect(ALIASES).toEqual(LEGACY_STAFF_ALIASES);
    for (const r of routes) expect(toConsolePath(r.legacy)).toBe(r.path);
  });

  it('gives every tool a menu group', () => {
    expect(routes.filter((r) => !r.unavailable && groupOf(r.path) === 'other').map((r) => r.path)).toEqual([]);
    expect(titleFor('/company-kpis')).toBe('Company KPIs');
  });

  it('never marks a shared page as staff-only', () => {
    const modules = staffOnlyModules(app);
    expect(modules.has('@/pages/FeatureUnavailablePage')).toBe(false);
    const customerApp = app.replace(/<Route\s+path="[^"]+"\s+element=\{\s*<StaffRoute>[\s\S]*?<\/StaffRoute>/g, '');
    for (const [, name] of modules) expect(customerApp).not.toMatch(new RegExp(`<${name}[\\s/>]`));
  });

  it('fails loudly on a route shape it cannot read', () => {
    expect(() => parseStaffRoutes('<Route element={<StaffRoute><X/></StaffRoute>} path="/staff/x" />')).toThrow(/Parsed 0/);
  });
});

describe('customer build stub', () => {
  type Stub = { configResolved(c: unknown): void; resolveId(id: string): string | null; load(id: string): string | null };
  const plugin = (hosts: string) => {
    const p = staffStubPlugin() as unknown as Stub;
    p.configResolved({ root: process.cwd(), env: { VITE_ENABLED_HOSTS: hosts } });
    return p;
  };

  it('replaces staff pages only when "one" is enabled', () => {
    const id = '@/pages/admin/StaffAbusePage';
    expect(plugin('app').resolveId(id)).toBeNull();
    const on = plugin('app,one');
    expect(on.load(on.resolveId(id)!)).toContain('export const StaffAbusePage');
    expect(on.resolveId('@/pages/FeatureUnavailablePage')).toBeNull();
    // Vite's alias runs first, so these are the shapes the plugin really receives.
    expect(on.resolveId('/src/pages/admin/StaffAbusePage')).not.toBeNull();
    expect(on.resolveId(`${process.cwd()}/src/pages/admin/StaffAbusePage`)).not.toBeNull();
  });
});

describe('client redirect', () => {
  const on = parseEnabledHosts('one');
  it('moves production staff URLs only', () => {
    expect(consoleRedirect(new URL('https://vireek.com/staff/coi?a=1'), on)).toBe('https://one.vireek.com/coi?a=1');
    expect(consoleRedirect(new URL('https://vireek.com/staffing'), on)).toBeNull();
    expect(consoleRedirect(new URL('http://localhost:5173/staff/coi'), on)).toBeNull();
    expect(consoleRedirect(new URL('https://vireek.com/staff/coi'), parseEnabledHosts(''))).toBeNull();
  });
  it('knows which paths belong to the product', () => {
    expect(isCustomerPath('/dashboard/leads')).toBe(true);
    expect(isCustomerPath('/dashboard/settings/security')).toBe(false);
    expect(isCustomerPath('/dashboard/hiring')).toBe(false);
  });
});

describe('gate', () => {
  const base: GateInput = { currentLevel: 'aal2', nextLevel: 'aal2', isStaff: true, breakGlass: false };
  it.each([
    [{}, 'allow'],
    [{ currentLevel: 'aal1' }, 'step-up'],
    [{ currentLevel: 'aal1', nextLevel: 'aal1' }, 'enroll'],
    [{ currentLevel: 'aal1', nextLevel: 'aal1', breakGlass: true }, 'allow'],
    [{ currentLevel: 'aal1', nextLevel: 'aal1', isStaff: false }, 'no-access'],
    [{ isStaff: false, breakGlass: true }, 'no-access'],
    [{ errorCode: 'unknown' }, 'error'],
    [{ currentLevel: 'aal1', nextLevel: 'aal1', errorCode: '42501' }, 'enroll'],
  ] as const)('%o → %s', (patch, expected) => {
    expect(decideGate({ ...base, ...patch })).toBe(expected);
  });
});

describe('shell strings', () => {
  it('has the same keys in every language', async () => {
    const { ONE_STRINGS } = await import('./strings');
    const keys = (o: object): string[] => Object.entries(o).flatMap(([k, v]) => (typeof v === 'string' ? [k] : keys(v).map((s) => `${k}.${s}`)));
    expect(Object.keys(ONE_STRINGS).sort()).toEqual(LANGUAGES.map((l) => l.code).sort());
    for (const bundle of Object.values(ONE_STRINGS)) expect(keys(bundle).sort()).toEqual(keys(ONE_STRINGS.en).sort());
  });
});
