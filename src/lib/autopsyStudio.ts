/** Pure maths for /dashboard/autopsy-studio. Reads existing results; stores nothing. */
import type { PatternRow } from '@/lib/revenueAutopsy';
import { ROOT_CAUSE_LABELS, type JobAutopsyCase, type JobAutopsyCategory } from '@/lib/jobAutopsy';

export type CauseStatus = 'probable' | 'related';
export interface Hypothesis {
  category: JobAutopsyCategory; label: string; cases: number; reviewed: number; avgShare: number; status: CauseStatus;
}

/** "Probable" needs 3+ human-reviewed cases and an average share of 40%+. Correlation alone stays "related". */
export function buildHypotheses(cases: JobAutopsyCase[]): Hypothesis[] {
  const map = new Map<JobAutopsyCategory, { cases: number; reviewed: number; share: number }>();
  for (const c of cases) {
    for (const rc of c.report?.root_causes ?? []) {
      const row = map.get(rc.category) ?? { cases: 0, reviewed: 0, share: 0 };
      row.cases += 1;
      row.reviewed += c.report?.reviewed ? 1 : 0;
      row.share += rc.pct;
      map.set(rc.category, row);
    }
  }
  return [...map].map(([category, r]): Hypothesis => {
    const avgShare = Math.round(r.share / r.cases);
    return {
      category, label: ROOT_CAUSE_LABELS[category] ?? category, cases: r.cases, reviewed: r.reviewed, avgShare,
      status: r.reviewed >= 3 && avgShare >= 40 ? 'probable' : 'related',
    };
  }).sort((a, b) => b.cases - a.cases);
}

/** Previous 30 days to last 30 days, one bar per cause. The steps always sum to the change. */
export function buildWaterfall(rows: PatternRow[]) {
  const prev = rows.reduce((a, r) => a + r.prior30Cents, 0);
  const curr = rows.reduce((a, r) => a + r.last30Cents, 0);
  let run = prev;
  const steps = rows
    .map((r) => ({ cause: r.root_cause, delta: r.last30Cents - r.prior30Cents }))
    .filter((s) => s.delta !== 0)
    .map((s) => {
      const from = Math.min(run, run + s.delta);
      run += s.delta;
      return { ...s, from, size: Math.abs(s.delta) };
    });
  const max = Math.max(prev, curr, ...steps.map((s) => s.from + s.size), 1);
  return { prev, curr, steps, max };
}

export function estimateRecoverable(cases: JobAutopsyCase[], effectivenessPct: number): number {
  const total = cases.reduce((a, c) => a + (c.report?.estimated_recoverable_cents ?? 0), 0);
  return Math.round((total * Math.min(100, Math.max(0, effectivenessPct))) / 100);
}
