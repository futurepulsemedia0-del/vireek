import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SETTINGS_HUB_ROUTE, SETTINGS_REDIRECTS, SETTINGS_REGISTRY } from './registry';

const read = (rel: string) => readFileSync(join(process.cwd(), rel), 'utf8');
const app = read('src/App.tsx');
const nav = read('src/components/DashboardNav.tsx');
const appRoutes = new Set([...app.matchAll(/path=["'](\/dashboard\/[^"']+)["']/g)].map((m) => m[1]));

/** Text of the <Route ...> element that declares `path`, up to its closing tag. */
function routeBlock(path: string): string {
  const i = app.indexOf(`path="${path}"`);
  if (i < 0) return '';
  const end = app.indexOf('/>', app.indexOf('element=', i));
  return app.slice(i, end + 2);
}

describe('settings wiring (App.tsx, nav, registry)', () => {
  it('serves the hub at /dashboard/settings and the profile page at /dashboard/settings/account', () => {
    expect(routeBlock(SETTINGS_HUB_ROUTE)).toContain('<SettingsHubPage />');
    expect(routeBlock('/dashboard/settings/account')).toContain('<SettingsPage />');
  });

  it('every registry route is a real route in App.tsx', () => {
    for (const x of SETTINGS_REGISTRY) expect(appRoutes.has(x.route), x.route).toBe(true);
  });

  it('every /dashboard/settings/* route is in the registry or is a declared redirect', () => {
    const registered = new Set(SETTINGS_REGISTRY.map((x) => x.route));
    for (const r of appRoutes) {
      if (!r.startsWith('/dashboard/settings/')) continue;
      expect(registered.has(r) || r in SETTINGS_REDIRECTS, r).toBe(true);
    }
  });

  it('legacy URLs redirect to their canonical page, are not registry routes, and keep old links alive', () => {
    expect(Object.keys(SETTINGS_REDIRECTS)).toContain('/dashboard/settings/center');
    const registered = new Set(SETTINGS_REGISTRY.map((x) => x.route));
    for (const [from, to] of Object.entries(SETTINGS_REDIRECTS)) {
      expect(registered.has(from), from).toBe(false);
      expect(routeBlock(from), from).toContain(`<Navigate to="${to}" replace />`);
    }
  });

  it('the old Settings Center page and nav item are gone', () => {
    expect(app).not.toContain('SettingsCenterPage');
    expect(nav).not.toContain("href: '/dashboard/settings/center'");
  });

  it('nav permission gates agree with the registry wherever the nav declares one', () => {
    const byRoute = new Map(SETTINGS_REGISTRY.map((x) => [x.route, x]));
    const items = [...nav.matchAll(/\{\s*label:\s*'[^']+',\s*href:\s*'([^']+)'[^}]*?\}/g)];
    let checked = 0;
    for (const m of items) {
      const entry = byRoute.get(m[1]);
      if (!entry) continue;
      const perm = m[0].match(/requiresPermission:\s*'([^']+)'/)?.[1];
      const owner = /ownerOnly:\s*true/.test(m[0]);
      if (owner) expect(entry.permission, m[1]).toBe('owner');
      else if (perm) expect(entry.permission, m[1]).toBe(perm);
      if (owner || perm) checked++;
    }
    expect(checked).toBeGreaterThan(10);
  });
});
