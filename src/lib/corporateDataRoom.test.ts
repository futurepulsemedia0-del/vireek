import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  addLink, draftFromItem, evidenceCount, groupByCategory, isOverdue, looksLikeSecret, safeFileName,
  scoreCorporateDataRoom, statusBlocker, storagePath, validateDraft, validateFile, validateLink,
  type CorporateItem,
} from './corporateDataRoom';

const TODAY = '2026-11-26';
let n = 0;
const item = (over: Partial<CorporateItem> = {}): CorporateItem => ({
  id: `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`,
  item_key: `k${n}`,
  category: 'financial',
  title: `Item ${n}`,
  hint: null,
  weight: 2,
  status: 'not_started',
  owner_role: null,
  due_on: null,
  reviewed_on: null,
  file_links: [],
  private_files: [],
  note: null,
  is_custom: false,
  updated_at: '2026-11-01T00:00:00Z',
  ...over,
});
const link = { label: 'Audit PDF', url: 'https://example.com/a.pdf' };

describe('scoreCorporateDataRoom', () => {
  it('is null (not 0) when there are no items or every item is not applicable', () => {
    expect(scoreCorporateDataRoom([], TODAY).score).toBeNull();
    const r = scoreCorporateDataRoom([item({ status: 'not_applicable', note: 'n/a' })], TODAY);
    expect(r.score).toBeNull();
    expect(r.band).toBeNull();
    expect(r.notApplicable).toBe(1);
  });

  it('uses the valuation.ts credit table: ready 1, in progress 0.4, not started 0, weights respected', () => {
    const items = [
      item({ weight: 3, status: 'ready', file_links: [link] }),
      item({ weight: 1, status: 'in_progress' }),
      item({ weight: 2, status: 'not_started' }),
    ];
    // earned 3 + 0.4 = 3.4 of 6 => 56.67 => 57
    expect(scoreCorporateDataRoom(items, TODAY).score).toBe(57);
  });

  it('excludes not-applicable items from the denominator', () => {
    const items = [item({ status: 'ready', file_links: [link] }), item({ status: 'not_applicable', note: 'x' })];
    expect(scoreCorporateDataRoom(items, TODAY).score).toBe(100);
  });

  it('reports counts, totals and per-category scores that add up', () => {
    const items = [
      item({ category: 'tax', status: 'ready', file_links: [link] }),
      item({ category: 'tax', status: 'not_started' }),
      item({ category: 'legal', status: 'in_progress' }),
    ];
    const r = scoreCorporateDataRoom(items, TODAY);
    expect(r.total).toBe(3);
    expect(r.ready + r.inProgress + r.notStarted + r.notApplicable).toBe(3);
    expect(r.categories.find((c) => c.category === 'tax')?.score).toBe(50);
    expect(r.categories.find((c) => c.category === 'legal')?.score).toBe(40);
    expect(r.categories.find((c) => c.category === 'people')?.score).toBeNull();
    expect(r.categories.reduce((s, c) => s + c.total, 0)).toBe(r.total);
  });

  it('ignores an unknown category from a newer server instead of throwing', () => {
    const odd = item({ category: 'mystery' as unknown as CorporateItem['category'] });
    expect(() => scoreCorporateDataRoom([odd], TODAY)).not.toThrow();
    expect(scoreCorporateDataRoom([odd], TODAY).total).toBe(0);
  });

  it('maps the score to the valuation.ts bands', () => {
    const ready = [item({ status: 'ready', file_links: [link] })];
    expect(scoreCorporateDataRoom(ready, TODAY).band).toBe('ready');
    expect(scoreCorporateDataRoom([item()], TODAY).band).toBe('not_ready');
  });

  it('lists only open, past-due items as overdue, oldest first', () => {
    const items = [
      item({ due_on: '2026-11-20' }),
      item({ due_on: '2026-11-01', status: 'in_progress' }),
      item({ due_on: '2026-11-26' }), // due today is not overdue
      item({ due_on: '2026-10-01', status: 'ready', file_links: [link] }),
      item({ due_on: '2026-10-01', status: 'not_applicable', note: 'x' }),
    ];
    const r = scoreCorporateDataRoom(items, TODAY);
    expect(r.overdue.map((i) => i.due_on)).toEqual(['2026-11-01', '2026-11-20']);
    expect(isOverdue(items[2], TODAY)).toBe(false);
  });
});

describe('status rules mirror the SQL constraints', () => {
  it('ready needs evidence: a link or a private file', () => {
    expect(statusBlocker('ready', { file_links: [], private_files: [], note: null })).toBe('needs_evidence');
    expect(statusBlocker('ready', { file_links: [link], private_files: [], note: null })).toBeNull();
    const f = { path: 'items/x/1-a.pdf', name: 'a.pdf', size_bytes: 10, mime: 'application/pdf' };
    expect(statusBlocker('ready', { file_links: [], private_files: [f], note: null })).toBeNull();
  });
  it('not applicable needs a written reason', () => {
    expect(statusBlocker('not_applicable', { file_links: [], private_files: [], note: '  ' })).toBe('needs_reason');
    expect(statusBlocker('not_applicable', { file_links: [], private_files: [], note: 'No leases.' })).toBeNull();
  });
  it('in progress and not started never need anything', () => {
    expect(statusBlocker('in_progress', { file_links: [], private_files: [], note: null })).toBeNull();
    expect(statusBlocker('not_started', { file_links: [], private_files: [], note: null })).toBeNull();
  });
});

describe('validateDraft', () => {
  it('builds a trimmed patch with nulls for empty fields', () => {
    const i = item({ file_links: [link] });
    const r = validateDraft({ status: 'ready', ownerRole: '  Head of Finance ', dueOn: '', note: '' }, i);
    expect(r).toEqual({ ok: true, patch: { status: 'ready', owner_role: 'Head of Finance', due_on: null, note: null } });
  });
  it('rejects ready without evidence, N/A without reason, bad dates, long and key-like notes', () => {
    const i = item();
    const d = draftFromItem(i);
    expect(validateDraft({ ...d, status: 'ready' }, i)).toMatchObject({ ok: false, errors: { status: 'needs_evidence' } });
    expect(validateDraft({ ...d, status: 'not_applicable' }, i)).toMatchObject({ ok: false, errors: { status: 'needs_reason' } });
    expect(validateDraft({ ...d, dueOn: '2019-12-31' }, i)).toMatchObject({ ok: false, errors: { dueOn: 'dueOn' } });
    expect(validateDraft({ ...d, dueOn: '2026-13-45' }, i)).toMatchObject({ ok: false, errors: { dueOn: 'dueOn' } });
    expect(validateDraft({ ...d, note: 'x'.repeat(1001) }, i)).toMatchObject({ ok: false, errors: { note: 'note' } });
    expect(validateDraft({ ...d, note: '-----BEGIN RSA PRIVATE KEY-----' }, i)).toMatchObject({ ok: false, errors: { note: 'secret' } });
    expect(validateDraft({ ...d, ownerRole: 'r'.repeat(121) }, i)).toMatchObject({ ok: false, errors: { ownerRole: 'ownerRole' } });
  });
});

describe('links', () => {
  it('accepts https URLs and docs/ paths', () => {
    expect(validateLink({ label: 'a', url: 'https://example.com/x' }).ok).toBe(true);
    expect(validateLink({ label: 'a', url: 'docs/legal/policy.md' }).ok).toBe(true);
  });
  it('rejects http, credentials in the URL, traversal, secret-looking queries and empty labels', () => {
    expect(validateLink({ label: 'a', url: 'http://example.com' })).toEqual({ ok: false, error: 'url' });
    expect(validateLink({ label: 'a', url: 'https://user:pw@example.com' })).toEqual({ ok: false, error: 'url' });
    expect(validateLink({ label: 'a', url: 'docs/../secrets.md' })).toEqual({ ok: false, error: 'url' });
    expect(validateLink({ label: 'a', url: 'https://example.com/f?token=abc' })).toEqual({ ok: false, error: 'secret' });
    expect(validateLink({ label: ' ', url: 'https://example.com' })).toEqual({ ok: false, error: 'label' });
    expect(validateLink({ label: 'a', url: 'javascript:alert(1)' })).toEqual({ ok: false, error: 'url' });
  });
  it('blocks duplicates and more than 20 pieces of evidence', () => {
    expect(addLink([link], link)).toEqual({ ok: false, error: 'duplicate' });
    const many = Array.from({ length: 20 }, (_, k) => ({ label: 'l', url: `https://example.com/${k}` }));
    expect(addLink(many, link)).toEqual({ ok: false, error: 'limit' });
    expect(addLink([], link)).toEqual({ ok: true, links: [link] });
  });
  it('counts links and files together', () => {
    expect(evidenceCount({ file_links: [link], private_files: [{ path: 'p', name: 'n', size_bytes: 1, mime: 'text/plain' }] })).toBe(2);
  });
});

describe('files', () => {
  it('checks size, type, emptiness and the evidence limit', () => {
    expect(validateFile({ size: 1000, type: 'application/pdf' }, 0)).toBeNull();
    expect(validateFile({ size: 26_214_401, type: 'application/pdf' }, 0)).toBe('size');
    expect(validateFile({ size: 10, type: 'application/x-msdownload' }, 0)).toBe('type');
    expect(validateFile({ size: 0, type: 'application/pdf' }, 0)).toBe('empty');
    expect(validateFile({ size: 10, type: 'application/pdf' }, 20)).toBe('limit');
  });
  it('produces storage paths the server pattern accepts, even for hostile names', () => {
    const id = '123e4567-e89b-42d3-a456-426614174000';
    const re = /^items\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[A-Za-z0-9._-]{1,120}$/;
    for (const name of ['report.pdf', '../../etc/passwd', 'Bilan général 2025.xlsx', '日本語.pdf', '....', 'a'.repeat(400) + '.pdf', '']) {
      const p = storagePath(id, 1_700_000_000_000, name);
      expect(p).toMatch(re);
      expect(p).not.toContain('..');
    }
    expect(safeFileName('')).toBe('file');
  });
});

describe('looksLikeSecret', () => {
  it('flags key material and ignores normal text', () => {
    expect(looksLikeSecret('sk_live_abc123')).toBe(true);
    expect(looksLikeSecret('AKIAABCDEFGHIJKLMNOP')).toBe(true);
    expect(looksLikeSecret('The audit letter is in the folder.')).toBe(false);
  });
});

describe('groupByCategory', () => {
  it('orders by the valuation.ts category order and drops empty categories', () => {
    const g = groupByCategory([item({ category: 'assets' }), item({ category: 'financial', title: 'B' }), item({ category: 'financial', title: 'A' })]);
    expect(g.map((x) => x.category)).toEqual(['financial', 'assets']);
    expect(g[0].items.map((i) => i.title)).toEqual(['A', 'B']);
  });
});

// Static checks of the migration text (the SQL itself is NOT executed by this test).
describe('migration 20290314000001_corporate_data_room.sql (static)', () => {
  const sql = readFileSync('supabase/migrations/20290314000001_corporate_data_room.sql', 'utf8');
  it('enables RLS, revokes anon/authenticated, and has staff-only policies', () => {
    expect(sql).toMatch(/ALTER TABLE public\.corporate_data_room_items ENABLE ROW LEVEL SECURITY/);
    expect(sql).toMatch(/REVOKE ALL ON TABLE public\.corporate_data_room_items FROM PUBLIC, anon, authenticated/);
    expect(sql).not.toMatch(/GRANT[^;]*DELETE[^;]*corporate_data_room_items/i);
    expect(sql).not.toMatch(/ON public\.corporate_data_room_items\s+FOR (DELETE|ALL)/);
    for (const policy of ['corporate_dr_staff_select', 'corporate_dr_staff_insert', 'corporate_dr_staff_update']) {
      expect(sql).toContain(`CREATE POLICY ${policy}`);
    }
    expect(sql.match(/is_vireek_staff\(\(select auth\.uid\(\)\)\)/g)?.length).toBeGreaterThanOrEqual(7);
  });
  it('creates a PRIVATE bucket and forces it private on re-run', () => {
    expect(sql).toMatch(/'corporate-data-room', 'corporate-data-room', false/);
    expect(sql).toMatch(/ON CONFLICT \(id\) DO UPDATE SET public = false/);
    expect(sql).not.toMatch(/FOR UPDATE TO authenticated\s+USING \(bucket_id = 'corporate-data-room'/);
  });
  it('is idempotent: every CREATE is guarded or OR REPLACE, every policy is dropped first', () => {
    expect(sql).not.toMatch(/CREATE TABLE (?!IF NOT EXISTS)/);
    expect(sql).not.toMatch(/CREATE INDEX (?!IF NOT EXISTS)/);
    const creates = sql.match(/CREATE POLICY (\w+)/g) ?? [];
    for (const c of creates) {
      const name = c.replace('CREATE POLICY ', '');
      expect(sql).toContain(`DROP POLICY IF EXISTS ${name}`);
    }
    expect(sql).toMatch(/ON CONFLICT \(item_key\) DO NOTHING/);
  });
});
