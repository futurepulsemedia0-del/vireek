#!/usr/bin/env node
// Executes the REAL supabase/migrations/20290312000102_dlp_policies.sql against an in-process Postgres (PGlite) and
// asserts: owner-only read/write, no direct client writes, strict server-side validation + normalisation, tenant
// isolation, audit trail of every change (previous + current), idempotent re-run.
//
//   npm i -D @electric-sql/pglite      node scripts/db-tests/dlp.pglite.mjs
//
// Limits: PGlite is real Postgres but not Supabase; auth.* and roles are stubs, profiles/team_members/audit_log are
// minimal stand-ins with the columns the migration touches.
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const db = new PGlite();
let failed = 0;
let passed = 0;
const ok = (name, cond, extra = '') => { if (cond) { passed++; console.log(`PASS  ${name}`); } else { failed++; console.log(`FAIL  ${name} ${extra}`); } };
const rows = async (sql) => (await db.query(sql)).rows;
const err = async (sql) => { try { await db.query(sql); return null; } catch (e) { return String(e.message ?? e); } };
const as = async (role, uid, fn) => {
  await db.exec(`SET ROLE ${role}; SELECT set_config('test.uid', '${uid ?? ''}', false);`);
  try { return await fn(); } finally { await db.exec('RESET ROLE'); }
};
const val = (role, uid, sql) => as(role, uid, async () => { const r = await db.query(sql); return r.rows[0] ? Object.values(r.rows[0])[0] : null; });
const errAs = (role, uid, sql) => as(role, uid, () => err(sql));
const q = (o) => `'${JSON.stringify(o).replace(/'/g, "''")}'::jsonb`;
const U = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const OWNER = U(1), MEMBER = U(2), OTHER = U(3);

await db.exec(`
  CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN;
  CREATE SCHEMA auth;
  GRANT USAGE ON SCHEMA public, auth TO anon, authenticated, service_role;
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid', true), '')::uuid $$;
  CREATE TABLE auth.users (id uuid PRIMARY KEY, email text);
  GRANT SELECT ON auth.users TO authenticated;
  CREATE TABLE public.profiles (id uuid PRIMARY KEY, email text);
  CREATE TABLE public.team_members (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), account_owner_id uuid NOT NULL, user_id uuid);
  CREATE TABLE public.audit_log (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, actor_id uuid, actor_email text,
    action text NOT NULL, target_table text, target_id text, metadata jsonb NOT NULL DEFAULT '{}'::jsonb, created_at timestamptz NOT NULL DEFAULT now());
  CREATE FUNCTION public.get_account_owner_id() RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT COALESCE((SELECT account_owner_id FROM team_members WHERE user_id = auth.uid() LIMIT 1), (SELECT id FROM profiles WHERE id = auth.uid())); $$;
  GRANT EXECUTE ON FUNCTION public.get_account_owner_id() TO authenticated;
  INSERT INTO auth.users VALUES ('${OWNER}', 'owner@a.test'), ('${MEMBER}', 'member@a.test'), ('${OTHER}', 'owner@b.test');
  INSERT INTO public.profiles VALUES ('${OWNER}', 'owner@a.test'), ('${MEMBER}', 'member@a.test'), ('${OTHER}', 'owner@b.test');
  INSERT INTO public.team_members (account_owner_id, user_id) VALUES ('${OWNER}', '${MEMBER}');
`);

const mig = readFileSync(new URL('../../supabase/migrations/20290312000102_dlp_policies.sql', import.meta.url), 'utf8');
await db.exec(mig);
ok('migration applies cleanly', true);
const again = await db.exec(mig).then(() => null, (e) => String(e.message ?? e));
ok('migration is re-runnable', again === null, String(again).slice(0, 300));

// privileges
const priv = async (f) => (await rows(`SELECT has_function_privilege('anon','public.${f}','EXECUTE') a, has_function_privilege('authenticated','public.${f}','EXECUTE') u`))[0];
for (const f of ['get_dlp_policy()', 'set_dlp_policy(jsonb)']) { const r = await priv(f); ok(`${f}: authenticated only`, r.u && !r.a, JSON.stringify(r)); }
{ const r = await priv('_dlp_normalize_policy(jsonb)'); ok('normaliser is internal (no client role)', !r.u && !r.a); }
ok('RLS enabled', (await rows(`SELECT relrowsecurity r FROM pg_class WHERE relname = 'dlp_policies'`))[0].r === true);
ok('anon cannot read the table', /permission denied/.test(await errAs('anon', null, 'SELECT * FROM public.dlp_policies') ?? ''));
ok('anon cannot call set_dlp_policy', /permission denied/.test(await errAs('anon', null, `SELECT public.set_dlp_policy('{}'::jsonb)`) ?? ''));

// no direct writes
for (const sql of [`INSERT INTO public.dlp_policies (user_id, policy) VALUES ('${OWNER}', '{}')`, `UPDATE public.dlp_policies SET policy = '{}'`, `DELETE FROM public.dlp_policies`]) {
  ok(`owner has no direct write: ${sql.split(' ')[0]}`, /permission denied/.test(await errAs('authenticated', OWNER, sql) ?? ''));
}

// owner-only
ok('team member cannot set the policy', /42501|Only the account owner/.test(await errAs('authenticated', MEMBER, `SELECT public.set_dlp_policy('{}'::jsonb)`) ?? ''));
ok('team member cannot read the policy via RPC', /42501|Only the account owner/.test(await errAs('authenticated', MEMBER, `SELECT public.get_dlp_policy()`) ?? ''));
ok('empty before any save', JSON.stringify(await val('authenticated', OWNER, 'SELECT public.get_dlp_policy()')) === '{}');

// valid save + normalisation
const saved = await val('authenticated', OWNER, `SELECT public.set_dlp_policy(${q({ enabled: true, actions: { export: { ssn: 'block', secret: 'block' }, ai: { card: 'mask' } }, maskStyle: { report: 'full' }, exemptColumns: [' SSN_Last4 ', 'ssn_last4', 'Notes'] })})`);
ok('stores the normalised document', saved.enabled === true && saved.actions.export.ssn === 'block' && saved.maskStyle.report === 'full', JSON.stringify(saved));
ok('exempt columns are trimmed, lower-cased and de-duplicated', JSON.stringify(saved.exemptColumns) === JSON.stringify(['ssn_last4', 'notes']), JSON.stringify(saved.exemptColumns));
ok('owner reads it back', (await val('authenticated', OWNER, 'SELECT public.get_dlp_policy()')).actions.export.ssn === 'block');
ok('owner sees the row via RLS, team member and other tenant do not', (await as('authenticated', OWNER, () => rows('SELECT user_id FROM public.dlp_policies'))).length === 1
  && (await as('authenticated', MEMBER, () => rows('SELECT user_id FROM public.dlp_policies'))).length === 0
  && (await as('authenticated', OTHER, () => rows('SELECT user_id FROM public.dlp_policies'))).length === 0);
ok('one row per owner (upsert)', (await val('authenticated', OWNER, `SELECT public.set_dlp_policy(${q({ enabled: false })})`)).enabled === false && (await rows('SELECT count(*)::int n FROM public.dlp_policies'))[0].n === 1);
ok('other tenant is independent', (await val('authenticated', OTHER, `SELECT public.set_dlp_policy('{}'::jsonb)`)).enabled === true && (await rows('SELECT count(*)::int n FROM public.dlp_policies'))[0].n === 2);

// validation
const bad = {
  'not an object': `'[]'::jsonb`,
  'unknown top-level field': q({ foo: 1 }),
  'enabled not boolean': q({ enabled: 'yes' }),
  'unknown surface': q({ actions: { sms: { card: 'mask' } } }),
  'unknown category': q({ actions: { ai: { passport: 'mask' } } }),
  'invalid action': q({ actions: { ai: { card: 'allow' } } }),
  'action not a string': q({ actions: { ai: { card: 5 } } }),
  'actions not an object': q({ actions: [] }),
  'bad mask style': q({ maskStyle: { ai: 'half' } }),
  'too many columns': q({ exemptColumns: Array.from({ length: 51 }, (_, i) => `c${i}`) }),
  'column with a quote': q({ exemptColumns: ["x'; drop table"] }),
  'column too long': q({ exemptColumns: ['a'.repeat(65)] }),
  'column not text': q({ exemptColumns: [5] }),
};
for (const [name, doc] of Object.entries(bad)) {
  ok(`rejects: ${name}`, /22023|must be|Unknown|Invalid/.test(await errAs('authenticated', OWNER, `SELECT public.set_dlp_policy(${doc})`) ?? ''));
}
ok('SQL NULL is rejected', /22023|object/.test(await errAs('authenticated', OWNER, `SELECT public.set_dlp_policy(NULL)`) ?? ''));
ok('a failed save leaves the stored policy untouched', (await val('authenticated', OWNER, 'SELECT public.get_dlp_policy()')).enabled === false);

// table-level guards (service role path still cannot store junk)
ok('CHECK: policy must be an object', /violates check|dlp_policies_policy_is_object/.test(await err(`UPDATE public.dlp_policies SET policy = '[]'::jsonb`) ?? ''));
ok('CHECK: policy size cap', /violates check|dlp_policies_policy_size/.test(await err(`UPDATE public.dlp_policies SET policy = jsonb_build_object('x', repeat('a', 9000))`) ?? ''));

// audit
const audit = await rows(`SELECT action, actor_email, metadata FROM public.audit_log WHERE user_id = '${OWNER}' ORDER BY created_at`);
ok('every change is audited with previous and current', audit.length === 2 && audit.every((a) => a.action === 'dlp_policy_updated' && 'previous' in a.metadata && 'current' in a.metadata), JSON.stringify(audit).slice(0, 300));
ok('audit shows the weakening (enabled true -> false)', audit[1].metadata.previous.enabled === true && audit[1].metadata.current.enabled === false);
ok('audit rows carry the actor email', audit.every((a) => a.actor_email === 'owner@a.test'));
ok('rejected saves are not audited', (await rows(`SELECT count(*)::int n FROM public.audit_log WHERE user_id = '${OWNER}'`))[0].n === 2);
ok('audit is tenant scoped', (await rows(`SELECT count(*)::int n FROM public.audit_log WHERE user_id = '${OTHER}'`))[0].n === 1);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
