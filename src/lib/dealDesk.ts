/** Deal Desk pure logic (pipeline, due diligence, preliminary valuation). No I/O. */
export const STAGES = [0, 1, 2, 3, 4, 5, 6, 7] as const;
export const DD_STAGE = 5;
export const SOURCES = ['broker', 'direct', 'referral', 'supplier', 'other'] as const;
export const CATEGORIES = ['fin', 'cus', 'con', 'ppl', 'eqp', 'cmp', 'tec'] as const;
export type Source = (typeof SOURCES)[number];
export type Category = (typeof CATEGORIES)[number];
export type ItemStatus = 'open' | 'done' | 'missing';

export interface Deal {
  id: string; name: string; source: Source; stage: number; owner_label: string | null;
  ask_cents: number | null; ebitda_cents: number | null; revenue_cents: number | null;
  multiple: number; adjustments_cents: number; competitor_conflict: boolean;
}
export interface DdItem {
  id: string; deal_id: string; category: Category; template_key: string | null; title: string | null;
  status: ItemStatus; red_flag: boolean;
}

export function ddProgress(items: readonly DdItem[]) {
  const done = items.filter((i) => i.status === 'done').length;
  return { done, total: items.length, pct: items.length ? Math.round((100 * done) / items.length) : 0 };
}

/** 0–100. Open work, red flags and categories with missing data raise it. Null when there is nothing to judge. */
export function riskScore(items: readonly DdItem[]): number | null {
  if (!items.length) return null;
  const flags = items.filter((i) => i.red_flag).length;
  const missing = new Set(items.filter((i) => i.status === 'missing').map((i) => i.category)).size;
  return Math.min(100, Math.round((100 - ddProgress(items).pct) * 0.8 + flags * 8 + missing * 4));
}

export function valuation(ebitdaCents: number, multiple: number, adjustmentsCents: number, revenueCents: number | null) {
  const base = ebitdaCents * multiple + adjustmentsCents;
  if (!Number.isFinite(base) || base <= 0) return null;
  return {
    low: Math.round(base * 0.85), base: Math.round(base), high: Math.round(base * 1.15),
    revenueMultiple: revenueCents && revenueCents > 0 ? base / revenueCents : null,
  };
}

/** "1,250.5" or Persian digits → cents. Empty → null, invalid → undefined. */
export function parseMoney(raw: string): number | null | undefined {
  const s = raw
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[,٬\s$]/g, '')
    .replace('٫', '.');
  if (!s) return null;
  if (!/^-?\d+(\.\d{1,2})?$/.test(s)) return undefined;
  const cents = Math.round(Number(s) * 100);
  return Math.abs(cents) <= 100_000_000_000 ? cents : undefined;
}
