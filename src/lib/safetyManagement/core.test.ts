import { describe, expect, it } from 'vitest';
import {
  OSHA_DAY_CAP, buildOsha300Csv, capDays, incidentRate, jhaCoverage, meetingAttendance, osha300Totals, pct, signReadiness, validateJha, validateOshaRecord,
  type JhaInput, type Osha300Row, type StaffReport,
} from './core';

const item = (o: Partial<JhaInput['items'][0]> = {}): JhaInput['items'][0] => ({
  hazard: 'Live electrical panel', risk_before: 'high', control: 'Lock out and tag the breaker', control_type: 'elimination', risk_after: 'low', ...o,
});
const jha = (o: Partial<JhaInput> = {}): JhaInput => ({ task_description: 'Replace condenser fan motor', ppe_required: ['Gloves'], items: [item()], ...o });
const row = (o: Partial<Osha300Row> = {}): Osha300Row => ({
  case_number: 1, employee_name: 'Ann Lee', job_title: 'Technician', occurred_on: '2026-03-04', event_location: 'Roof', injury_description: 'Cut on left hand from sheet metal',
  outcome: 'days_away', days_away: 3, days_restricted: 0, injury_type: 'injury', privacy_case: false, ...o,
});

describe('validateJha', () => {
  it('accepts a complete analysis', () => expect(validateJha(jha())).toBeNull());
  it('rejects a short task', () => expect(validateJha(jha({ task_description: 'fix' }))).toBe('task_length'));
  it('rejects residual risk higher than initial risk', () => expect(validateJha(jha({ items: [item({ risk_before: 'low', risk_after: 'medium' })] }))).toBe('item_1_residual_higher'));
  it('rejects an empty control and reports the item number', () => expect(validateJha(jha({ items: [item(), item({ control: ' ' })] }))).toBe('item_2_control'));
  it('rejects an unknown control type (malicious input)', () => expect(validateJha(jha({ items: [item({ control_type: 'x; drop table' as never })] }))).toBe('item_1_control_type'));
  it('caps PPE entries', () => expect(validateJha(jha({ ppe_required: ['a'.repeat(61)] }))).toBe('ppe_invalid'));
  it('caps items at 50', () => expect(validateJha(jha({ items: Array.from({ length: 51 }, () => item()) }))).toBe('too_many_items'));
});

describe('signReadiness', () => {
  it('needs at least one item', () => expect(signReadiness(jha({ items: [] }))).toEqual({ ok: false, reason: 'no_items' }));
  it('blocks signing when any residual risk is extreme', () => {
    expect(signReadiness(jha({ items: [item(), item({ risk_before: 'extreme', risk_after: 'extreme' })] }))).toEqual({ ok: false, reason: 'extreme_residual' });
  });
  it('signs but flags residual high for review', () => expect(signReadiness(jha({ items: [item({ risk_after: 'high' })] }))).toEqual({ ok: true, needsReview: true }));
  it('does not flag low/medium residual', () => expect(signReadiness(jha({ items: [item({ risk_after: 'medium' })] }))).toEqual({ ok: true, needsReview: false }));
  it('reports invalid input before anything else', () => expect(signReadiness(jha({ task_description: '' })).ok).toBe(false));
});

describe('validateOshaRecord', () => {
  const base = { determination: 'recordable' as const, outcome: 'days_away' as const, injury_type: 'injury' as const, employee_name: 'Ann', days_away: 2, days_restricted: 0 };
  it('accepts a complete recordable case', () => expect(validateOshaRecord(base)).toBeNull());
  it('requires name, outcome and type', () => expect(validateOshaRecord({ ...base, employee_name: ' ' })).toBe('recordable_incomplete'));
  it('requires >=1 day for days away', () => expect(validateOshaRecord({ ...base, days_away: 0 })).toBe('days_away_needed'));
  it('requires >=1 day for restriction', () => expect(validateOshaRecord({ ...base, outcome: 'job_transfer_restriction', days_restricted: 0 })).toBe('days_restricted_needed'));
  it('does not require details while pending', () => expect(validateOshaRecord({ ...base, determination: 'pending', outcome: null, injury_type: null, employee_name: null, days_away: 0 })).toBeNull());
  it('rejects negative or fractional days', () => {
    expect(validateOshaRecord({ ...base, days_away: -1 })).toBe('days_invalid');
    expect(validateOshaRecord({ ...base, days_away: 1.5 })).toBe('days_invalid');
  });
});

describe('OSHA 300 export', () => {
  it('caps counted days at the limit', () => {
    expect(capDays(500)).toBe(OSHA_DAY_CAP);
    expect(capDays(-4)).toBe(0);
  });
  it('writes the classification and injury-type columns', () => {
    const lines = buildOsha300Csv([row()]).trim().split('\r\n');
    expect(lines).toHaveLength(2);
    const cells = lines[1].split(',');
    expect(cells[0]).toBe('1');
    expect(cells[7]).toBe('X'); // days away classification
    expect(cells[10]).toBe('3'); // days away count
    expect(cells[12]).toBe('X'); // injury type 1
  });
  it('masks a privacy case even if raw data is passed in', () => {
    const csv = buildOsha300Csv([row({ privacy_case: true })]);
    expect(csv).toContain('Privacy Case');
    expect(csv).not.toContain('Ann Lee');
    expect(csv).not.toContain('Cut on left hand');
  });
  it('neutralises spreadsheet formulas in free text', () => {
    const csv = buildOsha300Csv([row({ event_location: '=HYPERLINK("http://evil")' })]);
    expect(csv).toContain(`"'=HYPERLINK(""http://evil"")"`);
  });
  it('quotes commas and newlines', () => {
    expect(buildOsha300Csv([row({ injury_description: 'a, b\nc' })])).toContain('"a, b\nc"');
  });
  it('caps days in the export', () => {
    expect(buildOsha300Csv([row({ days_away: 900 })]).split('\r\n')[1].split(',')[10]).toBe('180');
  });
  it('totals columns', () => {
    const t = osha300Totals([row(), row({ case_number: 2, outcome: 'death', days_away: 0 }), row({ case_number: 3, outcome: 'job_transfer_restriction', days_away: 0, days_restricted: 10, injury_type: 'hearing_loss' })]);
    expect(t).toMatchObject({ cases: 3, deaths: 1, daysAwayCases: 1, restrictedCases: 1, daysAway: 3, daysRestricted: 10 });
    expect(t.byType.hearing_loss).toBe(1);
  });
  it('empty log still has a header', () => expect(buildOsha300Csv([]).trim().split('\r\n')).toHaveLength(1));
});

describe('rates', () => {
  it('computes the per-200,000-hour rate', () => expect(incidentRate(2, 100000)).toBe(4));
  it('never guesses missing hours', () => {
    expect(incidentRate(2, null)).toBeNull();
    expect(incidentRate(2, 0)).toBeNull();
    expect(incidentRate(2, Number.NaN)).toBeNull();
  });
  it('pct handles zero denominators', () => {
    expect(pct(1, 0)).toBeNull();
    expect(pct(1, 3)).toBe(33.3);
  });
  it('report helpers', () => {
    const r = { jobs: { completed: 4, completed_with_signed_jha: 3 }, meetings: { signed_rows: 5, attendee_rows: 10 } } as StaffReport;
    expect(jhaCoverage(r)).toBe(75);
    expect(meetingAttendance(r)).toBe(50);
  });
});
