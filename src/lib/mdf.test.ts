import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  MDF_ACTIVITY_TYPES,
  MDF_STATUSES,
  canTransition,
  checkBudget,
  committedCents,
  isTerminal,
  maxVerifiable,
  mdfErrorMessage,
  normalizeRequest,
  parseUsdToCents,
  quarterLabel,
  quarterStart,
  shiftQuarter,
  staffActionsFor,
  summarize,
  validateProof,
  validateSubmission,
  type MdfRequest,
  type MdfStatus,
} from './mdf';

const SQL = readFileSync(path.resolve(__dirname, '..', '..', 'supabase', 'migrations', '20290312000101_mdf_requests.sql'), 'utf8');

function req(over: Partial<MdfRequest> = {}): MdfRequest {
  return {
    id: 'r1', request_ref: 'MDF-2026-0001', partner_id: 'p1', partner_company_name: 'Acme', submitted_by: 'u1',
    activity_type: 'webinar', title: 'Spring webinar', description: 'A webinar for HVAC owners about missed calls.',
    planned_start: '2026-12-01', planned_end: '2026-12-02', period_start: '2026-10-01',
    estimated_cost_cents: 100000, requested_cents: 50000, status: 'submitted', approved_cents: null, approved_at: null,
    decision_note: null, proof_summary: null, proof_urls: [], actual_cost_cents: null, proof_submitted_at: null,
    verified_cents: null, proof_note: null, payment_reference: null, reimbursed_at: null, cancel_reason: null, created_at: '2026-11-01T00:00:00Z',
    ...over,
  };
}

describe('status machine', () => {
  it('allows only the documented transitions', () => {
    expect(canTransition('submitted', 'approved')).toBe(true);
    expect(canTransition('approved', 'proof_submitted')).toBe(true);
    expect(canTransition('proof_rejected', 'proof_submitted')).toBe(true);
    expect(canTransition('verified', 'reimbursed')).toBe(true);
    expect(canTransition('submitted', 'reimbursed')).toBe(false);
    expect(canTransition('approved', 'verified')).toBe(false);
    expect(canTransition('reimbursed', 'cancelled')).toBe(false);
  });
  it('terminal states have no exits', () => {
    for (const s of ['rejected', 'withdrawn', 'reimbursed', 'cancelled'] as MdfStatus[]) {
      expect(isTerminal(s)).toBe(true);
      expect(staffActionsFor(s)).toEqual([]);
    }
  });
  it('the SQL guard allows exactly the same transitions as the TypeScript machine', () => {
    const guard = SQL.slice(SQL.indexOf('FUNCTION public._mdf_requests_guard'), SQL.indexOf('trg_mdf_requests_guard_row'));
    const sqlPairs = new Set<string>();
    for (const m of guard.matchAll(/OLD\.status = '(\w+)'\s+AND NEW\.status IN \(([^)]*)\)/g)) {
      for (const to of m[2]!.matchAll(/'(\w+)'/g)) sqlPairs.add(`${m[1]}>${to[1]}`);
    }
    const tsPairs = new Set<string>();
    for (const a of MDF_STATUSES) for (const b of MDF_STATUSES) if (canTransition(a, b)) tsPairs.add(`${a}>${b}`);
    expect([...sqlPairs].sort()).toEqual([...tsPairs].sort());
  });
  it('the SQL status and activity lists match the TypeScript lists', () => {
    for (const s of MDF_STATUSES) expect(SQL).toContain(`'${s}'`);
    for (const t of MDF_ACTIVITY_TYPES) expect(SQL).toContain(`'${t}'`);
  });
});

describe('migration safety (static)', () => {
  it('turns RLS on for all three tables and revokes direct writes', () => {
    for (const t of ['mdf_budget_periods', 'mdf_requests', 'mdf_events']) {
      expect(SQL).toContain(`ALTER TABLE public.${t} ENABLE ROW LEVEL SECURITY;`);
    }
    expect(SQL).toMatch(/REVOKE ALL ON public\.mdf_budget_periods, public\.mdf_requests, public\.mdf_events FROM anon, authenticated;/);
    expect(SQL).toMatch(/GRANT SELECT ON public\.mdf_budget_periods, public\.mdf_requests, public\.mdf_events TO authenticated;/);
    expect(SQL).not.toMatch(/CREATE POLICY[^;]*FOR (INSERT|UPDATE|DELETE|ALL)/);
  });
  it('every SECURITY DEFINER function pins search_path', () => {
    const defs = SQL.split(/CREATE OR REPLACE FUNCTION /).slice(1).filter((b) => /SECURITY DEFINER/.test(b.split('AS $$')[0]!));
    expect(defs.length).toBeGreaterThan(8);
    for (const d of defs) expect(d.split('AS $$')[0]).toMatch(/SET search_path = public, pg_temp/);
  });
  it('every staff RPC re-checks staff status and no budget has a default amount', () => {
    for (const fn of ['staff_mdf_set_budget', 'staff_mdf_decide', 'staff_mdf_review_proof', 'staff_mdf_mark_reimbursed', 'staff_mdf_cancel', 'staff_mdf_report']) {
      const start = SQL.indexOf(`FUNCTION public.${fn}(`);
      expect(start).toBeGreaterThan(-1);
      expect(SQL.slice(start, start + 900)).toContain('_mdf_assert_staff()');
    }
    expect(SQL).not.toMatch(/budget_cents\s+bigint\s+NOT NULL\s+DEFAULT/);
  });
});

describe('quarters', () => {
  it('maps dates to UTC calendar quarters', () => {
    expect(quarterStart('2026-01-01')).toBe('2026-01-01');
    expect(quarterStart('2026-03-31')).toBe('2026-01-01');
    expect(quarterStart('2026-04-01')).toBe('2026-04-01');
    expect(quarterStart('2026-12-31')).toBe('2026-10-01');
  });
  it('rejects impossible dates', () => {
    expect(quarterStart('2026-02-30')).toBeNull();
    expect(quarterStart('2027-02-29')).toBeNull();
    expect(quarterStart('2028-02-29')).toBe('2028-01-01');
    expect(quarterStart('26-1-1')).toBeNull();
  });
  it('labels and shifts quarters across a year boundary', () => {
    expect(quarterLabel('2026-10-01')).toBe('Q4 2026');
    expect(shiftQuarter('2026-10-01', 1)).toBe('2027-01-01');
    expect(shiftQuarter('2027-01-01', -1)).toBe('2026-10-01');
    expect(shiftQuarter('2026-10-02', 1)).toBeNull();
  });
});

describe('parseUsdToCents', () => {
  it('parses plain dollar text exactly', () => {
    expect(parseUsdToCents('1250.50')).toBe(125050);
    expect(parseUsdToCents('$1,000')).toBe(100000);
    expect(parseUsdToCents('0.1')).toBe(10);
    expect(parseUsdToCents('19.99')).toBe(1999);
  });
  it('rejects negatives, junk, extra decimals and absurd sizes', () => {
    for (const bad of ['', '-5', '1e3', '1.234', 'abc', '1,2,3x', '9999999999999']) expect(parseUsdToCents(bad)).toBeNull();
  });
});

describe('checkBudget', () => {
  const base = { budgetCents: 100000, perRequestCapCents: null, committedCents: 40000, approveCents: 50000, requestedCents: 60000 };
  it('approves within budget and reports what is left', () => {
    expect(checkBudget(base)).toEqual({ ok: true, remainingAfterCents: 10000 });
  });
  it('accepts an exact fit', () => {
    expect(checkBudget({ ...base, approveCents: 60000 })).toEqual({ ok: true, remainingAfterCents: 0 });
  });
  it('refuses when no budget exists (no default budget)', () => {
    expect(checkBudget({ ...base, budgetCents: null })).toEqual({ ok: false, reason: 'budget_not_set' });
  });
  it('refuses over budget by one cent', () => {
    expect(checkBudget({ ...base, approveCents: 60001, requestedCents: 70000 })).toEqual({ ok: false, reason: 'over_budget', remainingCents: 60000 });
  });
  it('enforces the per-request cap before the budget', () => {
    expect(checkBudget({ ...base, perRequestCapCents: 20000 })).toEqual({ ok: false, reason: 'over_request_cap' });
  });
  it('refuses zero, negative, fractional and above-requested amounts', () => {
    for (const a of [0, -1, 1.5, 60001]) expect(checkBudget({ ...base, approveCents: a })).toEqual({ ok: false, reason: 'invalid_amount' });
  });
});

describe('committed budget', () => {
  it('counts approved for live states and verified for verified/reimbursed', () => {
    expect(committedCents(req({ status: 'approved', approved_cents: 500 }))).toBe(500);
    expect(committedCents(req({ status: 'proof_submitted', approved_cents: 500 }))).toBe(500);
    expect(committedCents(req({ status: 'verified', approved_cents: 500, verified_cents: 300 }))).toBe(300);
    expect(committedCents(req({ status: 'reimbursed', approved_cents: 500, verified_cents: 300 }))).toBe(300);
  });
  it('releases rejected, withdrawn, cancelled and submitted requests', () => {
    for (const status of ['submitted', 'rejected', 'withdrawn', 'cancelled'] as MdfStatus[]) {
      expect(committedCents(req({ status, approved_cents: 500 }))).toBe(0);
    }
  });
  it('maxVerifiable is min(approved, actual) and never negative', () => {
    expect(maxVerifiable({ approved_cents: 500, actual_cost_cents: 300 })).toBe(300);
    expect(maxVerifiable({ approved_cents: 200, actual_cost_cents: 300 })).toBe(200);
    expect(maxVerifiable({ approved_cents: null, actual_cost_cents: 300 })).toBe(0);
  });
});

describe('validateSubmission', () => {
  const ok = {
    activity_type: 'webinar', title: 'Spring webinar', description: 'A webinar for HVAC owners about missed calls.',
    planned_start: '2026-12-01', planned_end: '2026-12-02', estimated_cost: '1000', requested: '500',
  };
  it('accepts a valid draft', () => {
    expect(validateSubmission(ok, '2026-11-25')).toEqual({});
  });
  it('flags every bad field', () => {
    const e = validateSubmission({ ...ok, activity_type: 'x', title: 'ab', description: 'short', planned_start: '2026-11-24', planned_end: '2026-11-20', estimated_cost: '0', requested: 'x' }, '2026-11-25');
    expect(Object.keys(e).sort()).toEqual(['activity_type', 'description', 'estimated_cost', 'planned_end', 'planned_start', 'requested', 'title']);
  });
  it('refuses a request above the estimated cost', () => {
    expect(validateSubmission({ ...ok, requested: '1000.01' }, '2026-11-25').requested).toMatch(/exceed/);
  });
  it('allows starting today but not yesterday', () => {
    expect(validateSubmission({ ...ok, planned_start: '2026-11-25', planned_end: '2026-11-25' }, '2026-11-25')).toEqual({});
    expect(validateSubmission({ ...ok, planned_start: '2026-11-24' }, '2026-11-25').planned_start).toBeDefined();
  });
});

describe('validateProof', () => {
  const ok = { summary: 'Ran the webinar with 40 live attendees.', urls: ['https://example.com/recording'], actual_cost: '420.00' };
  it('accepts valid proof, including a zero cost', () => {
    expect(validateProof(ok)).toEqual({});
    expect(validateProof({ ...ok, actual_cost: '0' })).toEqual({});
  });
  it('rejects http links, javascript links, empty list and more than 10', () => {
    expect(validateProof({ ...ok, urls: ['http://example.com/x'] }).urls).toBeDefined();
    expect(validateProof({ ...ok, urls: ['javascript:alert(1)'] }).urls).toBeDefined();
    expect(validateProof({ ...ok, urls: ['  '] }).urls).toBeDefined();
    expect(validateProof({ ...ok, urls: Array.from({ length: 11 }, (_, i) => `https://example.com/${i}`) }).urls).toBeDefined();
  });
  it('rejects a short summary and a missing cost', () => {
    const e = validateProof({ summary: 'too short', urls: ok.urls, actual_cost: '' });
    expect(Object.keys(e).sort()).toEqual(['actual_cost', 'summary']);
  });
});

describe('normalizeRequest / summarize / errors', () => {
  it('parses a row and coerces numeric strings (bigint over the wire)', () => {
    const r = normalizeRequest({ ...req(), requested_cents: '50000', estimated_cost_cents: 100000 });
    expect(r?.requested_cents).toBe(50000);
  });
  it('drops rows with an unknown status or type', () => {
    expect(normalizeRequest({ ...req(), status: 'weird' })).toBeNull();
    expect(normalizeRequest({ ...req(), activity_type: 'weird' })).toBeNull();
    expect(normalizeRequest(null)).toBeNull();
    expect(normalizeRequest('x')).toBeNull();
  });
  it('summarises a quarter', () => {
    const s = summarize([
      req({ id: 'a', status: 'submitted' }),
      req({ id: 'b', status: 'approved', approved_cents: 500 }),
      req({ id: 'c', status: 'proof_submitted', approved_cents: 500 }),
      req({ id: 'd', status: 'verified', approved_cents: 500, verified_cents: 400 }),
      req({ id: 'e', status: 'reimbursed', approved_cents: 500, verified_cents: 300 }),
      req({ id: 'f', status: 'rejected' }),
    ]);
    expect(s).toEqual({ count: 6, open: 4, committedCents: 1700, reimbursedCents: 300, needsDecision: 1, needsProofReview: 1, toPay: 1 });
  });
  it('maps known database errors and hides unknown ones', () => {
    expect(mdfErrorMessage(new Error('two_person_rule'))).toMatch(/submitted/);
    expect(mdfErrorMessage(new Error('over_budget'))).toMatch(/budget/);
    expect(mdfErrorMessage(new Error('relation "x" does not exist'))).toBe('Something went wrong. Nothing was changed.');
    expect(mdfErrorMessage('boom')).toBe('Something went wrong. Nothing was changed.');
  });
});
