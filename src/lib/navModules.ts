/**
 * Optional menu modules for the focused (simple) menu. Pure functions plus a guarded storage wrapper.
 * Safe by construction: this only decides which menu entries are SHOWN. Routes, permissions, entitlements,
 * search (Ctrl K) and "All features" are never affected.
 */
export type ModuleId = 'dispatch' | 'reports' | 'marketing' | 'equipment' | 'team' | 'ai';
export type MenuChoice = 'focused' | 'full';

export const MENU_MODULES: readonly { id: ModuleId; hrefs: readonly string[] }[] = [
  { id: 'dispatch', hrefs: ['/dashboard/dispatch', '/dashboard/live-map', '/dashboard/tasks'] },
  { id: 'reports', hrefs: ['/dashboard/analytics', '/dashboard/reports', '/dashboard/profitability', '/dashboard/cash-flow'] },
  { id: 'marketing', hrefs: ['/dashboard/marketing', '/dashboard/reputation', '/dashboard/email-campaigns', '/dashboard/referrals'] },
  { id: 'equipment', hrefs: ['/dashboard/equipment-health', '/dashboard/inventory', '/dashboard/vehicles', '/dashboard/procurement'] },
  { id: 'team', hrefs: ['/dashboard/team-chat', '/dashboard/payroll', '/dashboard/expenses', '/dashboard/time-off'] },
  { id: 'ai', hrefs: ['/dashboard/call-scripts', '/dashboard/ai-quality', '/dashboard/workflows'] },
];

const MODULE_IDS: ReadonlySet<string> = new Set(MENU_MODULES.map((m) => m.id));

export interface MenuPrefs {
  v: 1;
  /** null = the person never chose; the account's default applies. */
  choice: MenuChoice | null;
  modules: ModuleId[];
}

export const EMPTY_MENU_PREFS: MenuPrefs = Object.freeze({ v: 1, choice: null, modules: [] }) as MenuPrefs;
export const MENU_PREFS_STORAGE_PREFIX = 'vireek.nav.menu.v1';
export const MENU_PREFS_EVENT = 'vireek:menu-prefs';
/** Key written by the earlier time-limited simple mode. Read once so that choice survives. */
export const LEGACY_SHOW_ALL_KEY = 'vireek.nav.showAll';
const MAX_RAW_LENGTH = 2_000;

export const menuPrefsKey = (userId: string | null | undefined): string => `${MENU_PREFS_STORAGE_PREFIX}:${userId || 'anon'}`;

/** Never throws. Unknown modules are dropped; anything malformed becomes "no choice yet". */
export function parseMenuPrefs(raw: string | null | undefined, legacyShowAll?: string | null): MenuPrefs {
  const fallback: MenuPrefs =
    legacyShowAll === '1' ? { v: 1, choice: 'full', modules: [] }
    : legacyShowAll === '0' ? { v: 1, choice: 'focused', modules: [] }
    : EMPTY_MENU_PREFS;
  if (!raw || raw.length > MAX_RAW_LENGTH) return fallback;
  try {
    const data = JSON.parse(raw) as { v?: unknown; choice?: unknown; modules?: unknown } | null;
    if (!data || data.v !== 1 || !Array.isArray(data.modules)) return fallback;
    const choice = data.choice === 'focused' || data.choice === 'full' ? data.choice : null;
    const modules = [...new Set(data.modules.filter((m): m is ModuleId => typeof m === 'string' && MODULE_IDS.has(m)))];
    return { v: 1, choice, modules };
  } catch {
    return fallback;
  }
}

export function toggleModuleIn(prefs: MenuPrefs, id: ModuleId): MenuPrefs {
  const modules = prefs.modules.includes(id) ? prefs.modules.filter((m) => m !== id) : [...prefs.modules, id];
  return { ...prefs, modules };
}

export function moduleHrefs(modules: readonly ModuleId[]): ReadonlySet<string> {
  return new Set(MENU_MODULES.filter((m) => modules.includes(m.id)).flatMap((m) => [...m.hrefs]));
}

const memory = new Map<string, MenuPrefs>();

export function loadMenuPrefs(userId: string | null | undefined): MenuPrefs {
  const key = menuPrefsKey(userId);
  try {
    return parseMenuPrefs(localStorage.getItem(key), localStorage.getItem(LEGACY_SHOW_ALL_KEY));
  } catch {
    return memory.get(key) ?? EMPTY_MENU_PREFS;
  }
}

export function saveMenuPrefs(userId: string | null | undefined, prefs: MenuPrefs): void {
  const key = menuPrefsKey(userId);
  memory.set(key, prefs);
  try {
    localStorage.setItem(key, JSON.stringify(prefs));
  } catch {
    /* storage blocked or full: the choice lasts for this visit */
  }
}
