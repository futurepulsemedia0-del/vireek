// @vitest-environment node
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  BUILTIN_PROFILES, EXPORT_SOURCES, PART_SOURCES, buildCsv, buildExport, buildPdfModel, centsToDecimal, exportFileName, neutralizeCell,
  partsTotalCents, profilesFor, sha256Hex, toCsv, validateProfile, warrantyStatusAtFailure,
  type ClaimLike, type ExportProfile, type PacketLike,
} from './warrantyManufacturerExport';

const claim: ClaimLike = {
  id: '11111111-2222-3333-4444-555555555555', status: 'ready', customer_name: 'Ana Pérez', customer_phone: '+15551234567',
  property_address: '12 Oak St, Austin, TX', manufacturer: 'Acme Heating', distributor: 'North Supply', model_number: 'AC-100',
  serial_number: 'SN-0001', part_description: 'Blower motor', failure_description: null, install_date: '2024-05-01',
  failure_date: '2026-06-10', warranty_expires_at: '2029-05-01', claim_deadline: '2026-09-10', part_cost_cents: 15000,
  labor_cost_cents: 20000, claimed_amount_cents: 35000, rma_number: null, claim_number: 'C-77', submitted_at: null,
};
const packet: PacketLike = {
  unit: { manufacturer: 'Acme Heating', model_number: 'AC-100', serial_number: 'SN-0001', install_date: '2024-05-01', warranty_expires_at: '2029-05-01', registration: { registered: true } },
  job: { id: 'j1', completed_at: '2026-06-11T15:00:00Z', service_type: 'repair' },
  failure_notes: { text: 'Motor seized, bearing failure', source: 'job_outcome' },
  parts: [
    { name: 'Blower motor', part_number: 'BM-9', quantity: 1, unit_cost_cents: 12000 },
    { name: 'Capacitor, 45/5 "dual"', part_number: null, quantity: 2, unit_cost_cents: 1500 },
  ],
  labor: { hours: 2.5, entries: 1, source: 'approved_timesheets' },
  photos: [{ id: 'p1', kind: null, caption: null, file_name: null, taken_at: null }],
};

describe('formatting helpers', () => {
  it('centsToDecimal is locale-free and exact', () => {
    expect(centsToDecimal(0)).toBe('0.00');
    expect(centsToDecimal(5)).toBe('0.05');
    expect(centsToDecimal(123456)).toBe('1234.56');
    expect(centsToDecimal(-250)).toBe('-2.50');
    expect(centsToDecimal(null)).toBe('');
    expect(centsToDecimal(Number.NaN)).toBe('');
  });
  it('warrantyStatusAtFailure compares ISO dates and stays empty when unknown', () => {
    expect(warrantyStatusAtFailure('2026-06-10', '2029-05-01')).toBe('In warranty at failure');
    expect(warrantyStatusAtFailure('2030-01-01', '2029-05-01')).toBe('Failure after warranty expiry');
    expect(warrantyStatusAtFailure(null, '2029-05-01')).toBe('');
  });
  it('partsTotalCents sums known lines and falls back to the claim figure otherwise', () => {
    expect(partsTotalCents(packet.parts, 1)).toBe(15000);
    expect(partsTotalCents([{ name: 'x', part_number: null, quantity: 1, unit_cost_cents: null as unknown as number }], 777)).toBe(777);
    expect(partsTotalCents([], null)).toBeNull();
  });
});

describe('CSV safety', () => {
  it('neutralises formula-looking text but leaves plain numbers alone', () => {
    expect(neutralizeCell('=HYPERLINK("http://x")')).toBe(`'=HYPERLINK("http://x")`);
    expect(neutralizeCell('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(neutralizeCell('+15551234567')).toBe("'+15551234567");
    expect(neutralizeCell('-2.50')).toBe('-2.50');
    expect(neutralizeCell('12.30')).toBe('12.30');
    expect(neutralizeCell('normal')).toBe('normal');
  });
  it('quotes delimiters, quotes and newlines (RFC 4180) and ends lines with CRLF', () => {
    const csv = toCsv(['a', 'b'], [['x,y', 'say "hi"'], ['line1\nline2', 'ok']]);
    expect(csv).toBe('a,b\r\n"x,y","say ""hi"""\r\n"line1\nline2",ok\r\n');
  });
  it('honours delimiter and BOM options', () => {
    const csv = toCsv(['a', 'b'], [['1;2', '3']], { delimiter: ';', bom: true });
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv.includes('"1;2";3')).toBe(true);
  });
  it('neutralises user-defined headers too', () => {
    expect(toCsv(['=cmd'], [['x']]).startsWith("'=cmd")).toBe(true);
  });
});

describe('building exports from the claim packet', () => {
  const claimCsv = BUILTIN_PROFILES.find((p) => p.key === 'generic_csv_claim')!;
  const partsCsv = BUILTIN_PROFILES.find((p) => p.key === 'generic_csv_parts')!;

  it('one row per claim, values come from the packet first, then the claim row', () => {
    const b = buildExport(claimCsv, claim, packet);
    expect(b.rows).toHaveLength(1);
    const get = (h: string) => b.rows[0]![b.headers.indexOf(h)];
    expect(get('Failure description')).toBe('Motor seized, bearing failure');
    expect(get('Parts total')).toBe('150.00');
    expect(get('Labor hours')).toBe('2.5');
    expect(get('Unit registered')).toBe('Yes');
    expect(get('Warranty status at failure')).toBe('In warranty at failure');
    expect(get('Claim number')).toBe('C-77');
    expect(b.missing).toHaveLength(0);
  });
  it('one row per part with exact line totals', () => {
    const b = buildExport(partsCsv, claim, packet);
    expect(b.rows).toHaveLength(2);
    expect(b.rows[1]![b.headers.indexOf('Line total')]).toBe('30.00');
    expect(b.rows[1]![b.headers.indexOf('Part description')]).toBe('Capacitor, 45/5 "dual"');
  });
  it('still emits one row when the job used no parts, and reports the missing required cells', () => {
    const b = buildExport(partsCsv, claim, { ...packet, parts: [] });
    expect(b.rows).toHaveLength(1);
    expect(b.missing.map((m) => m.source).sort()).toEqual(['part_name', 'part_quantity']);
  });
  it('never invents data: absent facts stay empty and are reported as missing', () => {
    const bare: ClaimLike = { ...claim, serial_number: null, install_date: null };
    const b = buildExport(claimCsv, bare, { ...packet, unit: { ...packet.unit, serial_number: null, install_date: null } });
    expect(b.missing.map((m) => m.source).sort()).toEqual(['install_date', 'serial_number']);
  });
  it('works without a packet (claim row only) and marks registration unknown, not "No"', () => {
    const b = buildExport(claimCsv, claim, null);
    expect(b.rows[0]![b.headers.indexOf('Unit registered')]).toBe('');
    expect(b.rows[0]![b.headers.indexOf('Failure description')]).toBe('');
  });
  it('buildCsv output starts with a BOM for the generic profile and parses back to the same row count', () => {
    const { csv } = buildCsv(partsCsv, claim, packet);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv.trimEnd().split('\r\n')).toHaveLength(3);
  });
  it('PDF model separates claim fields from part rows', () => {
    const m = buildPdfModel(BUILTIN_PROFILES.find((p) => p.key === 'generic_pdf')!, claim, packet);
    expect(m.fields.length > 0).toBe(true);
    expect(m.partHeaders).toEqual([]); // generic_pdf lists no part columns
    const custom: ExportProfile = { ...partsCsv, key: 'x_pdf', format: 'pdf', builtin: false, specReference: 'Acme form 12' };
    const mm = buildPdfModel(custom, claim, packet);
    expect(mm.parts).toHaveLength(2);
    expect(mm.fields.some((f) => f.label === 'Manufacturer')).toBe(true);
  });
});

describe('validateProfile', () => {
  const ok: ExportProfile = {
    key: 'acme_csv', label: 'Acme claim CSV', format: 'csv', layout: 'claim', delimiter: ',', includeBom: true,
    columns: [{ header: 'Serial', source: 'serial_number', required: true }], manufacturerMatch: ['acme heating'],
    specReference: 'Acme Warranty Claim Form rev C', builtin: false,
  };
  it('accepts a well-formed custom profile', () => expect(validateProfile(ok)).toEqual([]));
  it('accepts every built-in profile', () => {
    for (const p of BUILTIN_PROFILES) expect(validateProfile(p)).toEqual([]);
  });
  it('requires a spec reference for custom profiles (no invented formats)', () => {
    expect(validateProfile({ ...ok, specReference: null }).length).toBe(1);
    expect(validateProfile({ ...ok, specReference: 'abc' }).length).toBe(1);
  });
  it('rejects unknown sources, duplicate headers, part columns in claim layout, bad keys and oversize lists', () => {
    expect(validateProfile({ ...ok, columns: [{ header: 'x', source: 'password' as never }] }).join()).toContain('unknown source');
    expect(validateProfile({ ...ok, columns: [{ header: 'A', source: 'serial_number' }, { header: 'a', source: 'model_number' }] }).join()).toContain('duplicate');
    expect(validateProfile({ ...ok, columns: [{ header: 'P', source: 'part_number' }] }).join()).toContain('part_lines');
    expect(validateProfile({ ...ok, key: 'Bad Key' }).join()).toContain('key');
    expect(validateProfile({ ...ok, columns: Array.from({ length: 61 }, (_, i) => ({ header: `h${i}`, source: 'serial_number' as const })) }).join()).toContain('columns');
    expect(validateProfile({ ...ok, delimiter: '|' as never }).join()).toContain('delimiter');
  });
});

describe('profile selection and file names', () => {
  const custom: ExportProfile[] = [
    { key: 'acme_csv', label: 'Acme', format: 'csv', layout: 'claim', delimiter: ',', includeBom: true, columns: [{ header: 'S', source: 'serial_number' }], manufacturerMatch: ['acme heating'], specReference: 'Acme form rev C', builtin: false },
    { key: 'mine', label: 'Mine', format: 'csv', layout: 'claim', delimiter: ',', includeBom: true, columns: [{ header: 'S', source: 'serial_number' }], manufacturerMatch: [], specReference: 'Internal sheet', builtin: false },
  ];
  it('puts the matching manufacturer profile first, case-insensitively, then generic ones, then built-ins', () => {
    expect(profilesFor('ACME Heating ', custom).map((p) => p.key)).toEqual(['acme_csv', 'mine', 'generic_csv_claim', 'generic_csv_parts', 'generic_pdf']);
  });
  it('hides other manufacturers\' profiles', () => {
    expect(profilesFor('Other Co', custom).map((p) => p.key)).toEqual(['mine', 'generic_csv_claim', 'generic_csv_parts', 'generic_pdf']);
    expect(profilesFor(null, custom).map((p) => p.key)).toEqual(['mine', 'generic_csv_claim', 'generic_csv_parts', 'generic_pdf']);
  });
  it('file names are safe and stable', () => {
    expect(exportFileName({ key: 'acme_csv', format: 'csv' }, { id: claim.id, claim_number: 'C/77 ../x', serial_number: null, manufacturer: 'Acme Heating & Co.' }))
      .toBe('warranty-claim-acme-heating-co-c-77-x-acme_csv.csv');
    expect(exportFileName({ key: 'g', format: 'pdf' }, { id: claim.id, claim_number: null, serial_number: null, manufacturer: null })).toBe('warranty-claim-11111111-g.pdf');
  });
  it('sha256 matches the known vector', async () => {
    expect(await sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
});

describe('contract with the database allow-list', () => {
  const sql = readFileSync(resolve(__dirname, '../../supabase/migrations/20290312000100_warranty_manufacturer_exports.sql'), 'utf8');
  const listIn = (start: string): string[] => {
    const i = sql.indexOf(start);
    const body = sql.slice(i, sql.indexOf('])', i));
    return [...body.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]!);
  };
  it('EXPORT_SOURCES equals the SQL source allow-list', () => {
    const fromSql = listIn("<> ALL (ARRAY[").filter((s) => s !== 'source');
    expect([...fromSql].sort()).toEqual([...EXPORT_SOURCES].sort());
  });
  it('PART_SOURCES equals the SQL part-only list', () => {
    const fromSql = listIn("= ANY (ARRAY['part_number'");
    expect([...fromSql].sort()).toEqual([...PART_SOURCES].sort());
  });
});
