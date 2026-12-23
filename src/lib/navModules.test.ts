import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { MENU_STRINGS } from '@/i18n/menuModulesStrings';
import { LANGUAGES } from '@/lib/i18n';
import {
  EMPTY_MENU_PREFS, MENU_MODULES, loadMenuPrefs, parseMenuPrefs, saveMenuPrefs, toggleModuleIn,
} from './navModules';
import { filterToSimpleNav } from './simpleMode';

afterEach(() => localStorage.clear());

describe('menu modules', () => {
  it('only point at real routes and real menu entries', () => {
    const app = readFileSync(resolve(__dirname, '../App.tsx'), 'utf8');
    const nav = readFileSync(resolve(__dirname, '../components/DashboardNav.tsx'), 'utf8');
    for (const h of MENU_MODULES.flatMap((m) => m.hrefs)) {
      expect(app.includes(`path="${h}"`), `route missing: ${h}`).toBe(true);
      expect(nav.includes(`href: '${h}'`), `nav entry missing: ${h}`).toBe(true);
    }
  });
  it('have text in every language', () => {
    for (const { code } of LANGUAGES) {
      expect(Object.keys(MENU_STRINGS[code]?.modules ?? {}).sort()).toEqual(MENU_MODULES.map((m) => m.id).sort());
    }
  });
  it('never trusts stored data and keeps the old "show all" choice', () => {
    for (const raw of [null, '', 'x', 'null', '{"v":2}', '{"v":1,"modules":1}', 'a'.repeat(3000)]) {
      expect(parseMenuPrefs(raw)).toEqual(EMPTY_MENU_PREFS);
    }
    expect(parseMenuPrefs('{"v":1,"choice":"zzz","modules":["team","team","nope",5]}')).toEqual({ v: 1, choice: null, modules: ['team'] });
    expect(parseMenuPrefs(null, '1').choice).toBe('full');
  });
  it('are saved per person', () => {
    saveMenuPrefs('a', toggleModuleIn(EMPTY_MENU_PREFS, 'reports'));
    expect(loadMenuPrefs('a').modules).toEqual(['reports']);
    expect(loadMenuPrefs('b').modules).toEqual([]);
    expect(toggleModuleIn(loadMenuPrefs('a'), 'reports').modules).toEqual([]);
  });
  it('add their pages, and the current page, to the focused menu', () => {
    const items = ['/dashboard/calls', '/dashboard/tasks', '/dashboard/win-cards'].map((href) => ({ href }));
    const hrefs = (r: { href: string }[]) => r.map((i) => i.href);
    expect(hrefs(filterToSimpleNav(items))).toEqual(['/dashboard/calls']);
    expect(hrefs(filterToSimpleNav(items, ['dispatch']))).toEqual(['/dashboard/calls', '/dashboard/tasks']);
    expect(hrefs(filterToSimpleNav(items, [], '/dashboard/win-cards/7'))).toEqual(['/dashboard/calls', '/dashboard/win-cards']);
  });
});
