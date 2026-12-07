/**
 * Churn-risk forecast — client-side types and parsing (no I/O).
 * Scores are computed weekly by the churn-risk-weekly edge function (supabase/functions/_shared/churn-risk/scoring.ts)
 * and stored in account_churn_risk. The client only reads and displays them.
 */

/** Shown wherever a score is shown. Change only after a documented back-test against real cancellations. */
export const MODEL_VALIDATION_LABEL = 'Model not validated';
export const MODEL_VALIDATION_NOTE =
  'Rules-based estimate from usage decline, payment failures and support volume. It has not been checked against real cancellations, so treat it as a prompt to look, not a prediction.';

/** A snapshot older than this is flagged as stale (the job runs weekly). */
export const STALE_AFTER_DAYS = 10;

const DAY_MS = 86_400_000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ChurnBand = 'high' | 'medium' | 'low' | 'insufficient_data';
export type ChurnGroup = 'usage' | 'payment' | 'support';

export const BAND_LABELS: Record<ChurnBand, string> = {
  high: 'High risk',
  medium: 'Medium risk',
  low: 'Low risk',
  insufficient_data: 'Not enough history',
};

export interface ChurnReasonView {
  code: string;
  group: ChurnGroup;
  label: string;
  points: number;
}

export interface ChurnRiskRow {
  accountId: string;
  label: string;
  email: string;
  plan: string;
  score: number | null;
  band: ChurnBand;
  reasons: ChurnReasonView[];
  modelVersion: string;
  weekStart: string;
}

export interface ChurnRiskList {
  weekStart: string | null;
  computedAt: string | null;
  rows: ChurnRiskRow[];
}

const BANDS: ChurnBand[] = ['high', 'medium', 'low', 'insufficient_data'];
const GROUPS: ChurnGroup[] = ['usage', 'payment', 'support'];
const text = (v: unknown): string => (typeof v === 'string' ? v : '');

function parseReasons(raw: unknown): ChurnReasonView[] {
  if (!Array.isArray(raw)) return [];
  const out: ChurnReasonView[] = [];
  for (const x of raw) {
    const o = (x ?? {}) as Record<string, unknown>;
    if (typeof o.code !== 'string' || typeof o.label !== 'string' || typeof o.points !== 'number' || !Number.isFinite(o.points)) continue;
    if (!GROUPS.includes(o.group as ChurnGroup)) continue;
    out.push({ code: o.code, group: o.group as ChurnGroup, label: o.label, points: o.points });
  }
  return out;
}

/** Parses the result of staff_list_churn_risk. Rows with a bad id or band are dropped; an inconsistent score/band pair is dropped too. */
export function parseChurnRiskList(raw: unknown): ChurnRiskList {
  const o = (raw ?? {}) as Record<string, unknown>;
  const rowsRaw = Array.isArray(o.rows) ? o.rows : [];
  const rows: ChurnRiskRow[] = [];
  for (const x of rowsRaw) {
    const r = (x ?? {}) as Record<string, unknown>;
    const id = text(r.account_id);
    const band = r.band as ChurnBand;
    if (!UUID_RE.test(id) || !BANDS.includes(band)) continue;
    const score = typeof r.score === 'number' && Number.isFinite(r.score) ? Math.min(100, Math.max(0, Math.round(r.score))) : null;
    if ((band === 'insufficient_data') !== (score === null)) continue;
    rows.push({
      accountId: id,
      label: text(r.company_name) || text(r.email) || 'Account',
      email: text(r.email),
      plan: text(r.plan),
      score,
      band,
      reasons: parseReasons(r.reasons),
      modelVersion: text(r.model_version),
      weekStart: text(r.week_start),
    });
  }
  return { weekStart: text(o.week_start) || null, computedAt: text(o.computed_at) || null, rows };
}

/** Highest score first; accounts without a score last; ties by label. Does not mutate the input. */
export function sortChurnRows(rows: ChurnRiskRow[]): ChurnRiskRow[] {
  return [...rows].sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || a.label.localeCompare(b.label));
}

export function isStale(computedAt: string | null, now: Date = new Date()): boolean {
  if (!computedAt) return false;
  const t = Date.parse(computedAt);
  return Number.isFinite(t) && now.getTime() - t > STALE_AFTER_DAYS * DAY_MS;
}

export function countByBand(rows: ChurnRiskRow[]): Record<ChurnBand, number> {
  const out: Record<ChurnBand, number> = { high: 0, medium: 0, low: 0, insufficient_data: 0 };
  for (const r of rows) out[r.band] += 1;
  return out;
}
