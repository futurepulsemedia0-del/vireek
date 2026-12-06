/**
 * Staff "expansion candidates": pure types and parsing for the RPC `staff_expansion_candidates`
 * (supabase/migrations/20290315000000_staff_expansion_candidates.sql). No network access here.
 * Parsing is defensive: a drifting payload degrades to "no candidates" instead of NaN. Company name and counts only; no PII.
 */
export const EXPANSION_DIMENSIONS = ['minutes', 'seats', 'locations', 'phoneNumbers'] as const;
export type ExpansionDimensionKey = (typeof EXPANSION_DIMENSIONS)[number];

/** Same default as the owner usage alert (`minutes_80` in docs/USAGE_ALERTS.md). The RPC accepts 50..200. */
export const EXPANSION_DEFAULT_THRESHOLD_PCT = 80;
export const EXPANSION_THRESHOLD_MIN = 50;
export const EXPANSION_THRESHOLD_MAX = 200;

export const EXPANSION_DIMENSION_LABELS: Record<ExpansionDimensionKey, string> = {
  minutes: 'Call minutes (this month)',
  seats: 'Seats',
  locations: 'Locations',
  phoneNumbers: 'Phone numbers',
};

export interface ExpansionDimension { key: ExpansionDimensionKey; used: number; limit: number; pct: number }

export interface ExpansionCandidate {
  accountId: string;
  companyName: string | null;
  tier: string;
  signupAt: string | null;
  topPct: number;
  calls30d: number;
  dimensions: ExpansionDimension[];
}

export interface ExpansionOverview {
  generatedAt: string | null;
  thresholdPct: number;
  /** Paying, healthy-billing owner accounts that were examined. */
  scanned: number;
  /** Accounts at or over the threshold (can exceed candidates.length when the row cap applies). */
  matched: number;
  candidates: ExpansionCandidate[];
}

type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Rec) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const num = (v: unknown, d = 0): number => {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) ? n : d;
};
const str = (v: unknown, d = ''): string => (typeof v === 'string' ? v : d);
const strOrNull = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);
const isDimension = (v: unknown): v is ExpansionDimensionKey => typeof v === 'string' && (EXPANSION_DIMENSIONS as readonly string[]).includes(v);

/** Whole percent in 50..200, or null when the input is empty, fractional or out of range. */
export function parseThresholdPct(raw: string): number | null {
  const s = (raw ?? '').trim();
  if (!/^\d{1,3}$/.test(s)) return null;
  const n = Number(s);
  return n >= EXPANSION_THRESHOLD_MIN && n <= EXPANSION_THRESHOLD_MAX ? n : null;
}

/** Parses the jsonb returned by the RPC. Never throws; rows without an id and unknown dimensions are dropped. */
export function parseExpansionOverview(raw: unknown): ExpansionOverview {
  const d = rec(raw);
  const candidates = arr(d.candidates).flatMap((x): ExpansionCandidate[] => {
    const r = rec(x);
    const accountId = str(r.account_id);
    if (!accountId) return [];
    const dimensions = arr(r.dimensions).flatMap((y): ExpansionDimension[] => {
      const q = rec(y);
      if (!isDimension(q.key)) return [];
      return [{ key: q.key, used: num(q.used), limit: num(q.limit), pct: num(q.pct) }];
    });
    return [{
      accountId,
      companyName: strOrNull(r.company_name),
      tier: str(r.tier),
      signupAt: strOrNull(r.signup_at),
      topPct: num(r.top_pct),
      calls30d: num(r.calls_30d),
      dimensions,
    }];
  });
  return {
    generatedAt: strOrNull(d.generated_at),
    thresholdPct: num(d.threshold_pct, EXPANSION_DEFAULT_THRESHOLD_PCT),
    scanned: num(d.scanned),
    matched: num(d.matched, candidates.length),
    candidates,
  };
}
