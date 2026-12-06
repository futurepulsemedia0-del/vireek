// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { CORRECTABLE_FIELDS, findCorrectableField, mapDsarDbError, normalizeCorrectionValue, validateCorrectionInput } from './dsarCorrection.ts';

const ROOT = resolve(__dirname, '..', '..', '..', '..');
const sql = readFileSync(resolve(ROOT, 'supabase/migrations/20290312000100_dsar_access_correct.sql'), 'utf8');

const ok = {
  requestId: '00000000-0000-4000-8000-00000000d00b',
  table: 'customers', rowId: '00000000-0000-4000-8000-00000000c001', column: 'email',
  value: ' New@Acme.TEST ', idempotencyKey: '11111111-1111-4111-8111-111111111111',
};

describe('allow-list stays in step with the database seed', () => {
  it('has exactly the rows the migration seeds', () => {
    const seed = [...sql.matchAll(/\('([a-z_]+)',\s*'([a-z_]+)',\s*'(id|user_id)',\s*'(text|email|phone)',\s*(\d+)\)/g)]
      .map((m) => ({ table: m[1], column: m[2], ownerColumn: m[3], kind: m[4], maxLength: Number(m[5]) }));
    const key = (f: { table: string; column: string }) => `${f.table}.${f.column}`;
    expect(seed.map(key).sort()).toEqual(CORRECTABLE_FIELDS.map(key).sort());
    for (const f of CORRECTABLE_FIELDS) expect(seed.find((s) => key(s) === key(f))).toEqual({ ...f });
  });

  it('never allows identity, billing or auth columns', () => {
    for (const bad of ['email', 'plan', 'stripe_customer_id', 'is_staff', 'role', 'inbound_email_token', 'id', 'user_id']) {
      expect(findCorrectableField('profiles', bad)).toBeNull();
    }
    expect(findCorrectableField('auth.users', 'email')).toBeNull();
  });
});

describe('validateCorrectionInput', () => {
  it('accepts and normalises a valid request', () => {
    const r = validateCorrectionInput(ok);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.value).toBe('new@acme.test');
  });
  it('rejects non-UUID ids', () => {
    for (const k of ['requestId', 'rowId', 'idempotencyKey']) {
      const r = validateCorrectionInput({ ...ok, [k]: 'nope' });
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.code).toBe('validation');
    }
  });
  it('rejects fields outside the allow-list, including injection attempts', () => {
    for (const [table, column] of [['customers', 'portal_token'], ['profiles', 'email'], ['customers; drop table x', 'name'], ['customers', 'name"--']]) {
      const r = validateCorrectionInput({ ...ok, table, column });
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.code).toBe('field_not_correctable');
    }
  });
  it('rejects invalid values', () => {
    for (const value of ['', '   ', 'no-at-sign', 'a@b', 'x'.repeat(260) + '@a.co', 'new\n@a.co', 5, null]) {
      const r = validateCorrectionInput({ ...ok, value });
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.code).toBe('value_invalid');
    }
  });
  it('survives garbage input', () => {
    expect(validateCorrectionInput(null).ok).toBe(false);
    expect(validateCorrectionInput('x').ok).toBe(false);
    expect(validateCorrectionInput([]).ok).toBe(false);
  });
});

describe('normalizeCorrectionValue', () => {
  const name = findCorrectableField('customers', 'name')!;
  const phone = findCorrectableField('customers', 'phone')!;
  const email = findCorrectableField('customers', 'email')!;
  it('text: trims, limits length, refuses control characters', () => {
    expect(normalizeCorrectionValue(name, '  Jane  ')).toBe('Jane');
    expect(normalizeCorrectionValue(name, 'x'.repeat(201))).toBeNull();
    expect(normalizeCorrectionValue(name, 'a\tb')).toBeNull();
    expect(normalizeCorrectionValue(name, 'a\u0000b')).toBeNull();
    expect(normalizeCorrectionValue(name, 'Zoë Müller 山田')).toBe('Zoë Müller 山田');
  });
  it('phone: digits, 5 to 15 of them', () => {
    expect(normalizeCorrectionValue(phone, '+1 (555) 010-0100')).toBe('+1 (555) 010-0100');
    expect(normalizeCorrectionValue(phone, '1234')).toBeNull();
    expect(normalizeCorrectionValue(phone, '1'.repeat(16))).toBeNull();
    expect(normalizeCorrectionValue(phone, 'call me')).toBeNull();
  });
  it('email: lower-cases and checks shape', () => {
    expect(normalizeCorrectionValue(email, 'A@B.CO')).toBe('a@b.co');
    expect(normalizeCorrectionValue(email, 'a b@c.co')).toBeNull();
  });
});

describe('mapDsarDbError', () => {
  it('maps known database messages', () => {
    expect(mapDsarDbError('DSAR_NOT_ELIGIBLE').status).toBe(409);
    expect(mapDsarDbError('x DSAR_ROW_NOT_FOUND y').status).toBe(404);
    expect(mapDsarDbError('DSAR_VALUE_INVALID').code).toBe('value_invalid');
  });
  it('never echoes unknown messages', () => {
    const e = mapDsarDbError('relation "secret_table" does not exist');
    expect(e.status).toBe(500);
    expect(e.message).not.toContain('secret_table');
    expect(mapDsarDbError(undefined).status).toBe(500);
  });
});
