// Periodic access review (ACC-03): pure logic, reminder e-mail helper, static guards on the migration, locale parity.
// Run: node --experimental-strip-types --no-warnings --test scripts/compliance/access-review.test.mjs
// These do NOT execute SQL. The SQL behaviour is covered by supabase/tests/database/periodic_access_review.test.sql (pgTAP).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const lib = await import('../../src/lib/compliance/accessReview.ts');
const rem = await import('../../supabase/functions/_shared/compliance/accessReviewReminder.ts');
const sql = readFileSync(new URL('../../supabase/migrations/20290403000000_periodic_access_review.sql', import.meta.url), 'utf8');
const page = readFileSync(new URL('../../src/pages/admin/StaffAccessReviewPage.tsx', import.meta.url), 'utf8');
const fn = readFileSync(new URL('../../supabase/functions/access-review-reminder/index.ts', import.meta.url), 'utf8');

const item = (o = {}) => ({ kind: 'staff', subject_id: 'a', label: 'a@x.test', role: 'owner', status: 'active', last_login: null, can_revoke: true, is_self: false, decision: null, decided_at: null, decided_by_email: null, note: null, ...o });

test('canDecide / canRevoke: no decision on own access, none twice, confirm-only kinds cannot be revoked', () => {
  assert.equal(lib.canDecide(item()), true);
  assert.equal(lib.canDecide(item({ is_self: true })), false);
  assert.equal(lib.canDecide(item({ decision: 'confirmed' })), false);
  assert.equal(lib.canRevoke(item()), true);
  assert.equal(lib.canRevoke(item({ kind: 'team_admin', can_revoke: false })), false);
  assert.equal(lib.canRevoke(item({ is_self: true })), false);
});

test('pending/total counting, missing kinds count as zero, never negative', () => {
  const counts = { staff: { total: 3, decided: 1 }, team_admin: { total: 2, decided: 2 } };
  assert.equal(lib.itemsTotal(counts), 5);
  assert.equal(lib.pendingTotal(counts), 2);
  assert.equal(lib.pendingTotal({ staff: { total: 1, decided: 5 } }), 0);
  assert.equal(lib.pendingTotal({}), 0);
});

test('validateRevokeNote: 10..500 characters after trimming', () => {
  assert.deepEqual(lib.validateRevokeNote('   short  '), ['noteTooShort']);
  assert.deepEqual(lib.validateRevokeNote('x'.repeat(10)), []);
  assert.deepEqual(lib.validateRevokeNote('x'.repeat(501)), ['noteTooLong']);
});

test('validateSignOff: nothing to review, pending items, exceptions need a note', () => {
  assert.deepEqual(lib.validateSignOff({}, 0, ''), ['nothingToReview']);
  assert.ok(lib.validateSignOff({ staff: { total: 2, decided: 1 } }, 0, '').includes('itemsPending'));
  assert.deepEqual(lib.validateSignOff({ staff: { total: 2, decided: 2 } }, 0, ''), []);
  assert.deepEqual(lib.validateSignOff({ staff: { total: 2, decided: 2 } }, 1, 'short'), ['exceptionsNoteRequired']);
  assert.deepEqual(lib.validateSignOff({ staff: { total: 2, decided: 2 } }, 1, 'removed a leaver'), []);
});

test('bannerTone and errorKey', () => {
  const due = (state) => ({ state, period_year: 2026, period_quarter: 3, due_at: '', grace_days: 14, days_overdue: 0, reviewed_at: null });
  assert.equal(lib.bannerTone(due('completed')), 'ok');
  assert.equal(lib.bannerTone(due('due')), 'info');
  assert.equal(lib.bannerTone(due('overdue')), 'danger');
  assert.equal(lib.errorKey('step_up_required'), 'stepUp');
  assert.equal(lib.errorKey('cannot_review_own_access'), 'ownAccess');
  assert.equal(lib.errorKey('last_staff_user'), 'lastStaff');
  assert.equal(lib.errorKey('duplicate key value violates unique constraint "x"'), 'generic', 'raw database text is never surfaced');
});

test('CSV export neutralises spreadsheet formulas and escapes quotes', () => {
  const csv = lib.buildReviewCsv([item({ label: '=HYPERLINK("http://x")', note: 'say "hi"' })]);
  assert.match(csv, /"'=HYPERLINK\(""http:\/\/x""\)"/);
  assert.match(csv, /"say ""hi"""/);
  assert.ok(csv.endsWith('\n'));
});

test('reminder helper: strict parse, no personal data in the message, HTML escaped', () => {
  assert.equal(rem.parseClaim(null), null);
  assert.equal(rem.parseClaim({ period_year: 2026, period_quarter: 9, due_at: 'x', claimed_at: 'y' }), null);
  const c = rem.parseClaim({ period_year: 2026, period_quarter: 3, due_at: '2026-10-15T00:00:00Z', days_overdue: 4, claimed_at: '2026-10-19T06:00:00Z', previous_reminded_at: null });
  assert.equal(c.period_quarter, 3);
  const m = rem.buildReminder(c, 'https://example.test/');
  assert.match(m.subject, /Q3 2026/);
  assert.match(m.text, /https:\/\/example\.test\/staff\/access-review/);
  assert.ok(!/@/.test(m.text + m.html), 'no e-mail addresses in the reminder');
  const evil = rem.buildReminder({ ...c, due_at: '<script>' }, 'https://e.test');
  assert.ok(!evil.html.includes('<script>'));
});

// ------------------------------------------------------------------ static guards on the migration (not execution)
test('migration: RLS on every new table, no write grant to clients, append-only triggers incl. TRUNCATE', () => {
  for (const t of ['access_review_policy', 'access_review_decisions', 'access_review_records']) {
    assert.match(sql, new RegExp(`ALTER TABLE public\\.${t}\\s+ENABLE ROW LEVEL SECURITY`), `${t}: RLS`);
  }
  assert.match(sql, /REVOKE ALL ON public\.access_review_policy, public\.access_review_decisions, public\.access_review_records FROM PUBLIC, anon, authenticated/);
  assert.match(sql, /GRANT SELECT ON public\.access_review_decisions, public\.access_review_records TO authenticated/);
  assert.ok(!/GRANT (INSERT|UPDATE|DELETE|ALL)[^;]*access_review_/i.test(sql), 'no write grants on review tables');
  assert.equal((sql.match(/BEFORE UPDATE OR DELETE ON/g) ?? []).length, 2);
  assert.equal((sql.match(/BEFORE TRUNCATE ON/g) ?? []).length, 2);
  assert.match(sql, /access_review_decisions_one_per_item UNIQUE/);
  assert.match(sql, /access_review_records_one_per_period UNIQUE/);
});

test('migration: every SECURITY DEFINER function pins search_path and is not executable by anon', () => {
  const defs = sql.match(/CREATE OR REPLACE FUNCTION public\.[a-z_]+\([^)]*\)[\s\S]*?\$\$;/g) ?? [];
  const definers = defs.filter((d) => /SECURITY DEFINER/.test(d));
  assert.ok(definers.length >= 8, `expected >=8 definer functions, got ${definers.length}`);
  for (const d of definers) assert.match(d, /SET search_path = public/, d.slice(0, 80));
  for (const name of ['access_review_scope', 'access_review_due_state', 'access_review_claim_reminder', 'access_review_release_reminder']) {
    assert.match(sql, new RegExp(`REVOKE ALL ON FUNCTION public\\.${name}\\([^)]*\\) FROM PUBLIC, anon, authenticated`), `${name} internal only`);
  }
  for (const name of ['staff_access_review_overview', 'staff_access_review_items', 'staff_access_review_decide', 'staff_access_review_sign_off']) {
    assert.match(sql, new RegExp(`REVOKE ALL ON FUNCTION public\\.${name}\\([^)]*\\) FROM PUBLIC, anon;`), `${name} not for anon`);
  }
});

test('migration: staff check on every RPC, step-up on list/decide/sign-off, real user required for writes', () => {
  for (const name of ['staff_access_review_items', 'staff_access_review_decide', 'staff_access_review_sign_off']) {
    const body = sql.slice(sql.indexOf(`FUNCTION public.${name}(`));
    const end = body.indexOf('$$;', body.indexOf('BEGIN'));
    const fnBody = body.slice(0, end);
    assert.match(fnBody, /(auth\.uid\(\)|v_uid) IS NULL OR NOT public\.is_vireek_staff\(/, `${name}: staff + real user`);
    assert.match(fnBody, /sensitive_read_stepup_ok\(\)/, `${name}: step-up`);
  }
  assert.match(sql, /cannot_review_own_access/);
  assert.match(sql, /last_staff_user/);
  assert.match(sql, /items_pending/);
});

test('migration: is_staff exception is only true -> false and only with the transaction-local flag', () => {
  assert.match(sql, /OLD\.is_staff AND NOT NEW\.is_staff AND coalesce\(current_setting\('vireek\.access_review_revoke', true\), ''\) = 'on'/);
  assert.match(sql, /set_config\('vireek\.access_review_revoke', 'on', true\)/, 'flag is transaction-local');
  assert.match(sql, /set_config\('vireek\.access_review_revoke', 'off', true\)/);
  assert.match(sql, /is_staff cannot be changed from the client/);
  assert.ok(sql.indexOf("'off', true)") > sql.indexOf("'on', true)"));
});

test('page and function wiring', () => {
  assert.match(fn, /access_review_claim_reminder/);
  assert.match(fn, /access_review_release_reminder/);
  assert.match(fn, /cronAuthorized\(req\)/);
  assert.ok(!/console\.(log|error)\([^)]*email/i.test(fn), 'recipient addresses are never logged');
  assert.match(page, /decideAccessReviewItem/);
  assert.match(page, /signOffAccessReview/);
});

test('i18n: en and fa have identical accessReview keys, and every static t() key used by the page exists', () => {
  const en = JSON.parse(readFileSync(new URL('../../src/locales/en/compliance.json', import.meta.url), 'utf8'));
  const fa = JSON.parse(readFileSync(new URL('../../src/locales/fa/compliance.json', import.meta.url), 'utf8'));
  const flat = (o, p = '') => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? flat(v, `${p}${k}.`) : [`${p}${k}`]));
  assert.deepEqual(flat(en.accessReview).sort(), flat(fa.accessReview).sort());
  const have = new Set(flat(en.accessReview).map((k) => `accessReview.${k}`));
  for (const m of page.matchAll(/t\('(accessReview\.[A-Za-z_.]+)'/g)) assert.ok(have.has(m[1]), `missing key ${m[1]}`);
  for (const k of lib.REVIEW_KINDS) assert.ok(have.has(`accessReview.kind.${k}`));
  for (const k of ['stepUp', 'ownAccess', 'alreadyDecided', 'alreadySignedOff', 'lastStaff', 'itemsPending', 'exceptionsNoteRequired', 'notRevocable', 'notFound', 'forbidden', 'generic', 'noteTooShort', 'noteTooLong', 'nothingToReview', 'load']) {
    assert.ok(have.has(`accessReview.errors.${k}`), `errors.${k}`);
  }
  for (const s of ['completed', 'due', 'overdue']) assert.ok(have.has(`accessReview.banner.${s}`));
});
