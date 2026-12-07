import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  addMonths, buildCapTable, completedMonths, containsPersonalId, emptyInstrumentDraft, holderKeyFrom, parseAmount, simulateRound,
  validateHolderDraft, validateInstrumentDraft, validatePoolReserved, vestedQuantity,
  type CapHolder, type CapInstrument, type CapTableSummary, type InstrumentDraft,
} from './capTable';

// All figures below are illustrative test inputs, not Vireek data.
const holder = (id: string, name = id): CapHolder => ({ id, holder_key: id, display_name: name, holder_kind: 'founder', status: 'active', note: null });
let n = 0;
const inst = (over: Partial<CapInstrument>): CapInstrument => ({
  id: `i${++n}`, holder_id: 'a', kind: 'common_shares', quantity: 1000, exercised_quantity: 0, strike_price: null, currency: 'USD',
  issued_on: '2024-01-01', vest_start_on: null, cliff_months: 0, vest_months: 0, vest_every_months: 1, status: 'active',
  approved_on: null, approval_ref: null, note: null, ...over,
});
const four = { cliff_months: 12, vest_months: 48, vest_every_months: 1, quantity: 4800, issued_on: '2024-01-15', vest_start_on: null };

describe('dates', () => {
  it('addMonths clamps to the end of a shorter month and crosses years', () => {
    expect(addMonths('2024-01-31', 1)).toBe('2024-02-29'); // leap year
    expect(addMonths('2023-01-31', 1)).toBe('2023-02-28');
    expect(addMonths('2024-02-29', 12)).toBe('2025-02-28');
    expect(addMonths('2024-11-30', 3)).toBe('2025-02-28');
    expect(addMonths('2024-12-15', 1)).toBe('2025-01-15');
    expect(addMonths('2024-03-15', -3)).toBe('2023-12-15');
  });
  it('completedMonths counts only fully elapsed months', () => {
    expect(completedMonths('2024-01-15', '2024-02-14')).toBe(0);
    expect(completedMonths('2024-01-15', '2024-02-15')).toBe(1);
    expect(completedMonths('2024-01-31', '2024-02-29')).toBe(1); // clamped anniversary
    expect(completedMonths('2024-01-31', '2024-02-28')).toBe(0);
    expect(completedMonths('2024-01-15', '2023-12-31')).toBe(0);
    expect(completedMonths('2024-01-15', '2028-01-15')).toBe(48);
  });
});

describe('vestedQuantity', () => {
  it('is zero before the start date and fully vested immediately when there is no schedule', () => {
    expect(vestedQuantity(four, '2024-01-14')).toBe(0);
    expect(vestedQuantity({ ...four, vest_months: 0, cliff_months: 0 }, '2024-01-15')).toBe(4800);
  });
  it('vests nothing before the cliff and the accrued amount on the cliff date', () => {
    expect(vestedQuantity(four, '2024-12-14')).toBe(0);
    expect(vestedQuantity(four, '2025-01-15')).toBe(1200); // 12/48
    expect(vestedQuantity(four, '2025-02-15')).toBe(1300); // +1 month
  });
  it('vests everything at and after the end', () => {
    expect(vestedQuantity(four, '2028-01-15')).toBe(4800);
    expect(vestedQuantity(four, '2040-01-01')).toBe(4800);
  });
  it('rounds down to whole units and never exceeds the quantity', () => {
    const odd = { ...four, quantity: 1001 };
    for (let m = 0; m <= 60; m += 1) {
      const v = vestedQuantity(odd, addMonths('2024-01-15', m));
      expect(Number.isInteger(v)).toBe(true);
      expect(v).toBeLessThanOrEqual(1001);
    }
    expect(vestedQuantity(odd, '2025-01-15')).toBe(250); // floor(1001*12/48)
  });
  it('is monotonic over time', () => {
    let prev = 0;
    for (let m = 0; m <= 60; m += 1) {
      const v = vestedQuantity({ ...four, quantity: 999_999 }, addMonths('2024-01-15', m));
      expect(v).toBeGreaterThanOrEqual(prev);
      prev = v;
    }
  });
  it('honours quarterly and annual vesting periods', () => {
    const q = { ...four, cliff_months: 0, vest_every_months: 3 };
    expect(vestedQuantity(q, '2024-03-15')).toBe(0); // only 2 months elapsed
    expect(vestedQuantity(q, '2024-04-15')).toBe(300);
    expect(vestedQuantity(q, '2024-06-15')).toBe(300); // between quarters
    expect(vestedQuantity(q, '2024-07-15')).toBe(600);
    const y = { ...four, cliff_months: 0, vest_every_months: 12 };
    expect(vestedQuantity(y, '2024-12-15')).toBe(0);
    expect(vestedQuantity(y, '2025-01-15')).toBe(1200);
  });
  it('gives at least the cliff amount when the cliff is not a multiple of the period', () => {
    const c = { ...four, cliff_months: 5, vest_every_months: 3, quantity: 4800 };
    expect(vestedQuantity(c, '2024-06-15')).toBe(500); // 5 months, not 3
    expect(vestedQuantity(c, '2024-07-15')).toBe(600);
  });
  it('uses vest_start_on when present and handles a leap-day start', () => {
    expect(vestedQuantity({ ...four, vest_start_on: '2024-02-29' }, '2025-02-27')).toBe(0);
    expect(vestedQuantity({ ...four, vest_start_on: '2024-02-29' }, '2025-02-28')).toBe(1200);
  });
  it('stays exact for very large grants', () => {
    const big = { ...four, quantity: 1_000_000_000_000, cliff_months: 0, vest_months: 240, vest_every_months: 1 };
    expect(vestedQuantity(big, '2034-01-15')).toBe(500_000_000_000);
    expect(vestedQuantity(big, '2044-01-15')).toBe(1_000_000_000_000);
  });
});

describe('buildCapTable', () => {
  const holders = [holder('a', 'Founder A'), holder('b', 'Founder B'), holder('e', 'Employee')];
  const settings = { option_pool_reserved: 1500 };
  const instruments = [
    inst({ holder_id: 'a', quantity: 6000 }),
    inst({ holder_id: 'b', quantity: 3000 }),
    inst({ holder_id: 'e', kind: 'option', quantity: 400, exercised_quantity: 100, strike_price: 1, cliff_months: 12, vest_months: 48, issued_on: '2024-01-01' }),
    inst({ holder_id: 'e', kind: 'rsu', quantity: 100, issued_on: '2024-01-01', vest_months: 4, vest_every_months: 1 }),
    inst({ holder_id: 'b', kind: 'option', quantity: 50, strike_price: 1, status: 'cancelled' }),
  ];
  const t = buildCapTable(holders, instruments, settings, '2026-01-01');

  it('counts exercised shares as outstanding and the rest as unexercised', () => {
    const e = t.rows.find((r) => r.holder.id === 'e')!;
    expect(e.exercised).toBe(100);
    expect(e.unexercised).toBe(300 + 100);
    expect(e.shares).toBe(0);
    expect(e.fullyDiluted).toBe(500);
  });
  it('splits vested and unvested for options and RSUs', () => {
    const e = t.rows.find((r) => r.holder.id === 'e')!;
    // option: 24 of 48 months => 200 vested of 400, 100 already exercised => 100 vested open; rsu fully vested (4 months)
    expect(e.vested).toBe(100 + 100 + 100);
    expect(e.vested + e.unvested).toBe(e.fullyDiluted);
  });
  it('draws the pool only from active/exercised options and RSUs, and reports the unallocated rest', () => {
    expect(t.poolUsed).toBe(500); // 400 option + 100 rsu; the cancelled 50 is back in the pool
    expect(t.poolUnallocated).toBe(1000);
  });
  it('fully diluted = outstanding + unexercised + unallocated pool, and holder percentages leave room for the pool', () => {
    expect(t.fullyDiluted).toBe(t.outstanding + t.unexercised + t.poolUnallocated);
    expect(t.fullyDiluted).toBe(6000 + 3000 + 100 + 400 + 1000);
    const pct = t.rows.reduce((s, r) => s + r.pct, 0) + t.poolUnallocated / t.fullyDiluted;
    expect(pct).toBeCloseTo(1, 10);
  });
  it('orders holders by fully diluted ownership', () => {
    expect(t.rows.map((r) => r.holder.id)).toEqual(['a', 'b', 'e']);
  });
  it('warns about a pool that is unset, over-allocated, or about instruments with no holder', () => {
    expect(buildCapTable(holders, instruments, { option_pool_reserved: 0 }, '2026-01-01').warnings).toContain('pool_not_set');
    expect(buildCapTable(holders, instruments, { option_pool_reserved: 100 }, '2026-01-01').warnings).toContain('pool_over_allocated');
    expect(buildCapTable(holders, [inst({ holder_id: 'ghost' })], settings, '2026-01-01').warnings).toContain('orphan_instruments');
    expect(buildCapTable([], [], settings, '2026-01-01').warnings).toContain('no_holders');
    expect(t.warnings).toEqual([]);
  });
  it('is safe on an empty table', () => {
    const e = buildCapTable([], [], { option_pool_reserved: 0 }, '2026-01-01');
    expect(e.fullyDiluted).toBe(0);
    expect(e.rows).toEqual([]);
  });
  it('keeps exercised shares when the remainder of an option is cancelled', () => {
    const c = buildCapTable([holder('a')], [inst({ kind: 'option', quantity: 100, exercised_quantity: 40, strike_price: 1, status: 'cancelled' })], { option_pool_reserved: 0 }, '2026-01-01');
    expect(c.outstanding).toBe(40);
    expect(c.unexercised).toBe(0);
  });
});

describe('simulateRound', () => {
  const table = (shares: number[], pool = 0, reserved = 0): CapTableSummary =>
    buildCapTable(shares.map((_, i) => holder(`h${i}`)), shares.map((q, i) => inst({ holder_id: `h${i}`, quantity: q })), { option_pool_reserved: reserved + pool }, '2026-01-01');

  it('prices a round with no pool top-up (hand-checked: 10M shares, 8M pre, 2M new => 0.80 and 20%)', () => {
    const r = simulateRound(table([6_000_000, 4_000_000]), { preMoney: 8_000_000, investment: 2_000_000, poolTargetPct: null });
    expect(r).toMatchObject({ ok: true, pricePerShare: 0.8, investorShares: 2_500_000, newPoolShares: 0, postRoundShares: 12_500_000 });
    if (r.ok) {
      expect(r.investorPct).toBeCloseTo(0.2, 12);
      expect(r.rows[0].pctAfter).toBeCloseTo(0.48, 12);
      expect(r.rows[0].deltaPoints).toBeCloseTo(-12, 10);
    }
  });
  it('tops the pool up to the target (hand-checked: 10% needs 1,428,572 new shares)', () => {
    const r = simulateRound(table([6_000_000, 4_000_000]), { preMoney: 8_000_000, investment: 2_000_000, poolTargetPct: 10 });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.newPoolShares).toBe(1_428_572);
      expect(r.poolPctAfter).toBeGreaterThanOrEqual(0.1 - 1e-12);
      expect(r.pricePerShare).toBeCloseTo(8_000_000 / 11_428_572, 10);
    }
  });
  it('adds no pool when the existing unallocated pool already meets the target', () => {
    const t = buildCapTable([holder('a')], [inst({ holder_id: 'a', quantity: 1_000_000 })], { option_pool_reserved: 500_000 }, '2026-01-01');
    const r = simulateRound(t, { preMoney: 4_000_000, investment: 1_000_000, poolTargetPct: 5 });
    expect(r).toMatchObject({ ok: true, newPoolShares: 0 });
  });
  it('holds every invariant over a grid of inputs', () => {
    const t = buildCapTable([holder('a'), holder('b'), holder('c')], [inst({ holder_id: 'a', quantity: 5_000_001 }), inst({ holder_id: 'b', quantity: 3_333_333 }), inst({ holder_id: 'c', quantity: 777 })], { option_pool_reserved: 123_457 }, '2026-01-01');
    let runs = 0;
    for (const pre of [1_000_000, 7_654_321, 40_000_000, 1e9]) {
      for (const inv of [50_000, 1_234_567, 10_000_000]) {
        for (const target of [null, 0, 5, 10, 15.5, 20]) {
          const r = simulateRound(t, { preMoney: pre, investment: inv, poolTargetPct: target });
          if (!r.ok) continue;
          runs += 1;
          // integers, and ownership adds up to exactly 1
          expect(Number.isInteger(r.newPoolShares) && Number.isInteger(r.investorShares) && Number.isInteger(r.postRoundShares)).toBe(true);
          expect(r.postRoundShares).toBe(r.existingFullyDiluted + r.newPoolShares + r.investorShares);
          const holders = r.rows.reduce((s, x) => s + x.pctAfter, 0);
          expect(holders + r.poolPctAfter + r.investorPct).toBeCloseTo(1, 10);
          // nobody gains share count or percentage; existing shares are untouched
          for (const row of r.rows) { expect(row.deltaPoints).toBeLessThanOrEqual(1e-12); expect(row.pctAfter).toBeLessThanOrEqual(row.pctBefore + 1e-15); }
          // investor never pays for more than they put in, and is within one share of it
          expect(r.investorShares * r.pricePerShare).toBeLessThanOrEqual(inv + 1e-6);
          expect((r.investorShares + 1) * r.pricePerShare).toBeGreaterThan(inv - 1e-6);
          // pool target met, and the pool never shrinks
          if (target !== null) expect(r.poolPctAfter).toBeGreaterThanOrEqual(target / 100 - 1e-12);
          expect(r.newPoolShares).toBeGreaterThanOrEqual(0);
          // price follows from pre-money over (existing + new pool)
          expect(r.pricePerShare * (r.existingFullyDiluted + r.newPoolShares)).toBeCloseTo(pre, 4);
        }
      }
    }
    expect(runs).toBeGreaterThan(40);
  });
  it('rejects nonsense and unreachable inputs instead of returning numbers', () => {
    const t = table([1_000_000]);
    const ok = { preMoney: 1_000_000, investment: 100_000, poolTargetPct: null };
    expect(simulateRound(t, { ...ok, preMoney: 0 })).toEqual({ ok: false, error: 'invalid_amount' });
    expect(simulateRound(t, { ...ok, investment: -1 })).toEqual({ ok: false, error: 'invalid_amount' });
    expect(simulateRound(t, { ...ok, preMoney: Number.NaN })).toEqual({ ok: false, error: 'invalid_amount' });
    expect(simulateRound(t, { ...ok, investment: Infinity })).toEqual({ ok: false, error: 'invalid_amount' });
    expect(simulateRound(t, { ...ok, poolTargetPct: 100 })).toEqual({ ok: false, error: 'invalid_pool_target' });
    expect(simulateRound(t, { ...ok, poolTargetPct: -1 })).toEqual({ ok: false, error: 'invalid_pool_target' });
    expect(simulateRound(t, { preMoney: 1_000_000, investment: 1_000_000, poolTargetPct: 60 })).toEqual({ ok: false, error: 'pool_target_unreachable' });
    expect(simulateRound(buildCapTable([], [], { option_pool_reserved: 0 }, '2026-01-01'), ok)).toEqual({ ok: false, error: 'no_existing_shares' });
    expect(simulateRound(t, { preMoney: 1e12, investment: 0.0001, poolTargetPct: null })).toEqual({ ok: false, error: 'investment_too_small' });
  });
});

describe('personal-data guard', () => {
  it('flags e-mail, SSN-like and long digit strings, and allows ordinary labels', () => {
    for (const bad of ['a@b.co', '123-45-6789', '123456789', '1234 5678 9', 'id 12.345.678.9']) expect(containsPersonalId(bad)).toBe(true);
    for (const ok of ['Founder A', 'Series seed lead', 'Minute 2025-07', 'Grant 2024/12']) expect(containsPersonalId(ok)).toBe(false);
  });
});

describe('validateHolderDraft', () => {
  it('accepts a label and trims it', () => {
    expect(validateHolderDraft({ displayName: '  Founder A ', holderKind: 'founder', note: '' })).toEqual({ ok: true, payload: { display_name: 'Founder A', holder_kind: 'founder', note: null } });
  });
  it('rejects empty, long, personal-id and bad-kind input', () => {
    expect(validateHolderDraft({ displayName: '', holderKind: 'founder', note: '' })).toMatchObject({ ok: false, errors: { displayName: 'displayName' } });
    expect(validateHolderDraft({ displayName: 'x'.repeat(121), holderKind: 'founder', note: '' })).toMatchObject({ ok: false });
    expect(validateHolderDraft({ displayName: 'jane@example.com', holderKind: 'founder', note: '' })).toMatchObject({ ok: false, errors: { displayName: 'personalId' } });
    expect(validateHolderDraft({ displayName: 'A', holderKind: '', note: '' })).toMatchObject({ ok: false, errors: { holderKind: 'holderKind' } });
    expect(validateHolderDraft({ displayName: 'A', holderKind: 'founder', note: 'SSN 123-45-6789' })).toMatchObject({ ok: false, errors: { note: 'personalId' } });
  });
  it('builds keys that satisfy the database pattern', () => {
    for (const name of ['Founder A', '日本語', '  ', 'x'.repeat(200), 'Élodie & Co.']) {
      const k = holderKeyFrom(name, 'AbC123');
      expect(k).toMatch(/^[a-z0-9][a-z0-9_-]{0,62}$/);
    }
  });
});

describe('validateInstrumentDraft', () => {
  const TODAY = '2026-11-26';
  const base = (over: Partial<InstrumentDraft> = {}): InstrumentDraft => ({
    ...emptyInstrumentDraft(), holderId: 'h1', kind: 'option', quantity: '10,000', strikePrice: '0.25', issuedOn: '2026-01-10',
    cliffMonths: '12', vestMonths: '48', vestEvery: '1', ...over,
  });
  it('builds a payload with numbers parsed', () => {
    expect(validateInstrumentDraft(base(), TODAY)).toEqual({
      ok: true,
      payload: {
        holder_id: 'h1', kind: 'option', quantity: 10000, strike_price: 0.25, currency: 'USD', issued_on: '2026-01-10', vest_start_on: null,
        cliff_months: 12, vest_months: 48, vest_every_months: 1, approved_on: null, approval_ref: null, note: null,
      },
    });
  });
  it('requires a strike price for options/warrants and forbids it for shares and RSUs', () => {
    expect(validateInstrumentDraft(base({ strikePrice: '' }), TODAY)).toMatchObject({ ok: false, errors: { strikePrice: 'strikePrice' } });
    expect(validateInstrumentDraft(base({ kind: 'common_shares', strikePrice: '1' }), TODAY)).toMatchObject({ ok: false, errors: { strikePrice: 'strikeNotAllowed' } });
    expect(validateInstrumentDraft(base({ kind: 'rsu', strikePrice: '' }), TODAY)).toMatchObject({ ok: true });
  });
  it('rejects bad quantities, dates, schedules and personal data', () => {
    for (const q of ['0', '-5', '1.5', 'abc', '', '1000000000001', '12345678901234']) expect(validateInstrumentDraft(base({ quantity: q }), TODAY)).toMatchObject({ ok: false, errors: { quantity: 'quantity' } });
    expect(validateInstrumentDraft(base({ issuedOn: '1999-12-31' }), TODAY)).toMatchObject({ ok: false, errors: { issuedOn: 'issuedOn' } });
    expect(validateInstrumentDraft(base({ issuedOn: '2026-02-30' }), TODAY)).toMatchObject({ ok: false, errors: { issuedOn: 'issuedOn' } });
    expect(validateInstrumentDraft(base({ issuedOn: '2026-12-01' }), TODAY)).toMatchObject({ ok: false, errors: { issuedOn: 'issuedFuture' } });
    expect(validateInstrumentDraft(base({ issuedOn: '2026-11-27' }), TODAY)).toMatchObject({ ok: true }); // +1 day tolerance like the database
    expect(validateInstrumentDraft(base({ cliffMonths: '60', vestMonths: '48' }), TODAY)).toMatchObject({ ok: false, errors: { cliffMonths: 'cliffTooLong' } });
    expect(validateInstrumentDraft(base({ vestMonths: '241' }), TODAY)).toMatchObject({ ok: false, errors: { vestMonths: 'vestMonths' } });
    expect(validateInstrumentDraft(base({ vestEvery: '5' }), TODAY)).toMatchObject({ ok: false, errors: { vestEvery: 'vestEvery' } });
    expect(validateInstrumentDraft(base({ currency: 'usd1' }), TODAY)).toMatchObject({ ok: false, errors: { currency: 'currency' } });
    expect(validateInstrumentDraft(base({ approvalRef: 'x@y.com' }), TODAY)).toMatchObject({ ok: false, errors: { approvalRef: 'personalId' } });
    expect(validateInstrumentDraft(base({ holderId: '' }), TODAY)).toMatchObject({ ok: false, errors: { holderId: 'holderId' } });
    expect(validateInstrumentDraft(base({ kind: '' }), TODAY)).toMatchObject({ ok: false, errors: { kind: 'kind' } });
  });
});

describe('number parsing', () => {
  it('parses plain amounts and refuses everything else', () => {
    expect(parseAmount('8,000,000')).toBe(8_000_000);
    expect(parseAmount('12.5')).toBe(12.5);
    for (const bad of ['', '-1', '1e6', 'abc', '1.1234567']) expect(Number.isNaN(parseAmount(bad))).toBe(true);
    expect(validatePoolReserved('1,500,000')).toEqual({ ok: true, value: 1_500_000 });
    expect(validatePoolReserved('-1')).toEqual({ ok: false });
  });
});

// Static checks of the migration text (the SQL itself is NOT executed by this test).
describe('migration 20290314000002_cap_table.sql (static)', () => {
  const sql = readFileSync('supabase/migrations/20290314000002_cap_table.sql', 'utf8');
  const code = sql.replace(/\/\*[\s\S]*?\*\//, '');
  it('enables RLS on every table and revokes anon/authenticated before granting', () => {
    for (const t of ['cap_table_access', 'cap_holders', 'cap_instruments', 'cap_settings', 'cap_table_audit_log']) {
      expect(code).toContain(`ALTER TABLE public.${t} ENABLE ROW LEVEL SECURITY`);
    }
    expect(code).toMatch(/REVOKE ALL ON TABLE public\.cap_holders, public\.cap_instruments, public\.cap_settings, public\.cap_table_audit_log\s+FROM PUBLIC, anon, authenticated/);
    expect(code).toMatch(/REVOKE ALL ON TABLE public\.cap_table_access FROM PUBLIC, anon, authenticated/);
  });
  it('requires the allowlist gate, not just staff, in every policy', () => {
    const policies = code.match(/CREATE POLICY[\s\S]*?;\n/g) ?? [];
    expect(policies.length).toBe(9); // holders 3, instruments 3, settings 2, audit 1
    for (const p of policies) {
      expect(p).toContain('(select public.cap_table_can_access())');
      expect(p).not.toMatch(/TO (anon|public)\b/i);
    }
    expect(code).toContain('FROM public.cap_table_access a WHERE a.user_id = auth.uid()');
  });
  it('has no policy on the allowlist, no DELETE privilege or policy anywhere, and no client write on the audit log', () => {
    expect(code).not.toMatch(/CREATE POLICY \w+ ON public\.cap_table_access/);
    expect(code).not.toMatch(/FOR (DELETE|ALL)/);
    expect(code).not.toMatch(/GRANT[^;]*\b(DELETE|ALL|TRUNCATE)\b[^;]*TO authenticated/);
    expect(code).toMatch(/GRANT SELECT ON TABLE public\.cap_table_audit_log TO authenticated/);
    expect(code).not.toMatch(/INSERT INTO public\.cap_table_access/);
  });
  it('makes the audit log append-only (row and truncate triggers) and logs column names only', () => {
    expect(code).toContain('BEFORE UPDATE OR DELETE ON public.cap_table_audit_log');
    expect(code).toContain('BEFORE TRUNCATE ON public.cap_table_audit_log');
    expect(code).toContain('changed_columns');
    expect(code).not.toMatch(/INSERT INTO public\.cap_table_audit_log[^;]*to_jsonb\(/);
  });
  it('is idempotent: guarded creates, dropped-then-created policies and triggers, conflict-safe seed', () => {
    expect(code).not.toMatch(/CREATE TABLE (?!IF NOT EXISTS)/);
    expect(code).not.toMatch(/CREATE (UNIQUE )?INDEX (?!IF NOT EXISTS)/);
    for (const m of code.matchAll(/CREATE POLICY (\w+) ON (public\.\w+)/g)) expect(code).toContain(`DROP POLICY IF EXISTS ${m[1]} ON ${m[2]}`);
    for (const m of code.matchAll(/CREATE TRIGGER (\w+) [\s\S]*? ON (public\.\w+)/g)) expect(code).toContain(`DROP TRIGGER IF EXISTS ${m[1]} ON ${m[2]}`);
    expect(code).toMatch(/INSERT INTO public\.cap_settings \(id\) VALUES \(true\) ON CONFLICT \(id\) DO NOTHING/);
  });
});
