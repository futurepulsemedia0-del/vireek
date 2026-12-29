/**
 * The sidebar's information architecture: a few AREAS, each with a short row of TABS; every other page of the area
 * sits under "More", grouped by its existing hub. Placement is derived from the pillar and hub rules, so a page can
 * never fall out of the menu: anything unmatched lands in "Settings".
 */
import { isLab, pillarFor } from './surface';
import { hubFor } from './navHubs';

export type AreaId = 'calls' | 'schedule' | 'customers' | 'money' | 'reports' | 'marketing' | 'equipment' | 'team' | 'ai' | 'settings' | 'labs';

export interface AreaDef {
  id: AreaId;
  label: string;
  /** Pages shown as tabs, in this order. Hidden automatically when the person may not open them. */
  tabs: readonly string[];
  /** Pages that always belong here without being tabs (overrides the hub rules). */
  also?: readonly string[];
}

const d = (path: string) => `/dashboard/${path}`;

export const AREAS: readonly AreaDef[] = [
  { id: 'calls', label: 'Calls', tabs: [d('calls'), d('live-ops'), d('live-calls'), d('voicemails'), d('inbox'), d('call-queue'), d('desk')] },
  { id: 'schedule', label: 'Schedule', tabs: [d('calendar'), d('jobs'), d('dispatch'), d('tasks'), d('live-map')] },
  { id: 'customers', label: 'Customers', tabs: [d('customers'), d('leads'), d('quotes'), d('price-book'), d('memberships')] },
  { id: 'money', label: 'Money', tabs: [d('invoicing'), d('payments'), d('receivables'), d('expenses'), d('payroll')] },
  { id: 'reports', label: 'Reports', tabs: [d('analytics'), d('reports'), d('profitability'), d('cash-flow'), d('insights')] },
  { id: 'marketing', label: 'Marketing', tabs: [d('marketing'), d('reviews'), d('email-campaigns'), d('referrals')] },
  { id: 'equipment', label: 'Equipment', tabs: [d('equipment'), d('inventory'), d('equipment-passports'), d('vehicles'), d('procurement')] },
  {
    id: 'team',
    label: 'Team',
    tabs: [d('team-chat'), d('team'), d('technician-performance'), d('time-off'), d('training')],
    also: [d('team/org-chart'), d('hr')],
  },
  { id: 'ai', label: 'AI', tabs: [d('sarah'), d('ai-quality'), d('workflows'), d('agent-governance'), d('security-center')] },
  { id: 'settings', label: 'Settings', tabs: [d('settings'), d('business-profile'), d('phone-numbers'), d('billing'), d('integrations')] },
  { id: 'labs', label: 'Labs', tabs: [] },
];

const HUB_AREA: Record<string, AreaId> = {
  'answer-calls': 'calls', 'answer-phone': 'calls', 'answer-more': 'calls',
  'answer-insights': 'reports', 'grow-reports': 'reports',
  'answer-leads': 'customers', 'grow-customers': 'customers', 'grow-sales': 'customers',
  'dispatch-schedule': 'schedule', 'dispatch-field': 'schedule', 'dispatch-compliance': 'schedule', 'dispatch-more': 'schedule',
  'grow-money': 'money', 'grow-finance': 'money', 'grow-more': 'money',
  'grow-marketing': 'marketing',
  'dispatch-equipment': 'equipment', 'dispatch-inventory': 'equipment', 'dispatch-fleet': 'equipment',
  'dispatch-workforce': 'team', 'dispatch-network': 'team',
  'grow-automation': 'ai', 'settings-ai': 'ai',
};

export interface AreaItem {
  href: string;
  label: string;
}

export function areaFor(href: string, label: string): AreaId {
  const fixed = AREAS.find((a) => a.tabs.includes(href) || a.also?.includes(href));
  if (fixed) return fixed.id;
  if (isLab(href)) return 'labs';
  const hub = hubFor(pillarFor(href) ?? 'settings', label).id;
  return HUB_AREA[hub] ?? 'settings';
}

/** The hub a page is listed under inside "More" and "All features". */
export function sectionFor(href: string, label: string) {
  return hubFor(pillarFor(href) ?? 'settings', label);
}

export interface AreaGroup<T> {
  area: AreaDef;
  tabs: T[];
  rest: T[];
  /** Where clicking the area in the sidebar goes. */
  home: string;
}

/** Splits already-permission-filtered items into areas. Every item except Overview appears exactly once. */
export function buildAreas<T extends AreaItem>(items: readonly T[]): AreaGroup<T>[] {
  const seen = new Set<string>();
  const buckets = new Map<AreaId, T[]>(AREAS.map((a) => [a.id, []]));
  for (const item of items) {
    if (item.href === '/dashboard' || seen.has(item.href)) continue;
    seen.add(item.href);
    buckets.get(areaFor(item.href, item.label))!.push(item);
  }
  return AREAS.flatMap((area) => {
    const all = buckets.get(area.id)!;
    if (all.length === 0) return [];
    let tabs = area.tabs.flatMap((href) => all.find((i) => i.href === href) ?? []);
    // Nobody is left with an empty tab row: fall back to the area's first pages.
    if (tabs.length === 0) tabs = all.slice(0, 4);
    const inTabs = new Set(tabs.map((i) => i.href));
    return [{ area, tabs, rest: all.filter((i) => !inTabs.has(i.href)), home: tabs[0].href }];
  });
}

/** The area that owns a URL, including detail pages such as /dashboard/jobs/123. */
export function activeArea<T extends AreaItem>(groups: readonly AreaGroup<T>[], pathname: string) {
  let best: { group: AreaGroup<T>; item: T } | null = null;
  for (const group of groups) {
    for (const item of [...group.tabs, ...group.rest]) {
      const hit = pathname === item.href || pathname.startsWith(`${item.href}/`);
      if (hit && (!best || item.href.length > best.item.href.length)) best = { group, item };
    }
  }
  return best;
}
