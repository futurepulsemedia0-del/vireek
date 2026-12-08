import { describe, expect, it } from 'vitest';
import { computeCertifiedPayroll, type ComputeInput, type OvertimeRuleSet } from './prevailingWage';
import { buildReportSnapshot, type ReportMeta } from './prevailingWageExport';
import { buildWh347Csv, buildWh347Rows, checkWh347Readiness } from './prevailingWageWh347';

const rules: OvertimeRuleSet = {
  id: 'rs1', name: 'Federal', workweekStartDow: 1, dailyOtAfter: null, dailyDtAfter: null, weeklyOtAfter: 40,
  seventhDayRule: 'none', seventhDayOtHours: 8, otMultiplier: 1.5, dtMultiplier: 2, saturdayMultiplier: null,
  sundayMultiplier: null, holidayMultiplier: null, holidays: [], fringeOvertimeMode: 'straight', legalReviewStatus: 'approved',
};
const meta: ReportMeta = {
  contractorName: 'Acme Electric, LLC', contractorAddress: '1 Main St', projectName: 'City Hall Retrofit', contractNumber: 'C-100',
  awardingAgency: 'City', primeContractor: 'Prime Co', projectLocation: 'Main St', determinationName: 'WD', determinationNumber: 'X1',
  determinationRevision: '0', program: 'davis_bacon', ruleSetName: 'Federal', isFinal: false, noWork: false,
};
const days = ['2027-03-01', '2027-03-02', '2027-03-03', '2027-03-04', '2027-03-05', '2027-03-06'];
const input: ComputeInput = {
  jobId: 'jobA', weekEnding: '2027-03-07', rules,
  determination: { id: 'd1', name: 'WD', effectiveFrom: '2027-01-01', effectiveTo: null, legalReviewStatus: 'approved' },
  rates: [{ id: 'r1', classification: 'Electrician', effectiveFrom: '2027-01-01', effectiveTo: null, baseRateCents: 4500, fringeCents: 1500, isApprentice: false, otMultiplierOverride: null }],
  entries: days.map((d, i) => ({ id: `t${i}`, employeeId: 'e1', workDate: d, hours: i === 5 ? 4 : 8, jobId: 'jobA' })),
  workers: [{ employeeId: 'e1', name: '=HYPERLINK("x")', workerIdLast4: '1234', address: '9 Oak, Town', defaultClassification: 'Electrician' }],
  jobWorkerClasses: [],
};
const snap = buildReportSnapshot(
  computeCertifiedPayroll(input), rules, meta,
  { e1: { ficaCents: 1000, withholdingCents: 2000, otherCents: 500 } }, new Date('2027-03-08T10:00:00Z'),
);

describe('buildWh347Rows', () => {
  const rows = buildWh347Rows(snap);
  it('splits straight and overtime into S and O rows', () => {
    expect(rows.map((r) => r.kind).sort()).toEqual(['O', 'S']);
    const s = rows.find((r) => r.kind === 'S')!;
    const o = rows.find((r) => r.kind === 'O')!;
    expect(s.totalHours).toBe(40);
    expect(o.totalHours).toBe(4);
    expect(o.rateCents).toBeGreaterThan(s.rateCents - 1);
  });
  it('never invents or loses money: row gross sums to the snapshot worker gross', () => {
    const sum = rows.reduce((a, r) => a + r.grossCents, 0);
    expect(sum).toBe(snap.workers[0].grossCashCents);
  });
  it('carries worker-level deductions on the first row only', () => {
    const withTotals = rows.filter((r) => r.workerTotals);
    expect(withTotals).toHaveLength(1);
    expect(withTotals[0].workerTotals!.totalDeductionsCents).toBe(3500);
    expect(withTotals[0].workerTotals!.netCents).toBe(snap.workers[0].netCents);
  });
  it('ignores lines whose worker is not in the snapshot', () => {
    const broken = { ...snap, workers: [] };
    expect(buildWh347Rows(broken)).toEqual([]);
  });
});

describe('buildWh347Csv', () => {
  const csv = buildWh347Csv(snap, 7);
  const lines = csv.trimEnd().split('\r\n');
  it('has a header plus one line per row with CRLF endings', () => {
    expect(lines).toHaveLength(1 + buildWh347Rows(snap).length);
    expect(lines[0]).toContain('O or S');
    expect(lines[0]).toContain('2027-03-01');
  });
  it('neutralises formula injection in worker names', () => {
    expect(csv).toContain("'=HYPERLINK");
    expect(csv).not.toMatch(/(^|,)=HYPERLINK/m);
  });
  it('formats money with integer math', () => {
    expect(csv).toMatch(/35\.00/); // FICA+withholding+other = 3500 cents
  });
});

describe('checkWh347Readiness', () => {
  it('passes a complete report without errors', () => {
    expect(checkWh347Readiness(snap).filter((i) => i.severity === 'error')).toEqual([]);
  });
  it('flags missing header data and worker data', () => {
    const bad = { ...snap, meta: { ...meta, contractorName: ' ', contractNumber: '' }, workers: snap.workers.map((w) => ({ ...w, workerIdLast4: null, address: null, unresolvedHours: 2 })) };
    const codes = checkWh347Readiness(bad).map((i) => i.code);
    expect(codes).toEqual(expect.arrayContaining(['missing_contractor', 'missing_contract_number', 'missing_worker_id', 'missing_address', 'unresolved_hours']));
  });
  it('short-circuits on a no-work week', () => {
    const codes = checkWh347Readiness({ ...snap, meta: { ...meta, noWork: true } }).map((i) => i.code);
    expect(codes).toEqual(['no_work_week']);
  });
});
