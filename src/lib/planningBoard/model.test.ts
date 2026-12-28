import { describe, expect, it } from 'vitest';
import type { StaffingReport } from '../../../supabase/functions/_shared/staffing-forecast/engine';
import { buildBoard, buildTerritories, firstLargeGap, NO_SCENARIO, severityOf, type PlanningData } from './model';

const report = {
  capacity: { jobs_per_day: 12, technicians: 2 },
  weekly: [{ week_start: '2026-12-28', demand: { p10: 80, p50: 100, p90: 130 }, capacity_jobs: 60 }],
} as unknown as StaffingReport;

const data: PlanningData = {
  today: '2026-12-28',
  recent: [{ service: 'HVAC', jobs: 75 }, { service: 'Plumbing', jobs: 25 }],
  booked: [],
  techs: [
    { id: 'a', skills: ['hvac'], max_per_day: 6, territory_id: 't1' },
    { id: 'b', skills: ['plumbing'], max_per_day: 6, territory_id: null },
  ],
  time_off: [],
  catalog: [],
  avg_invoice: 100,
  territories: [{ id: 't1', name: 'North', lat: 40, lon: -75, radius_miles: 5 }],
  job_points: [{ lat: 40, lon: -75, recent: 80, older: 3 }, { lat: 41, lon: -75, recent: 48, older: 0 }],
};

describe('planning board model', () => {
  it('splits forecast demand by service and keeps the total', () => {
    const [week] = buildBoard(data, report).weeks;
    expect(week.cells.map((c) => c.demand)).toEqual([75, 25]);
    expect(week.cells.map((c) => c.capacity)).toEqual([30, 30]);
    expect(week.gap).toBe(45);
    expect(week.low).toBe(80);
  });

  it('never counts a multi-skilled technician twice', () => {
    const multi = { ...data, techs: [{ id: 'a', skills: ['hvac', 'plumbing'], max_per_day: 6, territory_id: null }] };
    expect(buildBoard(multi, report).weeks[0].capacity).toBeCloseTo(30);
  });

  it('subtracts approved time off', () => {
    const off = { ...data, time_off: [{ tech: 'a', start: '2026-12-28', end: '2027-01-03' }] };
    const board = buildBoard(off, report);
    expect(board.weeks[0].cells[0].capacity).toBe(0);
    expect(board.weeks[0].cells[0].pct).toBeNull();
    expect(firstLargeGap(board)?.week).toBe(1);
  });

  it('ignores demand sliders until the account supplies the assumption', () => {
    expect(buildBoard(data, report, { ...NO_SCENARIO, mkt: 0.3 }).weeks[0].mid).toBe(100);
    expect(buildBoard(data, report, { ...NO_SCENARIO, mkt: 0.2, mktEffect: 0.5 }).weeks[0].mid).toBeCloseTo(110);
  });

  it('adding a technician never raises the gap', () => {
    const before = buildBoard(data, report).peakGap;
    expect(buildBoard(data, report, { ...NO_SCENARIO, add: 1, skill: 'HVAC' }).peakGap).toBeLessThan(before);
  });

  it('values only the work that fits in capacity', () => {
    expect(buildBoard(data, report).revenue).toBe(5500);
  });

  it('grades severity at the 5% and 20% limits', () => {
    expect([severityOf(104, 100), severityOf(105, 100), severityOf(120, 100), severityOf(3, 0)]).toEqual(['ok', 'wn', 'bad', 'bad']);
  });

  it('assigns jobs outside every radius to the nearest territory', () => {
    const [north] = buildTerritories(data);
    expect(north.demand).toBe(10);
    expect(north.outPerWeek).toBe(6);
    expect(north.capacity).toBe(30);
    expect(north.recommendation).toBe('hold');
  });
});
