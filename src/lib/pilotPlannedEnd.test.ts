import { describe, expect, it } from 'vitest';
import { EMPTY_PILOT_FORM, parsePilotForm, pilotToForm, toPilot, type PilotFormValues } from './pilotManagement';

const TODAY = new Date('2027-06-15T12:00:00Z');
const form = (over: Partial<PilotFormValues> = {}): PilotFormValues => ({ ...EMPTY_PILOT_FORM, tenant_id: 't1', started_on: '2027-06-01', ...over });

describe('pilot planned end date', () => {
  it('is optional and becomes null when empty', () => {
    const r = parsePilotForm(form(), 'create', TODAY);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.planned_end_on).toBeNull();
  });
  it('accepts a date on or after the start date', () => {
    for (const d of ['2027-06-01', '2027-07-15']) {
      const r = parsePilotForm(form({ planned_end_on: d }), 'create', TODAY);
      expect(r.ok).toBe(true);
      if (r.ok) expect(r.value.planned_end_on).toBe(d);
    }
  });
  it('rejects a date before the start date', () => {
    const r = parsePilotForm(form({ planned_end_on: '2027-05-31' }), 'create', TODAY);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errors)).toEqual(['planned_end_on']);
  });
  it('rejects impossible dates and bad formats', () => {
    for (const d of ['2027-02-30', '2027-6-1', 'soon']) {
      const r = parsePilotForm(form({ planned_end_on: d }), 'create', TODAY);
      expect(r.ok).toBe(false);
    }
  });
  it('trims whitespace', () => {
    const r = parsePilotForm(form({ planned_end_on: ' 2027-07-01 ' }), 'edit', TODAY);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.planned_end_on).toBe('2027-07-01');
  });
  it('round-trips through the normaliser and the form', () => {
    const raw = { id: 'p', tenant_id: 't', status: 'active', started_on: '2027-06-01', ended_on: null, planned_end_on: '2027-07-01', updated_at: '2027-06-02T00:00:00Z' };
    const p = toPilot(raw);
    expect(p.planned_end_on).toBe('2027-07-01');
    expect(pilotToForm(p).planned_end_on).toBe('2027-07-01');
    expect(toPilot({ ...raw, planned_end_on: undefined }).planned_end_on).toBeNull();
    expect(pilotToForm(toPilot({ ...raw, planned_end_on: null })).planned_end_on).toBe('');
  });
});
