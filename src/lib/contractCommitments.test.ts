import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  ATTENTION_RANK, COMMITMENT_STATUSES, COMPUTED_COLUMNS, CSV_COLUMNS, LIMITS, MAX_IMPORT_BYTES, MAX_IMPORT_ROWS, RENEWAL_ALERT_DAYS,
  attentionFor, commitmentsToCsv, contractKey, countNeedingAction, dayNumber, daysUntil, draftToPatch, emptyDraft, noticeDeadline,
  parseBool, parseImport, renewalAlertTier, sortByAttention, validateDraft, type CommitmentRow,
} from './contractCommitments';

const TODAY = '2027-03-10';
const row = (o: Partial<CommitmentRow> = {}): CommitmentRow => ({
  id: 'c1', customer_name: 'Acme Co', contract_ref: null, sla_summary: null, dpa_version: null, residency_region: null,
  renewal_date: null, notice_period_days: null, auto_renews: false, status: 'active', notes: null,
  created_at: '2027-01-01T00:00:00Z', updated_at: '2027-01-01T00:00:00Z', updated_by: null, ...o,
});

describe('dates', () => {
  it('parses strict dates only', () => {
    expect(dayNumber('2027-03-10')).not.toBeNull();
    expect(dayNumber('2027-02-30')).toBeNull();
    expect(dayNumber('2027-3-1')).toBeNull();
    expect(dayNumber('0050-01-01')).toBeNull();
    expect(dayNumber('')).toBeNull();
    expect(dayNumber(null)).toBeNull();
  });
  it('counts days across a leap day and a year end', () => {
    expect(daysUntil('2028-03-01', '2028-02-28')).toBe(2);
    expect(daysUntil('2027-01-01', '2026-12-31')).toBe(1);
    expect(daysUntil('2027-03-09', TODAY)).toBe(-1);
    expect(daysUntil(null, TODAY)).toBeNull();
  });
  it('computes the notice deadline', () => {
    expect(noticeDeadline('2027-06-30', 90)).toBe('2027-04-01');
    expect(noticeDeadline('2027-06-30', 0)).toBe('2027-06-30');
    expect(noticeDeadline('2027-03-01', 60)).toBe('2026-12-31');
    expect(noticeDeadline(null, 30)).toBeNull();
    expect(noticeDeadline('2027-06-30', null)).toBeNull();
    expect(noticeDeadline('2027-06-30', -1)).toBeNull();
    expect(noticeDeadline('2027-06-30', 1.5)).toBeNull();
  });
});

describe('renewal alert tiers (90/60/30)', () => {
  it('uses the smallest tier that covers the days left', () => {
    expect(RENEWAL_ALERT_DAYS).toEqual([90, 60, 30]);
    expect(renewalAlertTier(91)).toBeNull();
    expect(renewalAlertTier(90)).toBe(90);
    expect(renewalAlertTier(61)).toBe(90);
    expect(renewalAlertTier(60)).toBe(60);
    expect(renewalAlertTier(31)).toBe(60);
    expect(renewalAlertTier(30)).toBe(30);
    expect(renewalAlertTier(1)).toBe(30);
    expect(renewalAlertTier(0)).toBe(30);
  });
  it('gives no tier once the renewal date has passed or when unknown', () => {
    expect(renewalAlertTier(-1)).toBeNull();
    expect(renewalAlertTier(null)).toBeNull();
    expect(renewalAlertTier(Number.NaN)).toBeNull();
  });
});

describe('attentionFor', () => {
  const at = (renewal: string | null, notice: number | null = null, status: CommitmentRow['status'] = 'active') =>
    attentionFor({ status, renewal_date: renewal, notice_period_days: notice }, TODAY);

  it('flags a passed renewal date as lapsed', () => expect(at('2027-03-09').level).toBe('lapsed'));
  it('treats renewal today as renewing within 30 days, not lapsed', () => expect(at(TODAY).level).toBe('renews_30'));
  it('flags a passed notice deadline while the renewal is still ahead', () => {
    // renewal 2027-04-10 minus 60 days = 2027-02-09, already past
    const a = at('2027-04-10', 60);
    expect(a.level).toBe('notice_passed');
    expect(a.noticeBy).toBe('2027-02-09');
    expect(a.daysLeft).toBe(31);
  });
  it('does not flag notice when the deadline is today', () => {
    // renewal 2027-04-20 minus 41 days = 2027-03-10 = today: still time to give notice
    expect(at('2027-04-20', 41).level).toBe('renews_60');
    expect(at('2027-04-20', 42).level).toBe('notice_passed');
  });
  it('maps days left to 30/60/90 and ok', () => {
    expect(at('2027-04-09').level).toBe('renews_30');
    expect(at('2027-05-09').level).toBe('renews_60');
    expect(at('2027-06-08').level).toBe('renews_90');
    expect(at('2027-06-09').level).toBe('ok');
  });
  it('handles missing dates and inactive contracts', () => {
    expect(at(null).level).toBe('no_date');
    expect(at('2027-03-01', 30, 'terminated').level).toBe('inactive');
    expect(at('2027-03-01', 30, 'expired').level).toBe('inactive');
  });
});

describe('sorting and counting', () => {
  const rows = [
    row({ id: 'ok', customer_name: 'Zed', renewal_date: '2028-01-01' }),
    row({ id: 'r60', customer_name: 'B', renewal_date: '2027-05-01' }),
    row({ id: 'lapsed', customer_name: 'A', renewal_date: '2027-01-01' }),
    row({ id: 'r30b', customer_name: 'Y', renewal_date: '2027-04-05' }),
    row({ id: 'r30a', customer_name: 'X', renewal_date: '2027-03-20' }),
    row({ id: 'none', customer_name: 'N' }),
    row({ id: 'gone', customer_name: 'G', status: 'terminated', renewal_date: '2027-03-11' }),
  ];
  it('orders most urgent first without mutating the input', () => {
    const copy = [...rows];
    expect(sortByAttention(rows, TODAY).map((r) => r.id)).toEqual(['lapsed', 'r30a', 'r30b', 'r60', 'none', 'ok', 'gone']);
    expect(rows).toEqual(copy);
  });
  it('counts only the rows that need action', () => expect(countNeedingAction(rows, TODAY)).toBe(4));
  it('ranks every attention level', () => expect(new Set(Object.values(ATTENTION_RANK)).size).toBe(8));
});

describe('validateDraft / draftToPatch', () => {
  const good = { ...emptyDraft(), customer_name: 'Acme Co' };
  it('accepts the smallest valid draft', () => expect(validateDraft(good)).toEqual({}));
  it('requires a customer name of the right length', () => {
    expect(validateDraft({ ...good, customer_name: '   ' }).customer_name).toBe('customer_required');
    expect(validateDraft({ ...good, customer_name: 'A' }).customer_name).toBe('customer_length');
    expect(validateDraft({ ...good, customer_name: 'x'.repeat(161) }).customer_name).toBe('customer_length');
    expect(validateDraft({ ...good, customer_name: 'x'.repeat(160) })).toEqual({});
  });
  it('checks text limits', () => {
    expect(validateDraft({ ...good, sla_summary: 'x'.repeat(LIMITS.sla_summary.max + 1) }).sla_summary).toBe('too_long');
    expect(validateDraft({ ...good, notes: 'x'.repeat(LIMITS.notes.max) })).toEqual({});
  });
  it('checks dates, notice period, status and yes/no', () => {
    expect(validateDraft({ ...good, renewal_date: '2027-02-30' }).renewal_date).toBe('bad_date');
    expect(validateDraft({ ...good, renewal_date: '10/03/2027' }).renewal_date).toBe('bad_date');
    expect(validateDraft({ ...good, notice_period_days: '-1' }).notice_period_days).toBe('bad_notice');
    expect(validateDraft({ ...good, notice_period_days: '731' }).notice_period_days).toBe('bad_notice');
    expect(validateDraft({ ...good, notice_period_days: '30.5' }).notice_period_days).toBe('bad_notice');
    expect(validateDraft({ ...good, notice_period_days: '730' })).toEqual({});
    expect(validateDraft({ ...good, notice_period_days: '0' })).toEqual({});
    expect(validateDraft({ ...good, status: 'paused' }).status).toBe('bad_status');
    expect(validateDraft({ ...good, auto_renews: 'maybe' }).auto_renews).toBe('bad_bool');
  });
  it('parses yes/no words', () => {
    expect(parseBool('')).toBe(false);
    expect(parseBool(' YES ')).toBe(true);
    expect(parseBool('0')).toBe(false);
    expect(parseBool('x')).toBeNull();
  });
  it('turns blanks into null and trims', () => {
    expect(draftToPatch({ ...good, customer_name: ' Acme Co ', renewal_date: '2027-06-30', notice_period_days: '90', auto_renews: 'yes', dpa_version: ' v2 ' })).toEqual({
      customer_name: 'Acme Co', contract_ref: null, sla_summary: null, dpa_version: 'v2', residency_region: null,
      renewal_date: '2027-06-30', notice_period_days: 90, auto_renews: true, status: 'active', notes: null,
    });
  });
  it('keeps notice period 0 as 0, not null', () => expect(draftToPatch({ ...good, notice_period_days: '0' }).notice_period_days).toBe(0));
});

describe('contractKey', () => {
  it('ignores case and surrounding spaces, and treats a missing ref like an empty one', () => {
    expect(contractKey(' ACME co ', null)).toBe(contractKey('acme co', ''));
    expect(contractKey('Acme', 'MSA-1')).not.toBe(contractKey('Acme', 'MSA-2'));
  });
});

describe('parseImport', () => {
  const head = CSV_COLUMNS.join(',');
  it('reads a valid file, in any column order, with a BOM and CRLF', () => {
    const csv = '\uFEFFRenewal_Date,customer_name,auto_renews\r\n2027-06-30,Acme Co,yes\r\n,"Beta, Inc.",\r\n';
    const r = parseImport(csv);
    expect(r.errors).toEqual([]);
    expect(r.total).toBe(2);
    expect(r.rows[0]).toMatchObject({ customer_name: 'Acme Co', renewal_date: '2027-06-30', auto_renews: true, status: 'active' });
    expect(r.rows[1]).toMatchObject({ customer_name: 'Beta, Inc.', renewal_date: null, auto_renews: false });
  });
  it('rejects an unknown column, a missing customer_name and a repeated column', () => {
    expect(parseImport('customer,renewal_date\nA,2027-01-01').errors.map((e) => e.field)).toContain('header');
    expect(parseImport('renewal_date\n2027-01-01').errors[0].message).toMatch(/customer_name column is required/);
    expect(parseImport('customer_name,Customer_Name\nA,B').errors.some((e) => /more than once/.test(e.message))).toBe(true);
  });
  it('accepts the computed export columns and ignores them', () => {
    expect(COMPUTED_COLUMNS).toEqual(['notice_deadline', 'days_to_renewal']);
    const r = parseImport('customer_name,notice_deadline,days_to_renewal\nAcme Co,2027-01-01,5');
    expect(r.errors).toEqual([]);
    expect(Object.keys(r.rows[0])).not.toContain('notice_deadline');
  });
  it('rejects empty files and header-only files', () => {
    expect(parseImport('').errors[0].message).toMatch(/empty/i);
    expect(parseImport(head).errors[0].message).toMatch(/no data rows/i);
  });
  it('reports every bad row with its number and imports nothing', () => {
    const r = parseImport('customer_name,renewal_date,notice_period_days,status\nA,2027-01-01,5,active\nBeta,2027-13-01,x,gone\n');
    expect(r.rows).toEqual([]);
    expect(r.errors.filter((e) => e.row === 2).map((e) => e.field).sort()).toEqual(['notice_period_days', 'renewal_date', 'status']);
    expect(r.errors.filter((e) => e.row === 1).map((e) => e.field)).toEqual(['customer_name']); // "A" is only 1 character
  });
  it('rejects duplicate customer + contract_ref within the file, case-insensitively', () => {
    const r = parseImport('customer_name,contract_ref\nAcme Co,MSA\nACME CO,msa\nAcme Co,SOW\n');
    expect(r.rows).toEqual([]);
    expect(r.errors).toHaveLength(1);
    expect(r.errors[0]).toMatchObject({ row: 2 });
    expect(r.errors[0].message).toMatch(/row 1/);
  });
  it('enforces the row and size limits', () => {
    const many = `customer_name\n${Array.from({ length: MAX_IMPORT_ROWS + 1 }, (_, i) => `Customer ${i}`).join('\n')}`;
    expect(parseImport(many).errors[0].message).toMatch(/At most 500 rows/);
    const exactly = `customer_name\n${Array.from({ length: MAX_IMPORT_ROWS }, (_, i) => `Customer ${i}`).join('\n')}`;
    expect(parseImport(exactly).rows).toHaveLength(MAX_IMPORT_ROWS);
    expect(parseImport('x'.repeat(MAX_IMPORT_BYTES + 1)).errors[0].message).toMatch(/larger than/);
  });
  it('does not evaluate formulas: cells are plain text until export', () => {
    const r = parseImport('customer_name,notes\nAcme Co,"=HYPERLINK(""http://x"")"\n');
    expect(r.rows[0].notes).toBe('=HYPERLINK("http://x")');
  });
});

describe('commitmentsToCsv', () => {
  it('writes the import columns plus the computed ones, most urgent first, and neutralises formulas', () => {
    const csv = commitmentsToCsv([
      row({ id: 'a', customer_name: '=cmd|calc', renewal_date: '2027-04-01', notice_period_days: 10, auto_renews: true }),
      row({ id: 'b', customer_name: 'Late', renewal_date: '2027-01-01' }),
    ], TODAY);
    const lines = csv.replace(/^\uFEFF/, '').trim().split('\r\n');
    expect(lines[0]).toBe([...CSV_COLUMNS, 'notice_deadline', 'days_to_renewal'].join(','));
    expect(lines[1].startsWith('Late,')).toBe(true);
    expect(lines[2]).toContain("'=cmd|calc");
    expect(lines[2]).toContain(',yes,');
    expect(lines[2].endsWith('2027-03-22,22')).toBe(true);
  });
  it('round-trips through the importer', () => {
    const csv = commitmentsToCsv([row({ customer_name: 'Acme, "Co"', renewal_date: '2027-06-30', notice_period_days: 90, dpa_version: 'v2' })], TODAY);
    const r = parseImport(csv);
    expect(r.errors).toEqual([]);
    expect(r.rows[0]).toMatchObject({ customer_name: 'Acme, "Co"', renewal_date: '2027-06-30', notice_period_days: 90, dpa_version: 'v2' });
  });
});

describe('schema sync: docs/registers/commitments.schema.json <-> module <-> migration', () => {
  const doc = JSON.parse(readFileSync(join(process.cwd(), 'docs/registers/commitments.schema.json'), 'utf8'));
  const sql = readFileSync(join(process.cwd(), doc.migration), 'utf8');

  it('lists the same fields as the CSV columns', () => expect(doc.fields.map((f: { name: string }) => f.name)).toEqual([...CSV_COLUMNS]));
  it('lists the same CSV columns, limits and alert days', () => {
    expect(doc.csv.columns).toEqual([...CSV_COLUMNS]);
    expect(doc.csv.computed_columns_ignored_on_import).toEqual([...COMPUTED_COLUMNS]);
    expect(doc.csv.max_rows).toBe(MAX_IMPORT_ROWS);
    expect(doc.csv.max_bytes).toBe(MAX_IMPORT_BYTES);
    expect(doc.renewal_alerts.days_before_renewal_date).toEqual([...RENEWAL_ALERT_DAYS]);
    expect(doc.enums.status).toEqual([...COMMITMENT_STATUSES]);
  });
  it('uses the same length limits as the module', () => {
    for (const f of doc.fields as { name: keyof typeof LIMITS; min?: number; max?: number }[]) {
      const lim = LIMITS[f.name] as { min?: number; max?: number } | undefined;
      if (!lim) continue;
      if (f.max !== undefined) expect(lim.max, f.name).toBe(f.max);
      if (f.min !== undefined) expect(lim.min, f.name).toBe(f.min);
    }
  });
  it('matches the table in the migration', () => {
    expect(sql).toContain(`CREATE TABLE IF NOT EXISTS ${doc.table}`);
    for (const f of doc.fields as { name: string }[]) expect(sql, f.name).toMatch(new RegExp(`^\\s+${f.name}\\s`, 'm'));
    expect(sql).toContain(`status IN ('active', 'expired', 'terminated')`);
    expect(sql).toMatch(/threshold_days IN \(90, 60, 30\)/);
    expect(sql).toMatch(/jsonb_array_length\(p_rows\) > 500/);
  });
});
