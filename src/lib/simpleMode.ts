import { moduleHrefs, type MenuChoice, type ModuleId } from './navModules';

/**
 * The focused menu: the daily core, permanently. Everything else is an optional module the person switches on.
 * Pure and unit-tested. It only HIDES navigation entries (routes and permissions are untouched). Accounts created
 * before FOCUSED_DEFAULT_SINCE keep the full menu they know until they choose the focused one.
 */

export const FOCUSED_DEFAULT_SINCE = '2026-12-09T00:00:00Z';

/** The daily core. Every href must be both a route and a nav item (see simpleMode.test.ts). */
export const SIMPLE_NAV_HREFS = [
  '/dashboard',
  '/dashboard/getting-started',
  '/dashboard/activation',
  '/dashboard/sarah',
  '/dashboard/calls',
  '/dashboard/inbox',
  '/dashboard/voicemails',
  '/dashboard/calendar',
  '/dashboard/jobs',
  '/dashboard/customers',
  '/dashboard/leads',
  '/dashboard/quotes',
  '/dashboard/price-book',
  '/dashboard/invoicing',
  '/dashboard/payments',
  '/dashboard/business-profile',
  '/dashboard/phone-numbers',
  '/dashboard/team',
  '/dashboard/billing',
  '/dashboard/settings',
] as const;

const SIMPLE_SET: ReadonlySet<string> = new Set(SIMPLE_NAV_HREFS);

/** Core + switched-on modules + the page the person is on (so a deep link never loses its place in the menu). */
export function filterToSimpleNav<T extends { href: string }>(
  items: readonly T[],
  modules: readonly ModuleId[] = [],
  pathname = '',
): T[] {
  const extra = moduleHrefs(modules);
  let current = '';
  for (const { href } of items) {
    const hit = pathname === href || pathname.startsWith(`${href}/`);
    if (hit && href !== '/dashboard' && href.length > current.length) current = href;
  }
  return items.filter((i) => SIMPLE_SET.has(i.href) || extra.has(i.href) || i.href === current);
}

export interface SimpleModeInput {
  isTechnician: boolean;
  /** profiles.created_at (ISO). Missing/invalid → full menu until the person chooses. */
  createdAt: string | null | undefined;
  /** Tenant has the `full_navigation` feature flag on. */
  fullNavigationFlag: boolean;
  choice: MenuChoice | null;
}

export function isSimpleModeActive(i: SimpleModeInput): boolean {
  if (i.isTechnician || i.fullNavigationFlag) return false;
  if (i.choice) return i.choice === 'focused';
  const created = i.createdAt ? Date.parse(i.createdAt) : Number.NaN;
  return Number.isFinite(created) && created >= Date.parse(FOCUSED_DEFAULT_SINCE);
}
