import { describe, expect, it } from 'vitest';
import en from '@/locales/en/payerPipeline.json';
import fa from '@/locales/fa/payerPipeline.json';
import { daysLeft, daysToPay, filterClaims, missingDocs, openCents, risksOf, scorecard, sortClaims, stageOf, summarize, type PipelineClaim } from './payerPipeline';

const claim = (p: Partial<PipelineClaim> = {}): PipelineClaim => ({
  id: 'a', job_id: 'j', payer_id: 'p', payer_name: 'P', payer_category: 'insurance', required_docs: ['photos', 'coverage'],
  customer_name: 'C', service_type: 'hvac', job_status: 'scheduled', authorization_number: 'AU-1', claim_status: 'pending',
  approved_amount_cents: null, requested_amount_cents: 1000, paid_amount_cents: null, due_date: null,
  submitted_at: '2026-12-01T00:00:00Z', paid_at: null, denial_reason: null, appeal_draft: null, appeal_submitted_at: null,
  disputed: false, has_photos: true, has_report: false, has_invoice: false, ...p,
});

describe('stageOf', () => {
  it('derives every stage from stored facts', () => {
    expect(stageOf(claim())).toBe('submitted');
    expect(stageOf(claim({ has_photos: false }))).toBe('needs_docs');
    expect(stageOf(claim({ claim_status: 'invoiced' }))).toBe('approved');
    expect(stageOf(claim({ claim_status: 'paid' }))).toBe('paid');
    expect(stageOf(claim({ claim_status: 'paid', paid_amount_cents: 400 }))).toBe('partial');
    expect(stageOf(claim({ claim_status: 'denied' }))).toBe('denied');
    expect(stageOf(claim({ claim_status: 'denied', appeal_submitted_at: '2026-12-02' }))).toBe('appeal');
    expect(stageOf(claim({ claim_status: 'closed' }))).toBe('closed');
  });
});

describe('money, dates and risk', () => {
  it('counts only the unpaid remainder and excludes closed or unappealed denials', () => {
    expect(openCents(claim({ claim_status: 'paid', paid_amount_cents: 400 }))).toBe(600);
    expect(openCents(claim({ claim_status: 'denied' }))).toBe(0);
    expect(openCents(claim({ claim_status: 'closed' }))).toBe(0);
  });
  it('computes calendar days and never invents a payment date', () => {
    expect(daysLeft('2027-01-01', new Date(2026, 11, 29))).toBe(3);
    expect(daysLeft(null, new Date())).toBeNull();
    expect(daysToPay(claim({ claim_status: 'paid' }))).toBeNull();
    expect(daysToPay(claim({ paid_at: '2026-12-11T00:00:00Z' }))).toBe(10);
  });
  it('flags work done before approval and lists missing documents', () => {
    expect(risksOf(claim({ job_status: 'completed', disputed: true }))).toEqual(['work_before_approval', 'disputed']);
    expect(missingDocs(claim({ authorization_number: null }))).toEqual(['coverage']);
  });
});

describe('aggregates', () => {
  const list = [claim(), claim({ id: 'b', claim_status: 'denied', denial_reason: 'late', requested_amount_cents: null })];
  it('summarizes and scores without fake values', () => {
    expect(summarize(list)).toMatchObject({ total: 2, openCents: 1000, denied: 1, averageDaysToPay: null });
    expect(scorecard(list)[0]).toMatchObject({ claims: 2, denied: 1, topReason: 'late', medianDays: null });
    expect(summarize([]).openCents).toBe(0);
  });
  it('filters, and sorts unknown values last in both directions', () => {
    expect(filterClaims(list, 'denied', '')).toHaveLength(1);
    expect(filterClaims(list, 'all', 'au-1')).toHaveLength(2);
    expect(sortClaims(list, 'amount', 'asc')[1].id).toBe('b');
    expect(sortClaims(list, 'amount', 'desc')[1].id).toBe('b');
  });
});

describe('locales', () => {
  const keys = (o: object, p = ''): string[] => Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' ? keys(v, `${p}${k}.`) : [`${p}${k}`]));
  it('has the same keys in English and Persian', () => expect(keys(fa)).toEqual(keys(en)));
});
