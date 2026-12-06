// @vitest-environment node
import { describe, it, expect } from 'vitest';
import {
  EXPORT_EXCLUDE_PATTERNS, ExportTooLargeError, MAX_ROWS_PER_TABLE, SECRET_COLUMN_PATTERN,
  buildExportArchive, buildZip, crc32, csvCell, toCsv,
} from './dsarExport.ts';

const OWNER = '11111111-1111-4111-8111-111111111111';
const at = new Date('2027-01-15T10:20:30.000Z');

// Minimal ZIP reader used only to prove the writer's output is a valid archive.
function readZip(buf: Uint8Array): Map<string, Uint8Array> {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const eocd = buf.length - 22;
  expect(dv.getUint32(eocd, true)).toBe(0x06054b50);
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const out = new Map<string, Uint8Array>();
  for (let i = 0; i < count; i++) {
    expect(dv.getUint32(p, true)).toBe(0x02014b50);
    const crc = dv.getUint32(p + 16, true);
    const size = dv.getUint32(p + 24, true);
    const nameLen = dv.getUint16(p + 28, true);
    const lho = dv.getUint32(p + 42, true);
    const name = new TextDecoder().decode(buf.subarray(p + 46, p + 46 + nameLen));
    expect(dv.getUint32(lho, true)).toBe(0x04034b50);
    const lNameLen = dv.getUint16(lho + 26, true);
    const start = lho + 30 + lNameLen;
    const data = buf.subarray(start, start + size);
    expect(crc32(data)).toBe(crc);
    out.set(name, data);
    p += 46 + nameLen;
  }
  return out;
}

describe('csvCell / toCsv', () => {
  it('quotes commas, quotes and newlines', () => {
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('l1\nl2')).toBe('"l1\nl2"');
    expect(csvCell(null)).toBe('');
    expect(csvCell(undefined)).toBe('');
    expect(csvCell(42)).toBe('42');
    expect(csvCell(false)).toBe('false');
    expect(csvCell({ a: 1 })).toBe('"{""a"":1}"');
  });

  it('neutralises spreadsheet formula injection', () => {
    for (const evil of ['=HYPERLINK("http://x")', '+1+1', '-2+3', '@SUM(A1)', '\tcmd', '\rcmd']) {
      const cell = csvCell(evil);
      expect(cell.replace(/^"/, '').startsWith("'")).toBe(true);
    }
    expect(csvCell('safe=value')).toBe('safe=value');
    expect(csvCell(-5)).toBe('-5'); // real numbers stay numbers
  });

  it('builds a header from the union of keys, CRLF lines, BOM', () => {
    const csv = toCsv([{ a: 1 }, { a: 2, b: 'x' }]);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv.slice(1)).toBe('a,b\r\n1,\r\n2,x\r\n');
  });

  it('emits just a header for no rows', () => {
    expect(toCsv([])).toBe('\uFEFF\r\n');
  });
});

describe('crc32 / buildZip', () => {
  it('matches the well-known check value', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });

  it('round-trips files, including UTF-8 content', () => {
    const files = [{ name: 'a.txt', data: new TextEncoder().encode('héllo') }, { name: 'data/b.json', data: new Uint8Array([1, 2, 3]) }];
    const out = readZip(buildZip(files, at));
    expect([...out.keys()]).toEqual(['a.txt', 'data/b.json']);
    expect(new TextDecoder().decode(out.get('a.txt'))).toBe('héllo');
    expect([...out.get('data/b.json')!]).toEqual([1, 2, 3]);
  });

  it('handles an empty file', () => {
    expect(readZip(buildZip([{ name: 'empty', data: new Uint8Array() }], at)).get('empty')!.length).toBe(0);
  });

  it('rejects traversal, absolute paths, duplicates and odd names', () => {
    const d = new Uint8Array(1);
    for (const name of ['../x', '/x', 'a/../b', 'a b', 'x'.repeat(121), '']) {
      expect(() => buildZip([{ name, data: d }], at)).toThrow();
    }
    expect(() => buildZip([{ name: 'a', data: d }, { name: 'a', data: d }], at)).toThrow();
    expect(() => buildZip([], at)).toThrow();
  });

  it('survives dates before 1980', () => {
    expect(() => buildZip([{ name: 'a', data: new Uint8Array(1) }], new Date('1970-01-01T00:00:00Z'))).not.toThrow();
  });
});

describe('buildExportArchive', () => {
  const base = { reference: 'DSR-ABC', generatedAt: at, ownerId: OWNER, excludedTables: ['integration_secrets'], sealedItems: 0 };

  it('writes README, manifest and both formats for every table, deterministically', async () => {
    const input = {
      ...base,
      tables: [
        { name: 'leads', rows: [{ id: 'l1', name: '=cmd', email: 'a@b.co' }], redactedColumns: [] },
        { name: 'profiles', rows: [{ id: OWNER, full_name: 'Jane' }], redactedColumns: ['inbound_email_token'] },
      ],
    };
    const a = await buildExportArchive(input);
    const b = await buildExportArchive({ ...input, tables: [...input.tables].reverse() });
    expect(a.sha256).toBe(b.sha256); // order of input does not matter
    const files = readZip(a.bytes);
    expect([...files.keys()].sort()).toEqual(['README.txt', 'data/leads.csv', 'data/leads.json', 'data/profiles.csv', 'data/profiles.json', 'manifest.json']);
    const manifest = JSON.parse(new TextDecoder().decode(files.get('manifest.json')));
    expect(manifest).toMatchObject({ format: 'vireek-dsar-access/1', reference: 'DSR-ABC', account_id: OWNER, excluded_tables: ['integration_secrets'], not_included: [] });
    expect(manifest.tables.map((t: { name: string }) => t.name)).toEqual(['leads', 'profiles']);
    expect(manifest.tables[1].redacted_columns).toEqual(['inbound_email_token']);
    expect(a.rowCount).toBe(2);
    expect(a.tableCount).toBe(2);
    expect(JSON.parse(new TextDecoder().decode(files.get('data/leads.json')))[0].name).toBe('=cmd'); // JSON keeps the exact value
    expect(new TextDecoder().decode(files.get('data/leads.csv'))).toContain("'=cmd");
  });

  it('records the checksum of each JSON file', async () => {
    const r = await buildExportArchive({ ...base, tables: [{ name: 'leads', rows: [{ id: 'x' }], redactedColumns: [] }] });
    const files = readZip(r.bytes);
    const manifest = JSON.parse(new TextDecoder().decode(files.get('manifest.json')));
    const digest = await crypto.subtle.digest('SHA-256', files.get('data/leads.json')! as BufferSource);
    expect(manifest.tables[0].sha256).toBe([...new Uint8Array(digest)].map((x) => x.toString(16).padStart(2, '0')).join(''));
  });

  it('reports sealed items instead of hiding them', async () => {
    const r = await buildExportArchive({ ...base, sealedItems: 3, tables: [{ name: 'leads', rows: [], redactedColumns: [] }] });
    expect((r.manifest.not_included as Array<{ count: number }>)[0].count).toBe(3);
  });

  it('refuses to truncate: too many rows is an error', async () => {
    const rows = Array.from({ length: MAX_ROWS_PER_TABLE + 1 }, (_, i) => ({ id: i }));
    await expect(buildExportArchive({ ...base, tables: [{ name: 'leads', rows, redactedColumns: [] }] })).rejects.toBeInstanceOf(ExportTooLargeError);
  });

  it('refuses unsafe table names', async () => {
    await expect(buildExportArchive({ ...base, tables: [{ name: '../etc', rows: [], redactedColumns: [] }] })).rejects.toThrow();
    await expect(buildExportArchive({ ...base, tables: [{ name: 'A b', rows: [], redactedColumns: [] }] })).rejects.toThrow();
  });
});

describe('secret handling constants', () => {
  const re = new RegExp(SECRET_COLUMN_PATTERN, 'i');
  it('flags credential-looking names and leaves ordinary ones', () => {
    for (const n of ['api_key', 'access_token', 'inbound_email_token', 'password', 'client_secret', 'private_key', 'signing_secret', 'wrapped_dek', 'ciphertext', 'webhook_hmac']) {
      expect(re.test(n)).toBe(true);
    }
    for (const n of ['full_name', 'email', 'phone', 'address', 'created_at', 'notes']) expect(re.test(n)).toBe(false);
  });
  it('reuses the tenant-export exclusion rules (single source)', () => {
    expect(EXPORT_EXCLUDE_PATTERNS.length).toBeGreaterThanOrEqual(3);
    const any = (t: string) => EXPORT_EXCLUDE_PATTERNS.some((p) => new RegExp(p, 'i').test(t));
    expect(any('tenant_encryption_keys')).toBe(true);
    expect(any('some_rate_limit')).toBe(true);
    expect(any('customers')).toBe(false);
  });
});
