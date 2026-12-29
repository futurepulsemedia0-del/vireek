/** Pure logic for the Customer Experience centre. No I/O; see customerExperience.test.ts. */
import type { RecoveryCase, SurveyInvitation, SurveyType } from '@/lib/surveys';
import type { CallbackCase, RootCauseCategory } from '@/lib/callbackRootCause';

export const CAUSES = ['wait', 'price', 'part', 'comms', 'install', 'diagnosis'] as const;
export type Cause = (typeof CAUSES)[number];

export interface CxCase extends RecoveryCase {
  assigned_to: string | null;
  cause: Cause | null;
  review_threat: boolean;
  remedy_cents: number | null;
  remedy_requested_cents: number | null;
}

export const SLA_MINUTES = 240;
export const REMEDY_CAP_CENTS = 15_000;
export const REMEDY_OPTIONS_CENTS = [0, 5_000, 10_000, 15_000, 25_000];
export const MIN_SAMPLE = 20;

export const isActive = (c: Pick<CxCase, 'status'>) => c.status === 'open' || c.status === 'contacted';

/** Minutes left to make the first contact; null once the customer was contacted. */
export function minutesLeft(c: Pick<CxCase, 'status' | 'created_at'>, now: number): number | null {
  if (c.status !== 'open') return null;
  return Math.floor((Date.parse(c.created_at) + SLA_MINUTES * 60_000 - now) / 60_000);
}

export type CaseFilter = 'all' | 'overdue' | 'threat' | 'critical' | 'price';
export type CaseSort = 'sla' | 'score';

export function matchesFilter(c: CxCase, f: CaseFilter, now: number): boolean {
  if (f === 'overdue') return (minutesLeft(c, now) ?? 0) < 0;
  if (f === 'threat') return c.review_threat;
  if (f === 'critical') return c.severity === 'critical';
  if (f === 'price') return c.cause === 'price';
  return true;
}

/** 0..1 so NPS (0-10) and CSAT (1-5) scores sort together. */
export const scoreRatio = (type: SurveyType, score: number) => (type === 'nps' ? score / 10 : (score - 1) / 4);

export function deskRows(cases: CxCase[], f: CaseFilter, query: string, sort: CaseSort, now: number): CxCase[] {
  const q = query.trim().toLowerCase();
  const left = (c: CxCase) => minutesLeft(c, now) ?? Number.MAX_SAFE_INTEGER;
  return cases
    .filter((c) => isActive(c) && matchesFilter(c, f, now) && (!q || `${c.customer_name} ${c.id}`.toLowerCase().includes(q)))
    .sort((a, b) =>
      sort === 'score'
        ? scoreRatio(a.survey_type, a.score) - scoreRatio(b.survey_type, b.score) || left(a) - left(b)
        : left(a) - left(b) || Date.parse(a.created_at) - Date.parse(b.created_at),
    );
}

const answered = (rows: SurveyInvitation[], type: SurveyType) =>
  rows.filter((r) => r.survey_type === type && r.status === 'responded' && r.score !== null && r.responded_at);

const mean = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null);

export interface MonthPoint { key: string; date: Date; n: number; mean: number | null; topCause: Cause | null; causeCount: number }

export function monthlyPulse(rows: SurveyInvitation[], cases: CxCase[], type: SurveyType, now: Date, months = 6): MonthPoint[] {
  const causeByInvitation = new Map(cases.map((c) => [c.invitation_id, c.cause]));
  return Array.from({ length: months }, (_, i) => {
    const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (months - 1 - i), 1));
    const key = date.toISOString().slice(0, 7);
    const inMonth = answered(rows, type).filter((r) => r.responded_at!.slice(0, 7) === key);
    const counts = new Map<Cause, number>();
    for (const r of inMonth) {
      const cause = causeByInvitation.get(r.id);
      if (cause) counts.set(cause, (counts.get(cause) ?? 0) + 1);
    }
    const top = [...counts].sort((a, b) => b[1] - a[1])[0];
    return { key, date, n: inMonth.length, mean: mean(inMonth.map((r) => r.score!)), topCause: top?.[0] ?? null, causeCount: top?.[1] ?? 0 };
  });
}

export interface TechStat { id: string; n: number; mean: number; ci: number | null }

/** Mean score per technician with a 95% interval; no rating under MIN_SAMPLE answers. */
export function techStats(rows: SurveyInvitation[], type: SurveyType): TechStat[] {
  const groups = new Map<string, number[]>();
  for (const r of answered(rows, type)) {
    if (!r.technician_id) continue;
    groups.set(r.technician_id, [...(groups.get(r.technician_id) ?? []), r.score!]);
  }
  return [...groups]
    .map(([id, v]) => {
      const m = mean(v)!;
      // Sample standard deviation (n - 1).
      const sd = v.length > 1 ? Math.sqrt(v.reduce((a, x) => a + (x - m) ** 2, 0) / (v.length - 1)) : 0;
      return { id, n: v.length, mean: m, ci: v.length >= MIN_SAMPLE ? (1.96 * sd) / Math.sqrt(v.length) : null };
    })
    .sort((a, b) => b.n - a.n);
}

/** Causes that are not the technician's doing are left out of the technician matrix. */
const NOT_TECH: RootCauseCategory[] = ['customer_misuse', 'pre_existing_unrelated'];

export function heatmap(cases: CallbackCase[]) {
  const analysed = cases.filter((c) => c.analysis);
  const own = analysed.filter((c) => !NOT_TECH.includes(c.analysis!.root_cause_category) && c.technician_id);
  const categories = [...new Set(own.map((c) => c.analysis!.root_cause_category))].sort();
  const techs = [...new Map(own.map((c) => [c.technician_id!, c.technician_name ?? c.technician_id!]))];
  const at = (tech: string, cat: RootCauseCategory) =>
    own.filter((c) => c.technician_id === tech && c.analysis!.root_cause_category === cat);
  const max = Math.max(1, ...techs.flatMap(([id]) => categories.map((c) => at(id, c).length)));
  const units = new Map<string, number>();
  for (const c of analysed) if (c.analysis!.equipment_id) units.set(c.analysis!.equipment_id, (units.get(c.analysis!.equipment_id) ?? 0) + 1);
  return {
    categories, techs, at, max,
    excluded: analysed.length - analysed.filter((c) => !NOT_TECH.includes(c.analysis!.root_cause_category)).length,
    unanalysed: cases.length - analysed.length,
    repeatUnits: [...units].filter(([, n]) => n >= 3),
  };
}

/** Visible window of a fixed-row-height list. */
export function visibleRange(top: number, height: number, row: number, total: number, over = 4): [number, number] {
  return [Math.max(0, Math.floor(top / row) - over), Math.min(total, Math.ceil((top + height) / row) + over)];
}
