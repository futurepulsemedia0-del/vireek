import { describe, it, expect } from 'vitest';
import { classifyOutcome, LINK_HORIZON_DAYS, primaryEvent, type OutcomeJob, type ReworkRow } from './outcomes.ts';

const DAY = 86_400_000;
const T0 = Date.parse('2026-06-01T12:00:00Z');
const at = (days: number) => new Date(T0 + days * DAY).toISOString();
const job = (o: Partial<OutcomeJob> = {}): OutcomeJob => ({ id: 'j1', job_status: 'completed', completed_at: at(0), is_rework: false, site_id: 's1', equipment_id: 'e1', ...o });
const rw = (days: number, o: Partial<ReworkRow> = {}): ReworkRow => ({ rework_of_job_id: 'j1', created_at: at(days), site_id: 's1', equipment_id: 'e1', ...o });

describe('classifyOutcome', () => {
  it('window still open => censored, never "none_observed" and never a success', () => {
    const o = classifyOutcome(job(), [], 30, new Date(T0 + 10 * DAY));
    expect(o.status).toBe('censored');
    expect(o.event).toBeNull();
    expect(primaryEvent(o)).toBeNull();
  });
  it('window closed with no rework => observed none', () => {
    const o = classifyOutcome(job(), [], 30, new Date(T0 + 31 * DAY));
    expect(o.status).toBe('observed');
    expect(o.event).toBe('none_observed');
    expect(primaryEvent(o)).toBe(0);
  });
  it('rework on the same equipment inside the window => same problem', () => {
    const o = classifyOutcome(job(), [rw(12)], 30, new Date(T0 + 31 * DAY));
    expect(o.event).toBe('repeat_visit_same_problem');
    expect(primaryEvent(o)).toBe(1);
  });
  it('a rework opened AFTER the window is not an event for that window', () => {
    expect(classifyOutcome(job(), [rw(31)], 30, new Date(T0 + 60 * DAY)).event).toBe('none_observed');
  });
  it('a rework before completion is ignored', () => {
    expect(classifyOutcome(job(), [rw(-1)], 30, new Date(T0 + 31 * DAY)).event).toBe('none_observed');
  });
  it('same customer + service type but a DIFFERENT equipment is not "the same problem"', () => {
    const o = classifyOutcome(job(), [rw(5, { equipment_id: 'e2' })], 30, new Date(T0 + 31 * DAY));
    expect(o.event).toBe('repeat_visit_other');
    expect(primaryEvent(o)).toBe(0);
  });
  it('different site (landlord with several properties) is not the same problem', () => {
    expect(classifyOutcome(job({ equipment_id: null }), [rw(5, { equipment_id: null, site_id: 's2' })], 30, new Date(T0 + 31 * DAY)).event).toBe('repeat_visit_other');
  });
  it('no positive evidence of linkage (unknown equipment AND site) is never counted as the same problem', () => {
    const o = classifyOutcome(job({ equipment_id: null, site_id: null }), [rw(5, { equipment_id: null, site_id: null })], 30, new Date(T0 + 31 * DAY));
    expect(o.event).toBe('repeat_visit_other');
  });
  it('an explicit human confirmation overrides the heuristics in both directions', () => {
    expect(classifyOutcome(job(), [rw(5, { equipment_id: 'e2', confirmed_same_problem: true })], 30, new Date(T0 + 31 * DAY)).event).toBe('repeat_visit_same_problem');
    expect(classifyOutcome(job(), [rw(5, { confirmed_same_problem: false })], 30, new Date(T0 + 31 * DAY)).event).toBe('repeat_visit_other');
  });
  it('windows beyond the link horizon are not evaluable without a covering warranty', () => {
    const o = classifyOutcome(job(), [], LINK_HORIZON_DAYS + 1, new Date(T0 + 200 * DAY));
    expect(o.status).toBe('not_evaluable');
    expect(o.reason).toBe('window_exceeds_link_horizon');
    expect(primaryEvent(o)).toBeNull();
    const covered = classifyOutcome(job({ warranty_expires_at: at(120) }), [], 90, new Date(T0 + 200 * DAY));
    expect(covered.status).toBe('observed');
  });
  it('incomplete jobs and reworks themselves are not evaluable', () => {
    expect(classifyOutcome(job({ job_status: 'cancelled' }), [], 30, new Date(T0 + 99 * DAY)).reason).toBe('not_completed');
    expect(classifyOutcome(job({ completed_at: null }), [], 30, new Date(T0 + 99 * DAY)).reason).toBe('not_completed');
    expect(classifyOutcome(job({ is_rework: true }), [], 30, new Date(T0 + 99 * DAY)).reason).toBe('is_rework');
    expect(classifyOutcome(job({ completed_at: 'garbage' }), [], 30, new Date(T0 + 99 * DAY)).reason).toBe('bad_timestamp');
  });
  it('the censoring rule agrees with the dispatch loop for the same window (cross-check)', async () => {
    const { callbackWithin } = await import('../../../supabase/functions/_shared/dispatch/outcomes.ts');
    for (const now of [10, 29.9, 30, 45]) {
      for (const rwDay of [null, 5, 29, 31]) {
        const j = job();
        const ours = primaryEvent(classifyOutcome(j, rwDay === null ? [] : [rw(rwDay)], 30, new Date(T0 + now * DAY)));
        const theirs = callbackWithin({ id: 'j1', job_status: 'completed', completed_at: j.completed_at, is_rework: false }, new Map(rwDay === null ? [] : [['j1', [at(rwDay)]]]), 30, new Date(T0 + now * DAY));
        expect(ours).toBe(theirs);
      }
    }
  });
});
