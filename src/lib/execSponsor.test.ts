import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  EXEC_SPONSOR_CADENCE_DAYS,
  parseExecSponsor,
  parseExecSponsors,
  reminderRows,
  sortByUrgency,
  sponsorStatus,
  statusText,
  validateSponsorInput,
} from './execSponsor';

const NOW = new Date('2026-06-15T12:00:00Z');
const DAY = 86_400_000;
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const iso = (offsetDays: number) => new Date(NOW.getTime() + offsetDays * DAY).toISOString();

function raw(n: number, dueInDays: number, over: Record<string, unknown> = {}) {
  return {
    account_id: uuid(n),
    company_name: `Acme ${n}`,
    sponsor_name: 'Pat Doe',
    sponsor_role: 'Chief Customer Officer',
    last_touch_at: null,
    assigned_at: iso(-100),
    next_due_at: iso(dueInDays),
    ...over,
  };
}

describe('sponsorStatus', () => {
  it('is overdue when the due date has passed, counting whole days', () => {
    expect(sponsorStatus(iso(-3), NOW)).toEqual({ status: 'overdue', days: -3 });
  });
  it('reports at least 1 day overdue even a few hours after the due time', () => {
    expect(sponsorStatus(new Date(NOW.getTime() - 3_600_000).toISOString(), NOW)).toEqual({ status: 'overdue', days: -1 });
  });
  it('is due_soon within 14 days (inclusive) and ok after that', () => {
    expect(sponsorStatus(iso(14), NOW).status).toBe('due_soon');
    expect(sponsorStatus(iso(15), NOW).status).toBe('ok');
  });
  it('is due today when under a day away', () => {
    const s = sponsorStatus(new Date(NOW.getTime() + 3_600_000).toISOString(), NOW);
    expect(s).toEqual({ status: 'due_soon', days: 0 });
    expect(statusText(s)).toBe('Touchpoint due today');
  });
  it('treats an unparseable date as ok instead of crashing', () => {
    expect(sponsorStatus('nope', NOW).status).toBe('ok');
  });
});

describe('statusText', () => {
  it('phrases each state', () => {
    expect(statusText({ status: 'overdue', days: -5 })).toBe('Touchpoint overdue by 5d');
    expect(statusText({ status: 'due_soon', days: 7 })).toBe('Touchpoint due in 7d');
    expect(statusText({ status: 'ok', days: 40 })).toBe('Next touchpoint in 40d');
  });
});

describe('parseExecSponsor(s)', () => {
  it('parses a valid row and falls back to email for the label', () => {
    const s = parseExecSponsor(raw(1, 10, { company_name: null, email: 'a@b.co' }));
    expect(s?.accountLabel).toBe('a@b.co');
    expect(s?.lastTouchAt).toBeNull();
  });
  it('rejects rows with a bad id, missing sponsor or invalid dates', () => {
    expect(parseExecSponsor(raw(1, 10, { account_id: 'x' }))).toBeNull();
    expect(parseExecSponsor(raw(1, 10, { sponsor_name: '  ' }))).toBeNull();
    expect(parseExecSponsor(raw(1, 10, { next_due_at: 'bad' }))).toBeNull();
    expect(parseExecSponsor(null)).toBeNull();
  });
  it('drops malformed rows from a list and tolerates a non-array payload', () => {
    expect(parseExecSponsors({ sponsors: [raw(1, 1), { bogus: true }] })).toHaveLength(1);
    expect(parseExecSponsors({ sponsors: 'nope' })).toEqual([]);
    expect(parseExecSponsors(null)).toEqual([]);
  });
});

describe('sortByUrgency / reminderRows', () => {
  const rows = ['ok-far', 'overdue-small', 'overdue-big', 'soon'].map((label, i) =>
    parseExecSponsor(raw(i + 1, [60, -2, -20, 5][i], { company_name: label })),
  ) as NonNullable<ReturnType<typeof parseExecSponsor>>[];

  it('puts the most overdue first, then due soon, then ok', () => {
    expect(sortByUrgency(rows, NOW).map((r) => r.accountLabel)).toEqual(['overdue-big', 'overdue-small', 'soon', 'ok-far']);
  });
  it('does not mutate its input', () => {
    const before = rows.map((r) => r.accountLabel);
    sortByUrgency(rows, NOW);
    expect(rows.map((r) => r.accountLabel)).toEqual(before);
  });
  it('reminders exclude accounts that are comfortably ok', () => {
    expect(reminderRows(rows, NOW).map((r) => r.accountLabel)).toEqual(['overdue-big', 'overdue-small', 'soon']);
  });
});

describe('validateSponsorInput', () => {
  it('trims and collapses whitespace', () => {
    expect(validateSponsorInput({ name: '  Pat   Doe ', role: ' CEO ' })).toEqual({ ok: true, name: 'Pat Doe', role: 'CEO' });
  });
  it('requires both fields and enforces the length caps', () => {
    expect(validateSponsorInput({ name: ' ', role: 'CEO' })).toEqual({ ok: false, error: 'name_required' });
    expect(validateSponsorInput({ name: 'Pat', role: '' })).toEqual({ ok: false, error: 'role_required' });
    expect(validateSponsorInput({ name: 'a'.repeat(121), role: 'CEO' })).toEqual({ ok: false, error: 'name_too_long' });
    expect(validateSponsorInput({ name: 'Pat', role: 'a'.repeat(121) })).toEqual({ ok: false, error: 'role_too_long' });
  });
});

describe('migration stays in sync with the client', () => {
  const sql = readFileSync(join(process.cwd(), 'supabase/migrations/20290315000000_exec_sponsor.sql'), 'utf8');

  it('uses the same cadence number', () => {
    const m = sql.match(/_exec_sponsor_cadence_days\(\)\s*RETURNS integer[\s\S]*?SELECT\s+(\d+)/);
    expect(m && Number(m[1])).toBe(EXEC_SPONSOR_CADENCE_DAYS);
  });
  it('keeps the table staff-only: RLS on, no policies, privileges revoked', () => {
    expect(sql).toMatch(/ALTER TABLE public\.staff_account_sponsors ENABLE ROW LEVEL SECURITY/);
    expect(sql).toMatch(/REVOKE ALL ON public\.staff_account_sponsors FROM PUBLIC, anon, authenticated/);
    expect(sql).not.toMatch(/CREATE POLICY/);
  });
  it('checks is_vireek_staff in every staff_* function and never grants to anon', () => {
    const fns = sql.split('CREATE OR REPLACE FUNCTION').slice(1).filter((b) => /^\s*public\.staff_/.test(b));
    expect(fns).toHaveLength(5);
    for (const f of fns) expect(f).toMatch(/is_vireek_staff\(auth\.uid\(\)\)/);
    expect(sql).not.toMatch(/GRANT[^;]*TO[^;]*anon/);
  });
});
