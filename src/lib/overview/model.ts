/**
 * Pure model for the Overview page (/dashboard).
 * Everything the page shows derives from rows already loaded by `useOverviewData`; no I/O, no React.
 * "Day index" 59 = today, 0 = 59 days ago, in the browser's local time zone.
 */
import type { Call, Job, Lead } from '@/lib/supabase';

export const OUTCOMES = ['booked', 'quote', 'message', 'info', 'transferred', 'emergency', 'missed', 'spam'] as const;
export type Outcome = (typeof OUTCOMES)[number];

/** Chart tokens per outcome (colour is never the only cue: each also has a fill pattern, see `.ov-pat-N`). */
export const OUT_COLOR: Record<Outcome, string> = {
  booked: 'viz-2', quote: 'viz-3', message: 'viz-5', info: 'viz-4', transferred: 'viz-6', emergency: 'viz-1', missed: 'viz-7', spam: 'viz-8',
};
export const OUT_PAT: Record<Outcome, number> = { booked: 1, quote: 2, message: 3, info: 4, transferred: 5, emergency: 6, missed: 7, spam: 1 };

/** Outcomes that need a human follow-up until someone marks the call reviewed. */
export const FOLLOW: ReadonlySet<Outcome> = new Set<Outcome>(['quote', 'message', 'transferred', 'emergency', 'missed']);

export const DAYS = 60;
export const TODAY = DAYS - 1;
export const YEST = DAYS - 2;
export const REVIEWED_TAG = 'reviewed';
const DAY_MS = 86_400_000;

/* ------------------------------------------------------------------ business hours */

export type BusinessHoursLike = Record<string, { open?: unknown; close?: unknown } | null | undefined> | null | undefined;
const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;

const toMinutes = (v: unknown): number | null => {
  if (typeof v !== 'string') return null;
  const m = /^(\d{1,2}):(\d{2})/.exec(v.trim());
  if (!m) return null;
  const h = Number(m[1]), mi = Number(m[2]);
  return h > 24 || mi > 59 ? null : h * 60 + mi;
};

/** True when `d` falls inside business hours. Unconfigured hours fall back to Mon–Fri 08–17, Sat 08–12. */
export function isOpenAt(d: Date, hours: BusinessHoursLike): boolean {
  const day = d.getDay(), mins = d.getHours() * 60 + d.getMinutes();
  if (hours && Object.keys(hours).length > 0) {
    const e = hours[DAY_KEYS[day]];
    const o = toMinutes(e?.open), c = toMinutes(e?.close);
    if (o === null || c === null) return false; // day missing or malformed = closed
    return mins >= o && mins < c;
  }
  return (day >= 1 && day <= 5 && mins >= 480 && mins < 1020) || (day === 6 && mins >= 480 && mins < 720);
}

export const hasBusinessHours = (h: BusinessHoursLike): boolean => !!h && Object.keys(h).length > 0;

/* ------------------------------------------------------------------ outcome + rows */

const INFO_INTENT = /info|question|hours|faq|general|price check|availability|warranty|area/i;

export function callOutcome(c: Pick<Call, 'status' | 'is_emergency' | 'booking_outcome' | 'escalated_at' | 'escalated_to' | 'is_voicemail' | 'intent'>): Outcome {
  if (c.is_emergency) return 'emergency';
  if (c.status === 'spam') return 'spam';
  if (c.status === 'booked' || c.booking_outcome === 'booked') return 'booked';
  if (c.escalated_at || c.escalated_to) return 'transferred';
  if (c.status === 'missed' && !c.is_voicemail) return 'missed';
  if (c.status === 'callback_requested' || c.is_voicemail) return 'message';
  return c.intent && INFO_INTENT.test(c.intent) ? 'info' : 'quote';
}

export interface CallRow {
  id: string;
  at: Date;
  day: number; // day index
  name: string | null;
  phone: string | null;
  outcome: Outcome;
  durSec: number;
  value: number; // real linked job / quote amount, 0 when unknown
  topic: string;
  after: boolean; // outside business hours
  reviewed: boolean;
  status: Call['status'];
  tags: string[];
  transcript: string | null;
  summary: string | null;
  recordingUrl: string | null;
}

export const startOfDay = (d: Date): Date => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export const dayIndex = (d: Date, now: Date): number => TODAY - Math.round((startOfDay(now).getTime() - startOfDay(d).getTime()) / DAY_MS);
export const dayDate = (i: number, now: Date): Date => {
  const s = startOfDay(now);
  return new Date(s.getFullYear(), s.getMonth(), s.getDate() - (TODAY - i), 12);
};

const firstSentence = (s: string | null | undefined, max = 90): string => {
  const t = (s ?? '').replace(/\s+/g, ' ').trim();
  if (!t) return '';
  const m = /^(.+?[.!?])(\s|$)/.exec(t);
  const one = m ? m[1] : t;
  return one.length > max ? one.slice(0, max - 1).trimEnd() + '…' : one;
};

type JobLite = Pick<Job, 'call_id' | 'invoice_amount' | 'service_type'>;
type LeadLite = Pick<Lead, 'call_id' | 'quote_amount' | 'service_interested'>;

export function buildRows(calls: readonly Call[], jobs: readonly JobLite[], leads: readonly LeadLite[], hours: BusinessHoursLike, now: Date): CallRow[] {
  const val = new Map<string, number>(), svc = new Map<string, string>();
  for (const j of jobs) {
    if (!j.call_id) continue;
    val.set(j.call_id, Math.max(val.get(j.call_id) ?? 0, Number(j.invoice_amount) || 0));
    if (j.service_type && !svc.has(j.call_id)) svc.set(j.call_id, j.service_type);
  }
  for (const l of leads) {
    if (!l.call_id) continue;
    val.set(l.call_id, Math.max(val.get(l.call_id) ?? 0, Number(l.quote_amount) || 0));
    if (l.service_interested && !svc.has(l.call_id)) svc.set(l.call_id, l.service_interested);
  }
  const rows: CallRow[] = [];
  for (const c of calls) {
    const at = new Date(c.call_datetime);
    if (Number.isNaN(at.getTime())) continue;
    const day = dayIndex(at, now);
    if (day < 0 || day > TODAY) continue;
    const tags = Array.isArray(c.tags) ? c.tags : [];
    rows.push({
      id: c.id, at, day, name: c.caller_name?.trim() || null, phone: c.caller_phone, outcome: callOutcome(c),
      durSec: Math.max(0, Math.round(c.duration_seconds ?? 0)), value: val.get(c.id) ?? 0,
      topic: svc.get(c.id) || firstSentence(c.summary) || (c.intent ?? ''), after: !isOpenAt(at, hours), reviewed: tags.includes(REVIEWED_TAG),
      status: c.status, tags, transcript: c.transcript, summary: c.summary, recordingUrl: c.recording_url,
    });
  }
  return rows;
}

export const answered = (r: CallRow): boolean => r.outcome !== 'missed';
export const needsFollow = (r: CallRow, spam: ReadonlySet<string> = new Set()): boolean =>
  FOLLOW.has(r.outcome) && !r.reviewed && !spam.has(r.id) && !(r.outcome === 'emergency' && r.status === 'booked');

/* ------------------------------------------------------------------ per-day stats */

export interface DayStat { i: number; total: number; answered: number; hours: number[]; out: Record<Outcome, number>; recovered: number }

const zeroOut = (): Record<Outcome, number> => Object.fromEntries(OUTCOMES.map((o) => [o, 0])) as Record<Outcome, number>;

export function buildDays(rows: readonly CallRow[], avgJob: number): DayStat[] {
  const days: DayStat[] = Array.from({ length: DAYS }, (_, i) => ({ i, total: 0, answered: 0, hours: new Array<number>(24).fill(0), out: zeroOut(), recovered: 0 }));
  for (const r of rows) {
    const d = days[r.day];
    d.total++; d.hours[r.at.getHours()]++; d.out[r.outcome]++;
    if (answered(r)) d.answered++;
    if (r.after && r.outcome === 'booked') d.recovered += r.value > 0 ? r.value : avgJob;
  }
  return days;
}

/* ------------------------------------------------------------------ range model */

export type RangeKind = 'today' | '7d' | '30d' | 'custom';
export interface RangeSel { kind: RangeKind; a?: number; b?: number }

const sum = (a: readonly number[]): number => a.reduce((x, y) => x + (y || 0), 0);

export interface OverviewModel {
  range: { a: number; b: number; len: number; today: boolean };
  total: number; prevTotal: number;
  o: Record<Outcome, number>;
  hours: { open: number; after: number }[];
  grid: number[][]; heatFrom: number;
  cur: (number | null)[]; prev: (number | null)[]; idx: number[];
  openTotal: number; afterTotal: number;
  kpi: Record<'answered' | 'booked' | 'emergencies' | 'recovered', { v: number; d: number; spark: number[] }>;
  leak: { nowMissed: number; nowRisk: number; nowRate: number | null; total30: number };
}

export function rangeBounds(r: RangeSel): { a: number; b: number } {
  if (r.kind === 'today') return { a: TODAY, b: TODAY };
  if (r.kind === '7d') return { a: TODAY - 6, b: TODAY };
  if (r.kind === 'custom') {
    const a = Math.max(0, Math.min(r.a ?? TODAY - 29, TODAY)), b = Math.max(a, Math.min(r.b ?? TODAY, TODAY));
    return { a, b };
  }
  return { a: TODAY - 29, b: TODAY };
}

export function buildModel(range: RangeSel, rows: readonly CallRow[], days: readonly DayStat[], now: Date, avgJob: number): OverviewModel {
  const { a, b } = rangeBounds(range);
  const today = range.kind === 'today', len = b - a + 1;
  const inRange = days.slice(a, b + 1);
  const prevDays = today ? [] : days.slice(Math.max(0, a - len), a);
  const o = zeroOut();
  for (const d of inRange) for (const k of OUTCOMES) o[k] += d.out[k];
  const total = sum(inRange.map((d) => d.total));
  const prevTotal = today ? days[YEST].total : sum(prevDays.map((d) => d.total));

  const hours = Array.from({ length: 24 }, () => ({ open: 0, after: 0 }));
  const hx0 = Math.min(a, TODAY - 6);
  const grid = Array.from({ length: 7 }, () => new Array<number>(24).fill(0));
  for (const r of rows) {
    if (r.day >= a && r.day <= b) hours[r.at.getHours()][r.after ? 'after' : 'open']++;
    if (r.day >= hx0 && r.day <= b) grid[(r.at.getDay() + 6) % 7][r.at.getHours()]++;
  }

  let cur: (number | null)[], prev: (number | null)[], idx: number[];
  if (today) {
    const nowH = now.getHours();
    cur = days[TODAY].hours.map((n, h) => (h <= nowH ? n : null));
    prev = days[YEST].hours.slice();
    idx = cur.map((_, h) => h);
  } else {
    cur = inRange.map((d) => d.total); prev = prevDays.map((d) => d.total); idx = inRange.map((d) => d.i);
  }

  const T = days[TODAY], Y = days[YEST];
  const last7 = days.slice(TODAY - 6), prev7 = days.slice(TODAY - 13, TODAY - 6);
  const rec = sum(last7.map((d) => d.recovered));
  const spark = (f: (d: DayStat) => number) => days.slice(TODAY - 13).map(f);
  const last30 = days.slice(TODAY - 29);
  const total30 = sum(last30.map((d) => d.total)), ans30 = sum(last30.map((d) => d.answered));
  const missedAfter = rows.filter((r) => r.day >= TODAY - 29 && r.outcome === 'missed' && r.after).length;

  return {
    range: { a, b, len, today }, total, prevTotal, o, hours, grid, heatFrom: hx0, cur, prev, idx,
    openTotal: sum(hours.map((h) => h.open)), afterTotal: sum(hours.map((h) => h.after)),
    kpi: {
      answered: { v: T.answered, d: T.answered - Y.answered, spark: spark((d) => d.answered) },
      booked: { v: T.out.booked, d: T.out.booked - Y.out.booked, spark: spark((d) => d.out.booked) },
      emergencies: { v: T.out.emergency, d: T.out.emergency - Y.out.emergency, spark: spark((d) => d.out.emergency) },
      recovered: { v: rec, d: rec - sum(prev7.map((d) => d.recovered)), spark: last7.map((d) => d.recovered) },
    },
    leak: { nowMissed: missedAfter, nowRisk: missedAfter * avgJob, nowRate: total30 ? Math.round((ans30 / total30) * 1000) / 10 : null, total30 },
  };
}

/* ------------------------------------------------------------------ attention queue + briefing */

export interface QueueItem { id: string; row: CallRow; kind: 'emergency' | 'followup' }

/** Open follow-ups from the last 7 days, emergencies first, then newest. */
export function buildQueue(rows: readonly CallRow[], spam: ReadonlySet<string>): QueueItem[] {
  return rows
    .filter((r) => r.day >= TODAY - 6 && needsFollow(r, spam))
    .sort((x, y) => Number(y.outcome === 'emergency') - Number(x.outcome === 'emergency') || y.at.getTime() - x.at.getTime())
    .map((r) => ({ id: r.id, row: r, kind: r.outcome === 'emergency' ? 'emergency' : 'followup' }));
}

export type Severity = 'attention' | 'look' | 'clear';
export const severityOf = (q: readonly QueueItem[]): Severity => (q.some((x) => x.kind === 'emergency') ? 'attention' : q.length ? 'look' : 'clear');

export interface BriefFacts { answered: number; booked: number; emergencies: number; followups: number; afterToday: number; afterMissed: number }
export function briefFacts(rows: readonly CallRow[], queue: readonly QueueItem[]): BriefFacts {
  const t = rows.filter((r) => r.day === TODAY);
  return {
    answered: t.filter(answered).length, booked: t.filter((r) => r.outcome === 'booked').length,
    emergencies: queue.filter((q) => q.kind === 'emergency').length, followups: queue.filter((q) => q.kind === 'followup').length,
    afterToday: t.filter((r) => r.after).length, afterMissed: t.filter((r) => r.after && r.outcome === 'missed').length,
  };
}

/* ------------------------------------------------------------------ table: filters + sorting */

export type SortKey = 'time' | 'caller' | 'outcome' | 'dur' | 'value';
export interface SortSpec { k: SortKey; dir: 'asc' | 'desc' }
export const QUICK_FILTERS = ['f:follow', 'o:booked', 'o:emergency', 'f:after'] as const;
export const EXTRA_OUTCOMES: readonly Outcome[] = ['quote', 'message', 'info', 'transferred', 'missed', 'spam'];

export function filterAndSort(
  rows: readonly CallRow[], filters: ReadonlySet<string>, sorts: readonly SortSpec[], opts: { spam: ReadonlySet<string>; name: (r: CallRow) => string; outcomeLabel: (o: Outcome) => string; locale: string },
): CallRow[] {
  const outs = [...filters].filter((f) => f.startsWith('o:')).map((f) => f.slice(2));
  const eo = (r: CallRow): Outcome => (opts.spam.has(r.id) ? 'spam' : r.outcome);
  const list = rows.filter((r) => (!outs.length || outs.includes(eo(r))) && (!filters.has('f:follow') || needsFollow(r, opts.spam)) && (!filters.has('f:after') || r.after));
  const cmp: Record<SortKey, (x: CallRow, y: CallRow) => number> = {
    time: (x, y) => x.at.getTime() - y.at.getTime(),
    caller: (x, y) => opts.name(x).localeCompare(opts.name(y), opts.locale),
    outcome: (x, y) => opts.outcomeLabel(eo(x)).localeCompare(opts.outcomeLabel(eo(y)), opts.locale),
    dur: (x, y) => x.durSec - y.durSec,
    value: (x, y) => x.value - y.value,
  };
  return list.sort((x, y) => {
    for (const s of sorts) { const r = cmp[s.k](x, y); if (r) return s.dir === 'asc' ? r : -r; }
    return y.at.getTime() - x.at.getTime();
  });
}

/** Next sort state for a header click (plain click replaces, shift-click adds a secondary key). */
export function nextSorts(cur: readonly SortSpec[], k: SortKey, shift: boolean): SortSpec[] {
  const i = cur.findIndex((s) => s.k === k), at = cur[i];
  const next = !at ? 'desc' : at.dir === 'desc' ? 'asc' : null;
  const first: 'asc' | 'desc' = k === 'caller' || k === 'outcome' ? 'asc' : 'desc';
  let out: SortSpec[];
  if (shift) {
    out = cur.map((s) => ({ ...s }));
    if (!at) out.push({ k, dir: first });
    else if (next) out[i].dir = next;
    else out.splice(i, 1);
  } else out = at ? (next ? [{ k, dir: next }] : []) : [{ k, dir: first }];
  return out.length ? out : [{ k: 'time', dir: 'desc' }];
}

/* ------------------------------------------------------------------ chart helpers */

export function niceMax(v: number): { step: number; max: number } {
  const top = Math.max(v, 1), raw = top / 4, mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = Math.max(1, [1, 2, 2.5, 5, 10].map((m) => m * mag).find((x) => x >= raw) ?? mag * 10);
  return { step, max: Math.ceil(top / step) * step };
}
