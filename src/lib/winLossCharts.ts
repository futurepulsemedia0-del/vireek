/**
 * Win/loss reason-code and stage charts — pure data shaping (no I/O, no React).
 * Input: rows of the win_loss_summary view (dimension 'reason' or 'stage'). Output: bars whose three segments
 * (won / lost / no decision) are scaled against the busiest bucket, so bars are comparable with each other.
 */
import { STAGES, type SummaryRow } from './winLoss';

export interface Bar {
  bucket: string;
  label: string;
  wins: number;
  losses: number;
  noDecisions: number;
  total: number;
  /** Segment widths in percent of the busiest bucket (0-100). The three always add up to this bar's own width. */
  widthPct: { wins: number; losses: number; noDecisions: number };
  /** True when fewer than `minDecided` decided deals back this bucket (it is anecdote, not signal). */
  lowSample: boolean;
}

export const isKnownStage = (v: string): v is (typeof STAGES)[number] => (STAGES as readonly string[]).includes(v);

const stageOrder = (bucket: string): number => {
  const i = (STAGES as readonly string[]).indexOf(bucket);
  return i === -1 ? STAGES.length : i; // custom keys after the known ones; '(none)' handled by the caller order
};

/**
 * Busiest first for reasons; pipeline order for stages. Buckets with no deals are dropped.
 * `limit` keeps the chart readable (the table below always shows every bucket).
 */
export function buildBars(
  rows: readonly SummaryRow[],
  label: (bucket: string) => string,
  opts: { order?: 'volume' | 'pipeline'; limit?: number; minDecided?: number } = {},
): Bar[] {
  const { order = 'volume', limit = 12, minDecided = 5 } = opts;
  const live = rows.filter((r) => r.wins + r.losses + r.no_decisions > 0);
  const total = (r: SummaryRow) => r.wins + r.losses + r.no_decisions;
  const sorted = [...live].sort((a, b) => {
    if (order === 'pipeline') {
      const ua = a.bucket === '(none)' ? 1 : 0;
      const ub = b.bucket === '(none)' ? 1 : 0;
      return ua - ub || stageOrder(a.bucket) - stageOrder(b.bucket) || a.bucket.localeCompare(b.bucket);
    }
    return total(b) - total(a) || a.bucket.localeCompare(b.bucket);
  });
  const shown = sorted.slice(0, Math.max(1, limit));
  const max = Math.max(1, ...shown.map(total));
  const pct = (n: number) => Math.round((n / max) * 1000) / 10;
  return shown.map((r) => ({
    bucket: r.bucket,
    label: label(r.bucket),
    wins: r.wins,
    losses: r.losses,
    noDecisions: r.no_decisions,
    total: total(r),
    widthPct: { wins: pct(r.wins), losses: pct(r.losses), noDecisions: pct(r.no_decisions) },
    lowSample: r.decided < minDecided,
  }));
}

/** One sentence per bar for screen readers, e.g. "Price: 3 won, 5 lost, 1 no decision". Counts only; no colour words. */
export function barSentence(b: Bar, words: { won: string; lost: string; noDecision: string }): string {
  return `${b.label}: ${b.wins} ${words.won}, ${b.losses} ${words.lost}, ${b.noDecisions} ${words.noDecision}`;
}
