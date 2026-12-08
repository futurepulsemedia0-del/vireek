// View helpers for /staff/price-book: the current snapshot (built from the real catalog), value formatting for the
// diff table, and the "is the catalog recorded?" status. Pure except for the bundled ledger import.
// Governance + CLI: docs/pricing/price-book.md, scripts/pricing/price-book.mjs.
import history from '../../docs/pricing/price-book-history.json';
import { PURCHASABLE_PLANS } from '../../supabase/functions/_shared/billing/planCatalog';
import {
  buildPriceBookSnapshot, canonicalJson, diffPriceBooks, needsNoticeReview,
  type HistoryEntry, type PriceBookSnapshot, type PriceChange,
} from '../../supabase/functions/_shared/billing/priceBookSnapshot';
import { STRIPE_CHECKOUT_LINKS } from './pricing';

export const PRICE_BOOK_HISTORY = history as unknown as { schema_version: 1; versions: HistoryEntry[] };

export function currentSnapshot(): PriceBookSnapshot {
  return buildPriceBookSnapshot({
    priceEnv: Object.fromEntries(PURCHASABLE_PLANS.map((p) => [p.id, p.priceEnv])),
    paymentLinks: STRIPE_CHECKOUT_LINKS as Record<string, Record<'monthly' | 'annual', string>>,
  });
}

const usd = (cents: number) => `$${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: cents % 100 === 0 ? 0 : 2 })}`;

/** Human text for one side of a change. Money fields show dollars; everything else is shown as stored. */
export function formatChangeValue(path: string, v: PriceChange['before']): string {
  if (v === null) return '—';
  if (typeof v === 'boolean') return v ? 'yes' : 'no';
  if (typeof v === 'number' && /(monthlyCents|annualCents)$/.test(path)) return usd(v);
  if (typeof v === 'number' && /overageCentsPerMin$/.test(path)) return `${v}¢/min`;
  return String(v);
}

export const IMPACT_LABEL: Record<PriceChange['impact'], string> = {
  price_increase: 'Price increase', price_decrease: 'Price decrease', allowance_reduction: 'Allowance reduced', allowance_increase: 'Allowance increased',
  plan_added: 'Plan added', plan_removed: 'Plan removed', stripe: 'Stripe', trial: 'Trial', other: 'Other',
};

export interface RecordStatus { inSync: boolean; latestVersion: number | null; changes: PriceChange[]; noticeReview: boolean }

/** Compares the live catalog with the latest recorded version. `inSync = false` means a change exists with no ledger entry. */
export function recordStatus(entries: readonly HistoryEntry[], current: PriceBookSnapshot): RecordStatus {
  const latest = entries.at(-1) ?? null;
  const same = latest !== null && canonicalJson(latest.snapshot) === canonicalJson(current);
  const changes = same ? [] : diffPriceBooks(latest?.snapshot ?? null, current);
  return { inSync: same, latestVersion: latest?.version ?? null, changes, noticeReview: needsNoticeReview(changes) };
}
