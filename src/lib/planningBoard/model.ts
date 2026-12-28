// Pure planning-board maths (no React, no network). Unit: jobs.
// Total demand comes from the Staffing Forecast run; this file only splits it by service type.

import type { StaffingReport } from '../../../supabase/functions/_shared/staffing-forecast/engine';

export interface PlanningData {
  today: string;
  recent: { service: string; jobs: number }[];
  booked: { service: string; d: string; jobs: number }[];
  techs: { id: string; skills: string[] | null; max_per_day: number; territory_id: string | null }[];
  time_off: { tech: string; start: string; end: string }[];
  catalog: { name: string; skills: string[] }[];
  avg_invoice: number | null;
  territories: { id: string; name: string; lat: number; lon: number; radius_miles: number }[];
  job_points: { lat: number; lon: number; recent: number; older: number }[];
}

export interface Scenario {
  mkt: number;
  price: number;
  add: number;
  skill: string;
  /** The account's own assumptions. null = not provided, so that slider has no effect. */
  mktEffect: number | null;
  elasticity: number | null;
}

export const NO_SCENARIO: Scenario = { mkt: 0, price: 0, add: 0, skill: '', mktEffect: null, elasticity: null };
/** Keys for the two synthetic rows; the UI translates them. */
export const OTHER = '__other__';
export const UNSPECIFIED = '__unspecified__';
const MAX_ROWS = 6;

export type Severity = 'bad' | 'wn' | 'ok';
export interface SkillCell { service: string; demand: number; capacity: number; gap: number; pct: number | null; severity: Severity }
export interface BoardWeek { start: string; low: number; mid: number; high: number; capacity: number; gap: number; cells: SkillCell[] }
export interface Board { services: string[]; weeks: BoardWeek[]; peakGap: number; revenue: number | null; missingSkills: number }

const norm = (s: string) => s.trim().toLowerCase();
const DAY = 86_400_000;
const ms = (d: string) => Date.parse(`${d.slice(0, 10)}T00:00:00Z`);

export function severityOf(demand: number, capacity: number): Severity {
  const gap = demand - capacity;
  if (gap < 0.5) return 'ok';
  if (capacity <= 0) return 'bad';
  const pct = gap / capacity;
  return pct >= 0.2 ? 'bad' : pct >= 0.05 ? 'wn' : 'ok';
}

function offDays(data: PlanningData, tech: string, start: string): number {
  const from = ms(start);
  let n = 0;
  for (let i = 0; i < 7; i++) {
    const day = from + i * DAY;
    const weekday = new Date(day).getUTCDay();
    if (weekday === 0 || weekday === 6) continue;
    if (data.time_off.some((o) => o.tech === tech && ms(o.start) <= day && ms(o.end) >= day)) n++;
  }
  return n;
}

export function buildBoard(data: PlanningData, report: StaffingReport, sc: Scenario = NO_SCENARIO): Board {
  const volume = new Map<string, number>();
  const bump = (s: string, n: number) => volume.set(s || UNSPECIFIED, (volume.get(s || UNSPECIFIED) ?? 0) + n);
  data.recent.forEach((r) => bump(r.service, r.jobs));
  data.booked.forEach((r) => bump(r.service, r.jobs));

  const ranked = [...volume.entries()].sort((a, b) => b[1] - a[1]).map(([s]) => s);
  const top = ranked.slice(0, ranked.length > MAX_ROWS ? MAX_ROWS - 1 : MAX_ROWS);
  const services = ranked.length > MAX_ROWS ? [...top, OTHER] : top.length ? top : [UNSPECIFIED];
  const rowOf = (s: string) => (top.includes(s || UNSPECIFIED) ? s || UNSPECIFIED : services.includes(OTHER) ? OTHER : services[0]);

  const recentBy = new Map<string, number>();
  data.recent.forEach((r) => recentBy.set(rowOf(r.service), (recentBy.get(rowOf(r.service)) ?? 0) + r.jobs));
  // No past jobs yet: fall back to the mix of what is already booked.
  if (recentBy.size === 0) data.booked.forEach((r) => recentBy.set(rowOf(r.service), (recentBy.get(rowOf(r.service)) ?? 0) + r.jobs));
  const recentTotal = [...recentBy.values()].reduce((a, b) => a + b, 0);

  // Skills that qualify a technician for each row. Unspecified / Other work is open to everyone.
  const required = (s: string): string[] | null => {
    if (s === OTHER || s === UNSPECIFIED) return null;
    const item = data.catalog.find((c) => norm(c.name) === norm(s));
    return [norm(s), ...(item?.skills ?? []).map(norm)];
  };
  const qualified = data.techs.map((t) => {
    const skills = (t.skills ?? []).map(norm);
    const match = services.filter((s) => {
      const need = required(s);
      return need === null || need.some((k) => skills.includes(k));
    });
    const specific = match.filter((s) => required(s) !== null);
    // A technician with no matching skill is treated as a generalist rather than vanishing.
    return { tech: t, rows: specific.length ? match : services, generalist: specific.length === 0 };
  });

  const factor = Math.max(0, (1 + sc.mkt * (sc.mktEffect ?? 0)) * (1 + (sc.elasticity ?? 0) * sc.price));
  const perDay = report.capacity.jobs_per_day;
  const avgPerDay = data.techs.length ? data.techs.reduce((a, t) => a + t.max_per_day, 0) / data.techs.length : 0;

  const weeks: BoardWeek[] = report.weekly.map((w) => {
    const workdays = perDay > 0 && w.capacity_jobs > 0 ? Math.round(w.capacity_jobs / perDay) : 5;
    const end = ms(w.week_start) + 6 * DAY;
    const demand = services.map((s) => {
      const share = recentTotal ? (recentBy.get(s) ?? 0) / recentTotal : 1 / services.length;
      const booked = data.booked
        .filter((b) => rowOf(b.service) === s && ms(b.d) >= ms(w.week_start) && ms(b.d) <= end)
        .reduce((a, b) => a + b.jobs, 0);
      return Math.max(booked, w.demand.p50 * share * factor);
    });
    const capacity = services.map(() => 0);
    for (const q of qualified) {
      const hours = q.tech.max_per_day * Math.max(0, workdays - offDays(data, q.tech.id, w.week_start));
      const idx = q.rows.map((s) => services.indexOf(s));
      const total = idx.reduce((a, i) => a + demand[i], 0);
      // Split each technician across their rows by demand, so nobody is counted twice.
      idx.forEach((i) => { capacity[i] += total > 0 ? (hours * demand[i]) / total : hours / idx.length; });
    }
    if (sc.add > 0) {
      const target = Math.max(0, services.indexOf(sc.skill));
      capacity[target] += sc.add * avgPerDay * workdays;
    }
    const cells = services.map((service, i): SkillCell => {
      const gap = Math.max(0, demand[i] - capacity[i]);
      return { service, demand: demand[i], capacity: capacity[i], gap, pct: capacity[i] > 0 ? gap / capacity[i] : null, severity: severityOf(demand[i], capacity[i]) };
    });
    const mid = demand.reduce((a, b) => a + b, 0);
    const scale = w.demand.p50 > 0 ? mid / w.demand.p50 : 1;
    return {
      start: w.week_start,
      low: w.demand.p10 * scale,
      mid,
      high: w.demand.p90 * scale,
      capacity: capacity.reduce((a, b) => a + b, 0),
      gap: cells.reduce((a, c) => a + c.gap, 0),
      cells,
    };
  });

  return {
    services,
    weeks,
    peakGap: Math.max(0, ...weeks.map((w) => w.gap)),
    revenue: data.avg_invoice === null ? null : weeks.reduce((a, w) => a + w.cells.reduce((s, c) => s + Math.min(c.demand, c.capacity), 0), 0) * data.avg_invoice,
    missingSkills: qualified.filter((q) => q.generalist).length,
  };
}

/** First week (1-based) and row where the gap reaches 20 %. */
export function firstLargeGap(board: Board): { week: number; cell: SkillCell } | null {
  for (let i = 0; i < board.weeks.length; i++) {
    const cell = board.weeks[i].cells.find((c) => c.severity === 'bad');
    if (cell) return { week: i + 1, cell };
  }
  return null;
}

export const jobsLostFrom = (board: Board, week: number, service: string): number =>
  board.weeks.slice(week - 1).reduce((a, w) => a + (w.cells.find((c) => c.service === service)?.gap ?? 0), 0);

export interface TerritoryView {
  id: string; name: string; x: number; y: number;
  demand: number; capacity: number; outPerWeek: number; hasHistory: boolean;
  recommendation: 'nohist' | 'expand' | 'hold';
}

function miles(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const rad = Math.PI / 180;
  const h = Math.sin(((bLat - aLat) * rad) / 2) ** 2 + Math.cos(aLat * rad) * Math.cos(bLat * rad) * Math.sin(((bLon - aLon) * rad) / 2) ** 2;
  return 7917.6 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Weekly jobs per territory (last 8 weeks); jobs outside every radius count towards the nearest one. */
export function buildTerritories(data: PlanningData, width = 360, height = 280): TerritoryView[] {
  const list = data.territories;
  if (!list.length) return [];
  const stats = list.map(() => ({ recent: 0, older: 0, out: 0 }));
  for (const p of data.job_points) {
    let best = 0;
    let bestD = Infinity;
    let inside = -1;
    let insideD = Infinity;
    list.forEach((t, i) => {
      const d = miles(t.lat, t.lon, p.lat, p.lon);
      if (d < bestD) { bestD = d; best = i; }
      if (d <= t.radius_miles && d < insideD) { insideD = d; inside = i; }
    });
    if (inside >= 0) { stats[inside].recent += p.recent; stats[inside].older += p.older; }
    else stats[best].out += p.recent;
  }
  const k = Math.cos((list.reduce((a, t) => a + t.lat, 0) / list.length) * (Math.PI / 180));
  const xs = list.map((t) => t.lon * k);
  const ys = list.map((t) => t.lat);
  const spanX = Math.max(...xs) - Math.min(...xs);
  const spanY = Math.max(...ys) - Math.min(...ys);
  const pad = 48;
  const scale = Math.min((width - 2 * pad) / (spanX || 1), (height - 2 * pad) / (spanY || 1));
  return list.map((t, i) => {
    const demand = stats[i].recent / 8;
    const capacity = data.techs.filter((x) => x.territory_id === t.id).reduce((a, x) => a + x.max_per_day * 5, 0);
    const outPerWeek = stats[i].out / 8;
    const hasHistory = stats[i].older > 0;
    return {
      id: t.id,
      name: t.name,
      x: width / 2 + (xs[i] - (Math.min(...xs) + spanX / 2)) * scale,
      y: height / 2 - (ys[i] - (Math.min(...ys) + spanY / 2)) * scale,
      demand, capacity, outPerWeek, hasHistory,
      recommendation: !hasHistory ? 'nohist' : demand > capacity && outPerWeek > 5 ? 'expand' : 'hold',
    };
  });
}
