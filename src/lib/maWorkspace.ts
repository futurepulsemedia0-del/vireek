/** Pure logic for /dashboard/ma-workspace. Schema: supabase/migrations/20290420000000_ma_workspace.sql */
export const STAGES = ['identify', 'contact', 'nda', 'data', 'offer', 'diligence', 'agreement', 'closed'] as const;
export const DILIGENCE_STAGE = 5;
export const AGREEMENT_STAGE = 6;
export const CLOSED_STAGE = 7;
export const SOURCES = ['broker', 'direct', 'referral', 'supplier'] as const;
export const DD_TEMPLATE = { fin: 9, cus: 8, con: 6, ppl: 6, eqp: 5, cmp: 5, tec: 4 } as const;
export const DD_CATEGORIES = Object.keys(DD_TEMPLATE) as (keyof typeof DD_TEMPLATE)[];

export type Source = (typeof SOURCES)[number];
export type DdCategory = keyof typeof DD_TEMPLATE;
export type DdStatus = 'open' | 'done' | 'missing';

export interface Target {
  id: string; name: string; stage: number; source: Source; ownerLabel: string | null;
  askCents: number | null; revenueCents: number | null; ebitdaCents: number | null;
  multiple: number; adjustmentsCents: number; competitorOverlap: boolean; acquisitionId: string | null;
}
export interface DdItem { category: DdCategory; itemNo: number; status: DdStatus }
export interface RedFlag { id: string; body: string; resolved: boolean }

export function ddSummary(items: DdItem[]) {
  const done = items.filter((i) => i.status === 'done').length;
  const missing = DD_CATEGORIES.filter((c) => items.some((i) => i.category === c && i.status === 'missing'));
  return { done, total: items.length, pct: items.length ? Math.round((100 * done) / items.length) : 0, missing };
}

/** Open work adds up to 80 points, each open red flag 8, each category with missing data 4. Capped at 100. */
export function riskScore(items: DdItem[], flags: RedFlag[]): number {
  const s = ddSummary(items);
  const open = flags.filter((f) => !f.resolved).length;
  return Math.min(100, Math.round((100 - s.pct) * 0.8 + open * 8 + s.missing.length * 4));
}

export function valuation(ebitdaCents: number, multiple: number, adjustmentsCents: number, revenueCents: number | null) {
  const base = ebitdaCents * multiple + adjustmentsCents;
  return {
    low: Math.round(base * 0.85), base: Math.round(base), high: Math.round(base * 1.15),
    revenueMultiple: revenueCents ? Math.round((base / revenueCents) * 100) / 100 : null,
  };
}

/** Dollars as typed → cents. Empty → null; anything that is not a number → undefined. */
export function toCents(input: string): number | null | undefined {
  const s = input.replace(/[,$\s]/g, '');
  if (s === '') return null;
  if (!/^-?\d{1,12}(\.\d{1,2})?$/.test(s)) return undefined;
  return Math.round(Number(s) * 100);
}
export const fromCents = (c: number | null): string => (c === null ? '' : String(c / 100));
