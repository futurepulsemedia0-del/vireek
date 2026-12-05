/**
 * Investor update — draft builder (pure, no I/O). Used by /staff/investor-update.
 *
 * Rule (same as scripts/reporting/board-pack.mjs and docs/finance/investor-update-template.md):
 * a figure is COMPUTED from the subscription ledger bridge or shown as "not available" with the reason.
 * Never estimated, interpolated, converted between currencies, or defaulted to 0. Commentary, asks, forecasts,
 * cash, burn, runway and headcount are written by a person; this module only inserts what the person typed.
 */
import {
  bridgeResidualCents,
  grossRevenueRetention,
  logoChurn,
  netRevenueRetention,
  type BridgeRaw,
  type MetricValue,
} from '@/lib/growth/growthMetrics';

export const NOT_AVAILABLE = 'not available';
export const TO_WRITE = '[TO WRITE]';

export interface UpdatePeriod {
  /** 'YYYY-MM' */
  month: string;
  /** inclusive, 'YYYY-MM-DD' (UTC) */
  from: string;
  to: string;
  label: string;
}

/** Text typed by a person. Inserted verbatim, never generated. */
export interface UpdateNarrative {
  headline: string;
  highlights: string;
  lowlights: string;
  asks: string;
  /** Hand-sourced figures (cash, runway, headcount ...) exactly as the founder typed them. */
  manualFigures: string;
}
export const emptyNarrative = (): UpdateNarrative => ({ headline: '', highlights: '', lowlights: '', asks: '', manualFigures: '' });

export interface CurrencyReport {
  currency: string;
  openingMrr: string;
  newMrr: string;
  reactivationMrr: string;
  expansionMrr: string;
  contractionMrr: string;
  churnMrr: string;
  closingMrr: string;
  /** closing MRR x 12, labelled as a run-rate, not revenue. */
  arr: string;
  nrr: string;
  grr: string;
  logoChurn: string;
  openingPayingAccounts: string;
  residualCents: number;
  reconciled: boolean;
}

export interface UpdateDraft {
  markdown: string;
  currencies: CurrencyReport[];
  /** True when any currency bridge failed its identity check. The page blocks copy/download. */
  reconciliationFailed: boolean;
  /** Number of "not available" cells in the figures tables (shown to the person). */
  notAvailableCount: number;
}

const MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;

/** Parses 'YYYY-MM' to a UTC period. Returns null for anything else (no silent coercion). */
export function periodFromMonth(month: string): UpdatePeriod | null {
  const m = MONTH_RE.exec(month);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const first = new Date(Date.UTC(y, mo - 1, 1));
  const last = new Date(Date.UTC(y, mo, 0));
  const label = new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(first);
  return { month, from: first.toISOString().slice(0, 10), to: last.toISOString().slice(0, 10), label };
}

/** A month is reportable only once it has fully ended (UTC). The open month would be a partial period. */
export function isClosedMonth(month: string, now: Date): boolean {
  const p = periodFromMonth(month);
  if (!p) return false;
  const end = Date.parse(`${p.to}T00:00:00Z`) + 24 * 3600 * 1000;
  return now.getTime() >= end;
}

/** Last fully ended UTC month as 'YYYY-MM'. */
export function previousClosedMonth(now: Date): string {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  return d.toISOString().slice(0, 7);
}

function exponent(currency: string): number | null {
  try {
    return new Intl.NumberFormat('en', { style: 'currency', currency: currency.toUpperCase() }).resolvedOptions().maximumFractionDigits ?? null;
  } catch {
    return null;
  }
}

/** Minor units -> "USD 1,234.50". Unknown currency code -> "not available" (never guessed). */
export function formatMinor(cents: number, currency: string): string {
  if (!Number.isFinite(cents)) return NOT_AVAILABLE;
  const exp = exponent(currency);
  if (exp === null) return NOT_AVAILABLE;
  const major = cents / 10 ** exp;
  const n = new Intl.NumberFormat('en', { minimumFractionDigits: exp, maximumFractionDigits: exp }).format(major);
  return `${currency.toUpperCase()} ${n}`;
}

function pct(m: MetricValue): string {
  if (m.value === null || m.status === 'insufficient') return `${NOT_AVAILABLE} (${(m.reason ?? 'insufficient data').replace(/_/g, ' ')})`;
  const base = `${(m.value * 100).toFixed(1)}%`;
  return m.status === 'low_sample' ? `${base} (low sample, n=${m.n})` : base;
}

const mv = (r: BridgeRaw, k: keyof BridgeRaw['movements']): number | null => (r.movements[k] ? r.movements[k]!.cents : null);

export function reportForCurrency(r: BridgeRaw): CurrencyReport {
  const residual = bridgeResidualCents(r);
  const reconciled = residual === 0;
  // A movement with no events in the period is a measured zero only when the ledger answered; the bridge omits keys with
  // no events, so absence means "no events", which is a measured 0 for this ledger.
  const m = (k: keyof BridgeRaw['movements']) => formatMinor(mv(r, k) ?? 0, r.currency);
  return {
    currency: r.currency,
    openingMrr: formatMinor(r.opening_mrr_cents, r.currency),
    newMrr: m('new'),
    reactivationMrr: m('reactivation'),
    expansionMrr: m('expansion'),
    contractionMrr: m('contraction'),
    churnMrr: m('churn'),
    closingMrr: formatMinor(r.closing_mrr_cents, r.currency),
    arr: formatMinor(r.closing_mrr_cents * 12, r.currency),
    nrr: pct(netRevenueRetention(r)),
    grr: pct(grossRevenueRetention(r)),
    logoChurn: pct(logoChurn(r)),
    openingPayingAccounts: String(r.cohort_n),
    residualCents: residual,
    reconciled,
  };
}

const block = (s: string): string => (s.trim() ? s.trim() : TO_WRITE);
/** Strips control characters and caps length so pasted text cannot break the Markdown file structure. */
export function cleanText(s: string, max = 4000): string {
  // eslint-disable-next-line no-control-regex
  return s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').slice(0, max);
}

export function buildDraft(args: { period: UpdatePeriod; bridges: BridgeRaw[]; narrative: UpdateNarrative; generatedAt: Date }): UpdateDraft {
  const { period, bridges, generatedAt } = args;
  const n = {
    headline: cleanText(args.narrative.headline, 200),
    highlights: cleanText(args.narrative.highlights),
    lowlights: cleanText(args.narrative.lowlights),
    asks: cleanText(args.narrative.asks),
    manualFigures: cleanText(args.narrative.manualFigures),
  };
  const currencies = bridges.map(reportForCurrency);
  const failed = currencies.some((c) => !c.reconciled);
  let na = 0;
  const L: string[] = [];
  L.push(`# Vireek — Investor update: ${period.label}`);
  L.push('');
  L.push(`Period: ${period.from} to ${period.to} (UTC). Draft generated ${generatedAt.toISOString()}. DRAFT: not sent, not reviewed.`);
  L.push('');
  if (failed) {
    L.push('> **RECONCILIATION FAILED.** The MRR bridge does not add up for at least one currency. Do not circulate this draft until it is explained.');
    L.push('');
  }
  L.push('> Disclosure and confidentiality wording for anyone outside the company: TODO(counsel).');
  L.push('');
  L.push('## Headline');
  L.push('');
  L.push(n.headline ? n.headline : TO_WRITE);
  L.push('');
  L.push('## Revenue (measured from the subscription ledger)');
  L.push('');
  if (currencies.length === 0) {
    na += 1;
    L.push(`Subscription ledger returned no currencies for this period: ${NOT_AVAILABLE}. This is not the same as zero revenue.`);
    L.push('');
  }
  for (const c of currencies) {
    L.push(`### ${c.currency.toUpperCase()}`);
    L.push('');
    L.push('| Figure | Value |');
    L.push('|---|---|');
    const rows: Array<[string, string]> = [
      ['Opening MRR', c.openingMrr],
      ['+ New', c.newMrr],
      ['+ Reactivation', c.reactivationMrr],
      ['+ Expansion', c.expansionMrr],
      ['− Contraction', c.contractionMrr],
      ['− Churn', c.churnMrr],
      ['Closing MRR', c.closingMrr],
      ['ARR (closing MRR × 12, run-rate)', c.arr],
      ['Net revenue retention (opening cohort, this period, not annualised)', c.nrr],
      ['Gross revenue retention (same basis)', c.grr],
      ['Logo churn (same basis)', c.logoChurn],
      ['Paying accounts at period start', c.openingPayingAccounts],
    ];
    for (const [k, v] of rows) {
      if (v.startsWith(NOT_AVAILABLE)) na += 1;
      L.push(`| ${k} | ${v} |`);
    }
    L.push('');
    L.push(c.reconciled ? 'Bridge check: opening + new + reactivation + expansion − contraction − churn = closing. Holds.' : `Bridge check FAILED: residual ${c.residualCents} minor units.`);
    L.push('');
  }
  L.push('Currencies are never converted or added together. MRR is a run-rate from Stripe subscription events, not recognised revenue. See docs/finance/metrics-definitions.md.');
  L.push('');
  L.push('## Highlights');
  L.push('');
  L.push(block(n.highlights));
  L.push('');
  L.push('## Lowlights and risks');
  L.push('');
  L.push(block(n.lowlights));
  L.push('');
  L.push('## Cash, runway, team (hand-sourced; nothing in the repository computes these)');
  L.push('');
  L.push(block(n.manualFigures));
  L.push('');
  L.push('## Asks');
  L.push('');
  L.push(block(n.asks));
  L.push('');
  return { markdown: L.join('\n'), currencies, reconciliationFailed: failed, notAvailableCount: na };
}

/** Unfilled hand-written sections still in the draft. The page warns when this is above 0. */
export function placeholdersLeft(markdown: string): number {
  return markdown.split(TO_WRITE).length - 1;
}
