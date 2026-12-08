/**
 * Prevailing wage — WH-347 layout export.
 *
 * Re-shapes an already-computed, immutable certified-payroll snapshot (see prevailingWageExport.ts) into the
 * row layout of the DOL WH-347 payroll form: one pair of rows per worker and classification, an "S" row
 * (straight time) and an "O" row (overtime), hours per day, rate, gross, deductions and net pay.
 *
 * Nothing here recalculates wages. Hours, rates and gross all come from the snapshot, so the export can never
 * disagree with the PDF or the stored report. Money is formatted with the payroll-connector engine's integer
 * `formatAmount` (no floating-point dollars).
 *
 * LEGAL REVIEW REQUIRED. Agencies differ on the form revision and on what they accept. TODO(counsel): confirm
 * the current WH-347 revision and the agency's acceptance of a data export before relying on this file.
 */

import { formatAmount } from '../../supabase/functions/_shared/payroll-connectors/engine';
import { csvRow } from './prevailingWageExport';
import type { ReportSnapshot } from './prevailingWageExport';
import type { HourType, PayLine } from './prevailingWage';

/** WH-347 has two hour rows per classification: S = straight time, O = overtime. */
export type Wh347HourKind = 'S' | 'O';

export interface Wh347Row {
  employeeId: string;
  name: string;
  address: string;
  idLast4: string;
  classification: string;
  kind: Wh347HourKind;
  /** The Vireek hour types folded into this row, e.g. ['OT', 'DT']. Shown so no premium is hidden. */
  hourTypes: HourType[];
  /** Hours per day, aligned with snapshot.days. */
  dayHours: number[];
  totalHours: number;
  /** Cash hourly rate (base + fringe paid in cash) shared by every hour in this row. */
  rateCents: number;
  grossCents: number;
  fringePlanCents: number;
  /** Worker-level figures are carried by the worker's first row only, so column sums never double count. */
  workerTotals: {
    grossCents: number;
    fricaCents: number;
    withholdingCents: number;
    otherCents: number;
    totalDeductionsCents: number;
    netCents: number;
  } | null;
}

const kindOf = (t: HourType): Wh347HourKind => (t === 'ST' ? 'S' : 'O');
const round3 = (n: number): number => Math.round((n + Number.EPSILON) * 1000) / 1000;

/**
 * Builds the WH-347 rows from a snapshot.
 * Grouping key = worker + classification + S/O + exact cash rate, so every row carries one true rate even
 * when overtime (1.5x) and double time (2x) both fall in the same S/O bucket.
 */
export function buildWh347Rows(snap: ReportSnapshot): Wh347Row[] {
  const workers = new Map(snap.workers.map((w) => [w.employeeId, w]));
  const groups = new Map<string, Wh347Row>();

  for (const l of snap.lines as PayLine[]) {
    const w = workers.get(l.employeeId);
    if (!w || l.hours <= 0) continue;
    const kind = kindOf(l.hourType);
    const key = [l.employeeId, l.classification, kind, l.cashHourlyCents].join('\u0001');
    let row = groups.get(key);
    if (!row) {
      row = {
        employeeId: l.employeeId,
        name: w.name,
        address: w.address ?? '',
        idLast4: w.workerIdLast4 ?? '',
        classification: l.classification,
        kind,
        hourTypes: [],
        dayHours: snap.days.map(() => 0),
        totalHours: 0,
        rateCents: l.cashHourlyCents,
        grossCents: 0,
        fringePlanCents: 0,
        workerTotals: null,
      };
      groups.set(key, row);
    }
    if (!row.hourTypes.includes(l.hourType)) row.hourTypes.push(l.hourType);
    l.dayHours.forEach((h, i) => {
      if (i < row!.dayHours.length) row!.dayHours[i] = round3(row!.dayHours[i] + h);
    });
    row.totalHours = round3(row.totalHours + l.hours);
    row.grossCents += l.grossCashCents;
    row.fringePlanCents += l.fringePlanCents;
  }

  const rows = [...groups.values()].sort(
    (a, b) =>
      a.name.localeCompare(b.name) ||
      a.classification.localeCompare(b.classification) ||
      (a.kind === b.kind ? a.rateCents - b.rateCents : a.kind === 'S' ? -1 : 1),
  );

  const seen = new Set<string>();
  for (const row of rows) {
    if (seen.has(row.employeeId)) continue;
    seen.add(row.employeeId);
    const w = workers.get(row.employeeId);
    if (!w) continue;
    const totalDeductionsCents = w.deductions.ficaCents + w.deductions.withholdingCents + w.deductions.otherCents;
    row.workerTotals = {
      grossCents: w.grossCashCents,
      fricaCents: w.deductions.ficaCents,
      withholdingCents: w.deductions.withholdingCents,
      otherCents: w.deductions.otherCents,
      totalDeductionsCents,
      netCents: w.netCents,
    };
  }
  return rows;
}

/** Problems that make a WH-347 submission incomplete. Pure and cheap, so the UI can show them before download. */
export interface Wh347Issue {
  code: 'missing_contract_number' | 'missing_project' | 'missing_contractor' | 'missing_worker_id' | 'missing_address' | 'unresolved_hours' | 'no_work_week';
  severity: 'error' | 'warning';
  message: string;
}

export function checkWh347Readiness(snap: ReportSnapshot): Wh347Issue[] {
  const issues: Wh347Issue[] = [];
  const m = snap.meta;
  if (!m.contractorName.trim()) issues.push({ code: 'missing_contractor', severity: 'error', message: 'The contractor name is empty.' });
  if (!m.projectName.trim()) issues.push({ code: 'missing_project', severity: 'error', message: 'The project name is empty.' });
  if (!m.contractNumber.trim()) issues.push({ code: 'missing_contract_number', severity: 'warning', message: 'No contract number is set. Most agencies require it on every payroll.' });
  if (m.noWork) {
    issues.push({ code: 'no_work_week', severity: 'warning', message: 'This is a no-work week. The file only carries the header; agencies usually want a "no work performed" statement instead.' });
    return issues;
  }
  for (const w of snap.workers) {
    if (!w.workerIdLast4) issues.push({ code: 'missing_worker_id', severity: 'warning', message: `${w.name}: the last four digits of the worker ID are missing.` });
    if (!w.address) issues.push({ code: 'missing_address', severity: 'warning', message: `${w.name}: the address is missing.` });
    if (w.unresolvedHours > 0) issues.push({ code: 'unresolved_hours', severity: 'error', message: `${w.name}: ${round3(w.unresolvedHours)} hours have no classification or rate and are not in this file.` });
  }
  return issues;
}

const WH347_HEAD = [
  'Payroll No', 'Week Ending', 'Final Payroll', 'Contractor', 'Project', 'Contract No', 'Awarding Agency',
  'Worker', 'Address', 'ID (last 4)', 'Work Classification', 'O or S', 'Vireek Hour Types',
  // day columns are inserted here
];

/**
 * WH-347 layout as CSV (RFC 4180, formula-injection guarded through csvRow/csvCell).
 * Worker-level columns (gross, deductions, net) appear on the worker's first row only.
 */
export function buildWh347Csv(snap: ReportSnapshot, payrollNumber: number): string {
  const head = [
    ...WH347_HEAD,
    ...snap.days,
    'Total Hours', 'Hourly Rate (incl. cash fringe)', 'Gross This Row', 'Fringe To Plans This Row',
    'Worker Gross', 'FICA', 'Withholding', 'Other Deductions', 'Total Deductions', 'Net Wages Paid',
  ];
  const dash = (cents: number): string => formatAmount(cents);
  const rows = buildWh347Rows(snap).map((r) =>
    csvRow([
      payrollNumber, snap.weekEnding, snap.meta.isFinal ? 'Yes' : 'No', snap.meta.contractorName, snap.meta.projectName,
      snap.meta.contractNumber, snap.meta.awardingAgency, r.name, r.address, r.idLast4, r.classification, r.kind, r.hourTypes.join('+'),
      ...r.dayHours.map((h) => (h === 0 ? '' : h)),
      r.totalHours, dash(r.rateCents), dash(r.grossCents), dash(r.fringePlanCents),
      r.workerTotals ? dash(r.workerTotals.grossCents) : '',
      r.workerTotals ? dash(r.workerTotals.fricaCents) : '',
      r.workerTotals ? dash(r.workerTotals.withholdingCents) : '',
      r.workerTotals ? dash(r.workerTotals.otherCents) : '',
      r.workerTotals ? dash(r.workerTotals.totalDeductionsCents) : '',
      r.workerTotals ? dash(r.workerTotals.netCents) : '',
    ]),
  );
  return [csvRow(head), ...rows].join('\r\n') + '\r\n';
}
