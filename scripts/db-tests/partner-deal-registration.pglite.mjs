#!/usr/bin/env node
// Executes the REAL supabase/migrations/20261203000000_partner_portal.sql followed by
// 20290314000001_partner_deal_registrations.sql against an in-process Postgres (PGlite) and asserts the first-claim rules:
// normalization, one active claim per prospect across partners, release on reject / withdraw / expire, owner-only writes,
// partner isolation (RLS + RPC), staff-only review, append-only events, privileges, idempotent re-run.
//
//   npm i -D @electric-sql/pglite      (dev-only; same convention as the other *.pglite.mjs scripts)
//   node scripts/db-tests/partner-deal-registration.pglite.mjs
//
// Limits: PGlite is real Postgres (WASM) but not Supabase. auth.* and roles are stubbed; `profiles` is a minimal stand-in.
// It is a single connection, so two truly simultaneous inserts are not exercised: the race guarantee is proven by asserting
// that the unique indexes exist and that a direct duplicate insert (bypassing the RPC) fails with 23505.
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const file = (n) => readFileSync(new URL(`../../supabase/migrations/${n}`, import.meta.url), 'utf8');
const db = new PGlite();
let failed = 0;
const ok = (name, cond, extra = '') => { if (cond) console.log(`PASS  ${name}`); else { failed++; console.log(`FAIL  ${name} ${extra}`); } };
const rows = async (sql) => (await db.query(sql)).rows;
const err = async (sql) => { try { await db.query(sql); return null; } catch (e) { return String(e.message ?? e); } };
const as = async (role, uid, fn, jwtRole = role) => {
  await db.exec(`SET ROLE ${role}; SELECT set_config('test.uid', '${uid ?? ''}', false); SELECT set_config('test.role', '${jwtRole}', false);`);
  try { return await fn(); } finally { await db.exec('RESET ROLE'); }
};
const asUser = (uid, fn) => as('authenticated', uid, fn);
const rpc = (uid, sql) => asUser(uid, async () => (await rows(sql))[0]);
const errAs = (uid, sql) => asUser(uid, () => err(sql));
const U = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;

const P1 = U(1), P2 = U(2), PENDING = U(3), RANDO = U(4), STAFF = U(5);
const PA = U(101), PB = U(102), PP = U(103);

// ---------------------------------------------------------------- stand-ins
await db.exec(`
  CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN;
  CREATE SCHEMA auth;
  GRANT USAGE ON SCHEMA public, auth TO anon, authenticated, service_role;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon, authenticated, service_role;
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid', true), '')::uuid $$;
  CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.role', true), '') $$;
  GRANT EXECUTE ON FUNCTION auth.uid(), auth.role() TO anon, authenticated, service_role;
  CREATE TABLE auth.users (id uuid PRIMARY KEY, email text);
  CREATE TABLE public.profiles (id uuid PRIMARY KEY, email text, company_name text, plan text NOT NULL DEFAULT 'starter',
    status text NOT NULL DEFAULT 'active', subscription_status text, is_staff boolean NOT NULL DEFAULT false);
  CREATE FUNCTION public.is_vireek_staff(uid uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT COALESCE((SELECT is_staff FROM profiles WHERE id = uid), false) $$;
  GRANT EXECUTE ON FUNCTION public.is_vireek_staff(uuid) TO authenticated, anon;
`);
await db.exec(file('20261203000000_partner_portal.sql'));
await db.exec(file('20290314000001_partner_deal_registrations.sql'));

await db.exec(`
  INSERT INTO auth.users (id, email) VALUES
    ('${P1}','p1@x.test'),('${P2}','p2@x.test'),('${PENDING}','pending@x.test'),('${RANDO}','rando@x.test'),('${STAFF}','staff@x.test');
  INSERT INTO public.profiles (id, email, is_staff) VALUES
    ('${P1}','p1@x.test',false),('${P2}','p2@x.test',false),('${PENDING}','pending@x.test',false),('${RANDO}','rando@x.test',false),('${STAFF}','staff@x.test',true);
  INSERT INTO public.partners (id, user_id, company_name, contact_name, contact_email, referral_code, status) VALUES
    ('${PA}','${P1}','Partner A','A','a@x.test','CODEAAAA','approved'),
    ('${PB}','${P2}','Partner B','B','b@x.test','CODEBBBB','approved'),
    ('${PP}','${PENDING}','Partner P','P','p@x.test','CODEPPPP','pending');
`);

const REG = (c, d, p, extra = '') => `SELECT public.partner_register_deal(${c}, ${d}, ${p}${extra}) AS r`;

// ---------------------------------------------------------------- 1) normalizers
{
  const r = (await rows(`SELECT
    public.partner_norm_domain('HTTPS://WWW.Acme-HVAC.com:8080/path?x=1#y') AS d1,
    public.partner_norm_domain('acme-hvac.com') AS d2,
    public.partner_norm_domain('  ') AS d3,
    public.partner_norm_domain(NULL) AS d4,
    public.partner_norm_phone('+1 (555) 010-2030') AS p1,
    public.partner_norm_phone('12345') AS p2,
    public.partner_norm_phone(NULL) AS p3`))[0];
  ok('norm: scheme, www, port, path, query, case stripped', r.d1 === 'acme-hvac.com' && r.d2 === 'acme-hvac.com', JSON.stringify(r));
  ok('norm: blank / null domain -> NULL', r.d3 === null && r.d4 === null);
  ok('norm: phone -> digits only', r.p1 === '15550102030');
  ok('norm: phone shorter than 7 digits -> NULL (never a key)', r.p2 === null && r.p3 === null);
}

// ---------------------------------------------------------------- 2) first claim
const first = (await rpc(P1, REG(`'Acme HVAC'`, `'https://www.acme-hvac.com/contact'`, `'(555) 010-2030'`, `, 'hvac', '75001', 'met at expo'`))).r;
ok('owner registers a prospect', first.ok === true && first.code === 'registered' && typeof first.id === 'string', JSON.stringify(first));
const dealId = first.id;
{
  const row = (await rows(`SELECT prospect_domain, prospect_phone, status, trade FROM public.partner_deal_registrations WHERE id = '${dealId}'`))[0];
  ok('stored normalized and pending', row.prospect_domain === 'acme-hvac.com' && row.prospect_phone === '5550102030' && row.status === 'pending' && row.trade === 'hvac', JSON.stringify(row));
}
const c1 = (await rpc(P2, REG(`'Acme Heating'`, `'ACME-HVAC.com'`, 'NULL'))).r;
ok('other partner, same domain written differently -> conflict', c1.ok === false && c1.code === 'conflict', JSON.stringify(c1));
ok('conflict reply reveals no partner or registration id', !('id' in c1) && !JSON.stringify(c1).includes(PA) && !JSON.stringify(c1).includes(dealId));
const c2 = (await rpc(P2, REG(`'Different Name'`, 'NULL', `'555.010.2030'`))).r;
ok('other partner, same phone written differently -> conflict', c2.code === 'conflict', JSON.stringify(c2));
const c3 = (await rpc(P2, REG(`'Mixed'`, `'new-domain.com'`, `'555-010-2030'`))).r;
ok('one matching key is enough even if the other differs', c3.code === 'conflict');
ok('conflicting attempt left no row behind', (await rows(`SELECT count(*)::int AS n FROM public.partner_deal_registrations`))[0].n === 1);
const c4 = (await rpc(P1, REG(`'Acme again'`, `'acme-hvac.com'`, 'NULL'))).r;
ok('same partner registering the same prospect again -> conflict (no duplicates)', c4.code === 'conflict');

ok('domain-only registration works', (await rpc(P2, REG(`'Only Domain'`, `'only-domain.com'`, 'NULL'))).r.code === 'registered');
ok('phone-only registration works', (await rpc(P2, REG(`'Only Phone'`, 'NULL', `'+1 555 777 8899'`))).r.code === 'registered');
ok('no domain and no usable phone -> invalid', (await rpc(P2, REG(`'No Key'`, `' '`, `'123'`))).r.code === 'invalid');
ok('blank company -> invalid', (await rpc(P2, REG(`'  '`, `'blank-company.com'`, 'NULL'))).r.code === 'invalid');
ok('oversized note -> invalid', (await rpc(P2, REG(`'Big Note'`, `'big-note.com'`, 'NULL', `, NULL, NULL, '${'x'.repeat(1001)}'`))).r.code === 'invalid');

// DB-level guarantee (what protects two simultaneous inserts)
{
  const idx = await rows(`SELECT indexname FROM pg_indexes WHERE tablename = 'partner_deal_registrations' AND indexname IN ('uq_partner_deal_active_domain','uq_partner_deal_active_phone')`);
  ok('both unique first-claim indexes exist', idx.length === 2);
  const e = await err(`INSERT INTO public.partner_deal_registrations (partner_id, registered_by, prospect_company, prospect_domain) VALUES ('${PB}', '${P2}', 'Bypass', 'acme-hvac.com')`);
  ok('direct duplicate insert (bypassing the RPC) fails at the database', !!e && /duplicate key|unique/i.test(e), String(e));
}

// ---------------------------------------------------------------- 3) who may register
ok('pending partner cannot register', (await rpc(PENDING, REG(`'X'`, `'pending-try.com'`, 'NULL'))).r.code === 'not_allowed');
ok('user with no partner record cannot register', (await rpc(RANDO, REG(`'X'`, `'rando-try.com'`, 'NULL'))).r.code === 'not_allowed');
ok('anonymous cannot execute register', !!(await as('anon', '', () => err(REG(`'X'`, `'anon.com'`, 'NULL')))));
ok('suspended partner loses the right immediately', await (async () => {
  await db.exec(`UPDATE public.partners SET status = 'suspended' WHERE id = '${PB}'`);
  const r = (await rpc(P2, REG(`'S'`, `'suspended-try.com'`, 'NULL'))).r.code === 'not_allowed';
  await db.exec(`UPDATE public.partners SET status = 'approved' WHERE id = '${PB}'`);
  return r;
})());

// ---------------------------------------------------------------- 4) isolation
{
  const own = await asUser(P1, () => rows(`SELECT id FROM public.partner_deal_registrations`));
  ok('partner A sees only its own registrations (RLS)', own.length === 1 && own[0].id === dealId);
  const other = await asUser(P2, () => rows(`SELECT id FROM public.partner_deal_registrations WHERE id = '${dealId}'`));
  ok('partner B cannot read partner A registration (RLS)', other.length === 0);
  const list = await asUser(P2, () => rows(`SELECT * FROM public.partner_list_deals()`));
  ok('partner_list_deals returns only the caller partner rows', list.length === 2 && list.every((r) => r.prospect_company !== 'Acme HVAC'));
  const cols = Object.keys((await asUser(P1, () => rows(`SELECT * FROM public.partner_list_deals()`)))[0]);
  ok('partner_list_deals exposes a fixed column set (no reviewer, no partner id)', !cols.includes('reviewed_by') && !cols.includes('partner_id') && !cols.includes('registered_by'), cols.join(','));
  ok('user without partner access gets an error from partner_list_deals', !!(await errAs(RANDO, `SELECT * FROM public.partner_list_deals()`)));
  const staffSees = await asUser(STAFF, () => rows(`SELECT id FROM public.partner_deal_registrations`));
  ok('staff can read all registrations', staffSees.length === 3);
  const ev = await asUser(P2, () => rows(`SELECT * FROM public.partner_deal_registration_events WHERE partner_id = '${PA}'`));
  ok("partner B cannot read partner A's events", ev.length === 0);
  const own2 = await asUser(P2, () => rows(`SELECT event FROM public.partner_deal_registration_events WHERE event = 'conflict_refused'`));
  ok('refused attempts are logged and visible only to the refused partner', own2.length >= 3);
  ok('anon cannot read the table', !!(await as('anon', '', () => err(`SELECT * FROM public.partner_deal_registrations`))));
}
ok('client cannot INSERT directly', !!(await errAs(P1, `INSERT INTO public.partner_deal_registrations (partner_id, registered_by, prospect_company, prospect_domain) VALUES ('${PA}', '${P1}', 'Direct', 'direct.com')`)));
ok('client cannot UPDATE directly (status stays untouched)', await (async () => {
  await errAs(P1, `UPDATE public.partner_deal_registrations SET status = 'approved' WHERE id = '${dealId}'`);
  return (await rows(`SELECT status FROM public.partner_deal_registrations WHERE id = '${dealId}'`))[0].status === 'pending';
})());
ok('client cannot DELETE directly', await (async () => {
  await errAs(P1, `DELETE FROM public.partner_deal_registrations WHERE id = '${dealId}'`);
  return (await rows(`SELECT count(*)::int AS n FROM public.partner_deal_registrations WHERE id = '${dealId}'`))[0].n === 1;
})());

// ---------------------------------------------------------------- 5) staff review
const REV = (id, d, reason = 'NULL', exp = 'NULL') => `SELECT * FROM public.staff_review_partner_deal('${id}', '${d}', ${reason}, ${exp})`;
ok('partner cannot review', !!(await errAs(P1, REV(dealId, 'approve', 'NULL', `now() + interval '30 days'`))));
ok('non-staff user cannot review', !!(await errAs(RANDO, REV(dealId, 'approve', 'NULL', `now() + interval '30 days'`))));
ok('approve without expiry is refused', !!(await errAs(STAFF, REV(dealId, 'approve'))));
ok('approve with a past expiry is refused', !!(await errAs(STAFF, REV(dealId, 'approve', 'NULL', `now() - interval '1 day'`))));
ok('reject with a short reason is refused', !!(await errAs(STAFF, REV(dealId, 'reject', `'short'`))));
ok('unknown decision is refused', !!(await errAs(STAFF, REV(dealId, 'maybe'))));
const approved = await asUser(STAFF, async () => (await rows(REV(dealId, 'approve', `'ok to proceed'`, `now() + interval '30 days'`)))[0]);
ok('staff approves with an explicit expiry', approved.status === 'approved' && approved.expires_at && approved.reviewed_by === STAFF);
ok('an already reviewed registration cannot be reviewed again', !!(await errAs(STAFF, REV(dealId, 'reject', `'changed my mind later'`))));
ok('approved claim still blocks other partners', (await rpc(P2, REG(`'Try'`, `'acme-hvac.com'`, 'NULL'))).r.code === 'conflict');
ok('approved without expiry is impossible even at the database level',
  !!(await err(`UPDATE public.partner_deal_registrations SET status = 'approved', expires_at = NULL WHERE id = (SELECT id FROM public.partner_deal_registrations WHERE status = 'pending' LIMIT 1)`)));
ok('staff list works and non-staff list is refused',
  (await asUser(STAFF, () => rows(`SELECT * FROM public.staff_list_partner_deals('approved')`))).length === 1
  && !!(await errAs(P1, `SELECT * FROM public.staff_list_partner_deals()`)));

// ---------------------------------------------------------------- 6) release rules
{
  // reject frees the prospect
  const r2 = (await rpc(P2, REG(`'Reject me'`, `'reject-me.com'`, 'NULL'))).r;
  await asUser(STAFF, () => rows(REV(r2.id, 'reject', `'already a Vireek customer'`)));
  ok('reject releases the prospect for others', (await rpc(P1, REG(`'Reject me'`, `'reject-me.com'`, 'NULL'))).r.code === 'registered');

  // withdraw: only the owning partner, only once
  const w = (await rpc(P2, REG(`'Withdraw me'`, `'withdraw-me.com'`, 'NULL'))).r;
  ok('another partner cannot withdraw my registration', (await rpc(P1, `SELECT public.partner_withdraw_deal('${w.id}') AS r`)).r === false);
  ok('owner withdraws', (await rpc(P2, `SELECT public.partner_withdraw_deal('${w.id}') AS r`)).r === true);
  ok('second withdraw is a no-op', (await rpc(P2, `SELECT public.partner_withdraw_deal('${w.id}') AS r`)).r === false);
  ok('withdraw releases the prospect', (await rpc(P1, REG(`'Withdraw me'`, `'withdraw-me.com'`, 'NULL'))).r.code === 'registered');

  // expiry
  await db.exec(`UPDATE public.partner_deal_registrations SET expires_at = now() - interval '1 day' WHERE id = '${dealId}'`);
  ok('a term that ended but was not yet swept still blocks (sweep is explicit)', (await rpc(P2, REG(`'Late'`, `'acme-hvac.com'`, 'NULL'))).r.code === 'conflict');
  ok('non-staff cannot run the sweep', !!(await errAs(P1, `SELECT public.partner_deals_expire_due()`)));
  const n1 = (await asUser(STAFF, () => rows(`SELECT public.partner_deals_expire_due() AS n`)))[0].n;
  ok('staff sweep expires due approvals', n1 === 1, String(n1));
  const n2 = (await as('service_role', '', () => rows(`SELECT public.partner_deals_expire_due() AS n`)))[0].n;
  ok('sweep is idempotent (service role)', n2 === 0, String(n2));
  ok('expiry releases the prospect', (await rpc(P2, REG(`'Late'`, `'acme-hvac.com'`, 'NULL'))).r.code === 'registered');
}

// ---------------------------------------------------------------- 7) audit trail
{
  const events = (await rows(`SELECT event, count(*)::int AS n FROM public.partner_deal_registration_events GROUP BY event`)).reduce((a, r) => ({ ...a, [r.event]: r.n }), {});
  ok('every transition is recorded', events.registered >= 6 && events.approved === 1 && events.rejected === 1 && events.withdrawn === 1 && events.expired === 1 && events.conflict_refused >= 5, JSON.stringify(events));
  ok('events are append-only: UPDATE blocked', !!(await err(`UPDATE public.partner_deal_registration_events SET event = 'approved'`)));
  ok('events are append-only: DELETE blocked', !!(await err(`DELETE FROM public.partner_deal_registration_events`)));
  ok('events: client cannot INSERT', !!(await errAs(P1, `INSERT INTO public.partner_deal_registration_events (registration_id, partner_id, event) VALUES ('${dealId}', '${PA}', 'approved')`)));
}

// ---------------------------------------------------------------- 8) privileges and re-run
{
  const anonExec = await rows(`SELECT has_function_privilege('anon', 'public.partner_register_deal(text,text,text,text,text,text)', 'EXECUTE') AS a,
    has_function_privilege('anon', 'public.staff_review_partner_deal(uuid,text,text,timestamptz)', 'EXECUTE') AS b,
    has_function_privilege('anon', 'public.partner_deals_expire_due()', 'EXECUTE') AS c,
    has_function_privilege('authenticated', 'public.partner_deal_events_append_only()', 'EXECUTE') AS d`);
  ok('anon cannot execute any new RPC; trigger functions are not callable', !anonExec[0].a && !anonExec[0].b && !anonExec[0].c && !anonExec[0].d, JSON.stringify(anonExec[0]));
  const rls = await rows(`SELECT relname, relrowsecurity FROM pg_class WHERE relname IN ('partner_deal_registrations','partner_deal_registration_events')`);
  ok('RLS enabled on both tables', rls.length === 2 && rls.every((r) => r.relrowsecurity));
  const rerun = await err(file('20290314000001_partner_deal_registrations.sql'));
  ok('migration is idempotent (second run, no error)', rerun === null || (await db.exec(file('20290314000001_partner_deal_registrations.sql')).then(() => true, () => false)));
  ok('data survives the re-run', (await rows(`SELECT count(*)::int AS n FROM public.partner_deal_registrations`))[0].n >= 6);
}

console.log(failed ? `\n${failed} FAILED` : '\nALL PASSED');
process.exit(failed ? 1 : 0);
