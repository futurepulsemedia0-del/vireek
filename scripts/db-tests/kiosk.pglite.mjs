#!/usr/bin/env node
// Executes the REAL supabase/migrations/20271009000000_tech_time_clock.sql and 20290312000101_kiosk_mode.sql against an
// in-process Postgres (PGlite + pgcrypto) and asserts the kiosk security and integrity guarantees: privileges, pairing,
// PIN policy, brute-force lockout, cross-tenant isolation, session expiry/revocation, idempotent clock actions,
// payroll timesheet output, PII-light job list and audit trail.
//
//   npm i -D @electric-sql/pglite      (dev-only; same convention as the other *.pglite.mjs scripts)
//   node scripts/db-tests/kiosk.pglite.mjs
//
// Limits: PGlite is real Postgres (WASM) but not Supabase. auth.* and roles are stubbed; profiles, team_members, employees,
// jobs, timesheets, custom_roles and business_profile are minimal stand-ins that keep the columns the migrations touch.
// wallboard_short_name() and team_member_is_live() are extracted verbatim from their real migrations.
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

const file = (n) => readFileSync(new URL(`../../supabase/migrations/${n}`, import.meta.url), 'utf8');
const extract = (src, re) => { const m = re.exec(src); if (!m) throw new Error(`cannot extract ${re}`); return m[0]; };

const db = new PGlite({ extensions: { pgcrypto } });
let failed = 0;
let passed = 0;
const ok = (name, cond, extra = '') => { if (cond) { passed++; console.log(`PASS  ${name}`); } else { failed++; console.log(`FAIL  ${name} ${extra}`); } };
const rows = async (sql) => (await db.query(sql)).rows;
const err = async (sql) => { try { await db.query(sql); return null; } catch (e) { return String(e.message ?? e); } };
const as = async (role, uid, fn) => {
  await db.exec(`SET ROLE ${role}; SELECT set_config('test.uid', '${uid ?? ''}', false);`);
  try { return await fn(); } finally { await db.exec('RESET ROLE'); }
};
const call = (role, uid, sql) => as(role, uid, async () => { const r = await db.query(sql); return r.rows[0] ? Object.values(r.rows[0])[0] : null; });
const errAs = (role, uid, sql) => as(role, uid, () => err(sql));
const U = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const q = (s) => `'${String(s).replace(/'/g, "''")}'`;

const OWNER = U(1), TECH1 = U(2), TECH2 = U(3), OWNER_B = U(4), TECH_B = U(5), TECH_NOEMP = U(6);
const TM1 = U(21), TM2 = U(22), TM_B = U(23), TM_NOEMP = U(24);
const EMP1 = U(31), EMP2 = U(32), EMP_B = U(33);
const JOB_MINE = U(41), JOB_OTHER = U(42), JOB_B = U(43), JOB_CREW = U(44), JOB_TOMORROW = U(45);
const ZERO = U(0);

// ---------------------------------------------------------------- stand-ins
await db.exec(`
  CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN;
  CREATE SCHEMA auth; CREATE SCHEMA extensions;
  GRANT USAGE ON SCHEMA public, auth, extensions TO anon, authenticated, service_role;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon, authenticated, service_role;
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid', true), '')::uuid $$;
  CREATE TABLE auth.users (id uuid PRIMARY KEY, email text);
  CREATE TABLE public.profiles (id uuid PRIMARY KEY, email text, role text NOT NULL DEFAULT 'owner');
  CREATE TABLE public.custom_roles (id uuid PRIMARY KEY, permissions jsonb);
  CREATE TABLE public.team_members (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), account_owner_id uuid NOT NULL, user_id uuid, member_email text, member_name text,
    invite_status text NOT NULL DEFAULT 'active', deactivated_at timestamptz, custom_role_id uuid, permissions jsonb NOT NULL DEFAULT '{}'::jsonb);
  CREATE TABLE public.employees (id uuid PRIMARY KEY, user_id uuid NOT NULL, team_member_id uuid REFERENCES public.team_members(id) ON DELETE SET NULL,
    full_name text NOT NULL, standard_hours_per_week numeric NOT NULL DEFAULT 40, active boolean NOT NULL DEFAULT true);
  CREATE TABLE public.jobs (id uuid PRIMARY KEY, user_id uuid NOT NULL, customer_name text NOT NULL, address text, service_type text,
    scheduled_datetime timestamptz, job_status text NOT NULL DEFAULT 'scheduled', assigned_technician_id uuid);
  CREATE TABLE public.job_technician_assignments (job_id uuid NOT NULL, technician_id uuid NOT NULL, crew_role text NOT NULL);
  CREATE TABLE public.timesheets (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, employee_id uuid, work_date date,
    regular_hours numeric, overtime_hours numeric, job_id uuid, notes text, status text);
  CREATE TABLE public.business_profile (user_id uuid PRIMARY KEY, timezone text);
  CREATE TABLE public.audit_log (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, actor_id uuid, actor_email text,
    action text NOT NULL, target_table text, target_id text, metadata jsonb NOT NULL DEFAULT '{}'::jsonb, created_at timestamptz NOT NULL DEFAULT now());
  CREATE FUNCTION public.get_account_owner_id() RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT COALESCE((SELECT account_owner_id FROM team_members WHERE user_id = auth.uid() LIMIT 1), (SELECT id FROM profiles WHERE id = auth.uid())); $$;
  CREATE FUNCTION public.get_my_team_member_id() RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT id FROM team_members WHERE user_id = auth.uid() LIMIT 1; $$;
`);
await db.exec(extract(file('20290306000000_membership_identity_unification.sql'), /CREATE OR REPLACE FUNCTION public\.team_member_is_live[\s\S]*?\$\$;/));
await db.exec(extract(file('20271011000000_dispatch_wallboard.sql'), /CREATE OR REPLACE FUNCTION public\.wallboard_short_name[\s\S]*?\$\$;/));

for (const [id, email, role] of [[OWNER, 'owner@a.test', 'owner'], [TECH1, 't1@a.test', 'member'], [TECH2, 't2@a.test', 'member'],
  [OWNER_B, 'owner@b.test', 'owner'], [TECH_B, 'tb@b.test', 'member'], [TECH_NOEMP, 'ne@a.test', 'member']]) {
  await db.exec(`INSERT INTO auth.users VALUES ('${id}', '${email}'); INSERT INTO public.profiles VALUES ('${id}', '${email}', '${role}');`);
}
await db.exec(`
  INSERT INTO public.team_members (id, account_owner_id, user_id, member_email, member_name) VALUES
    ('${TM1}', '${OWNER}', '${TECH1}', 't1@a.test', 'Maria Gonzalez'),
    ('${TM2}', '${OWNER}', '${TECH2}', 't2@a.test', 'Sam Okafor'),
    ('${TM_B}', '${OWNER_B}', '${TECH_B}', 'tb@b.test', 'Bella Brown'),
    ('${TM_NOEMP}', '${OWNER}', '${TECH_NOEMP}', 'ne@a.test', 'No Employee');
  INSERT INTO public.employees (id, user_id, team_member_id, full_name) VALUES
    ('${EMP1}', '${OWNER}', '${TM1}', 'Maria Gonzalez'), ('${EMP2}', '${OWNER}', '${TM2}', 'Sam Okafor'), ('${EMP_B}', '${OWNER_B}', '${TM_B}', 'Bella Brown');
  INSERT INTO public.jobs (id, user_id, customer_name, address, service_type, scheduled_datetime, assigned_technician_id) VALUES
    ('${JOB_MINE}', '${OWNER}', 'Joan Whitfield', '12 Secret Street', 'AC repair', now(), '${TM1}'),
    ('${JOB_OTHER}', '${OWNER}', 'Other Customer', '99 Other Road', 'Furnace', now(), '${TM2}'),
    ('${JOB_CREW}', '${OWNER}', 'Crew Customer', '5 Crew Lane', 'Install', now(), '${TM2}'),
    ('${JOB_TOMORROW}', '${OWNER}', 'Later Customer', '1 Later Way', 'Tune-up', now() + interval '2 days', '${TM1}'),
    ('${JOB_B}', '${OWNER_B}', 'B Customer', '7 B Street', 'Drain', now(), '${TM_B}');
  INSERT INTO public.job_technician_assignments VALUES ('${JOB_CREW}', '${TM1}', 'helper');
`);

await db.exec(file('20271009000000_tech_time_clock.sql'));
ok('real time clock migration applies', true);
const mig = file('20290312000101_kiosk_mode.sql');
await db.exec(mig);
ok('kiosk migration applies cleanly', true);
const rerun = await db.exec(mig).then(() => null, (e) => String(e.message ?? e));
ok('kiosk migration is re-runnable', rerun === null, String(rerun).slice(0, 300));

// ---------------------------------------------------------------- privileges
const publicFns = ['kiosk_pair(text)', 'kiosk_roster(text)', 'kiosk_unlock(text,uuid,text)', 'kiosk_state(text,text)', 'kiosk_act(text,text,text,uuid,uuid)', 'kiosk_lock(text,text)'];
const ownerFns = ['create_kiosk_device(text,integer,integer)', 'update_kiosk_device(uuid,text,integer,integer)', 'reissue_kiosk_pairing(uuid)', 'revoke_kiosk_device(uuid)', 'list_kiosk_people()', 'set_kiosk_pin(uuid,text)', 'clear_kiosk_pin(uuid)'];
const internalFns = ['_kiosk_hash(text)', '_kiosk_random_token()', '_kiosk_pairing_code()', '_kiosk_tz(uuid)', '_kiosk_throttle_hit(text,integer,integer)', '_kiosk_pin_is_acceptable(text)', '_kiosk_manage_owner()', '_kiosk_session(text,text)', '_kiosk_state(uuid,uuid,text)'];
const priv = async (f) => (await rows(`SELECT has_function_privilege('anon', 'public.${f}', 'EXECUTE') a, has_function_privilege('authenticated', 'public.${f}', 'EXECUTE') u`))[0];
for (const f of publicFns) { const r = await priv(f); ok(`privileges ${f.split('(')[0]}: anon + authenticated`, r.a && r.u, JSON.stringify(r)); }
for (const f of ownerFns) { const r = await priv(f); ok(`privileges ${f.split('(')[0]}: authenticated only`, r.u && !r.a, JSON.stringify(r)); }
for (const f of internalFns) { const r = await priv(f); ok(`privileges internal ${f.split('(')[0]}: no client role`, !r.u && !r.a, JSON.stringify(r)); }
for (const t of ['kiosk_pins', 'kiosk_sessions', 'kiosk_throttle']) {
  ok(`anon cannot read ${t}`, /permission denied/.test(await errAs('anon', null, `SELECT * FROM public.${t}`) ?? ''));
  ok(`authenticated cannot read ${t}`, /permission denied/.test(await errAs('authenticated', OWNER, `SELECT * FROM public.${t}`) ?? ''));
}
ok('authenticated cannot read token_hash', /permission denied/.test(await errAs('authenticated', OWNER, 'SELECT token_hash FROM public.kiosk_devices') ?? ''));
ok('anon cannot read devices', /permission denied/.test(await errAs('anon', null, 'SELECT id FROM public.kiosk_devices') ?? ''));
ok('RLS enabled on all kiosk tables', (await rows(`SELECT count(*)::int n FROM pg_class WHERE relname IN ('kiosk_devices','kiosk_pins','kiosk_sessions','kiosk_throttle') AND relrowsecurity`))[0].n === 4);

// ---------------------------------------------------------------- management is owner-only
ok('technician cannot create a device', /42501|Only the account owner/.test(await errAs('authenticated', TECH1, `SELECT * FROM public.create_kiosk_device('Shop')`) ?? ''));
ok('anon cannot create a device', /permission denied/.test(await errAs('anon', null, `SELECT * FROM public.create_kiosk_device('Shop')`) ?? ''));
const created = await as('authenticated', OWNER, async () => (await db.query(`SELECT * FROM public.create_kiosk_device('Shop tablet', 60, 300)`)).rows[0]);
ok('owner creates a device with an 8-char pairing code', /^[A-HJ-NP-Z2-9]{8}$/.test(created.pairing_code), JSON.stringify(created));
const DEV = created.device_id;
ok('pairing code is not stored in clear', (await rows(`SELECT count(*)::int n FROM public.kiosk_devices WHERE pairing_code_hash = ${q(created.pairing_code)}`))[0].n === 0);
ok('owner sees only own devices (no hashes)', (await as('authenticated', OWNER, () => rows('SELECT id, name FROM public.kiosk_devices'))).length === 1);
ok('other tenant sees none', (await as('authenticated', OWNER_B, () => rows('SELECT id FROM public.kiosk_devices'))).length === 0);
ok('invalid timings rejected by CHECK', /check|violates/i.test(await errAs('authenticated', OWNER, `SELECT * FROM public.create_kiosk_device('X', 5, 300)`) ?? ''));

// ---------------------------------------------------------------- PIN policy
for (const bad of ['0000', '1234', '4321', '1111', '123456', '98765', 'abcd', '12', '123456789', '']) {
  const e = await errAs('authenticated', OWNER, `SELECT public.set_kiosk_pin('${TM1}', ${q(bad)})`);
  ok(`weak or malformed PIN rejected: "${bad}"`, /22023|PIN must be/.test(e ?? ''), String(e));
}
ok('cross-tenant: owner A cannot set PIN for tenant B tech', /not found|P0002/.test(await errAs('authenticated', OWNER, `SELECT public.set_kiosk_pin('${TM_B}', '2580')`) ?? ''));
ok('technician cannot set PINs', /42501|Only the account owner/.test(await errAs('authenticated', TECH1, `SELECT public.set_kiosk_pin('${TM1}', '2580')`) ?? ''));
ok('tech without payroll employee cannot get a PIN', /not found|P0002/.test(await errAs('authenticated', OWNER, `SELECT public.set_kiosk_pin('${TM_NOEMP}', '2580')`) ?? ''));
ok('owner sets PIN 1', (await call('authenticated', OWNER, `SELECT public.set_kiosk_pin('${TM1}', '2580')`)) === true);
ok('owner sets PIN 2', (await call('authenticated', OWNER, `SELECT public.set_kiosk_pin('${TM2}', '7391')`)) === true);
await db.exec(`INSERT INTO public.kiosk_pins (team_member_id, user_id, pin_hash) VALUES ('${TM_B}', '${OWNER_B}', extensions.crypt('4826', extensions.gen_salt('bf', 4)))`);
const hashes = await rows('SELECT pin_hash FROM public.kiosk_pins');
ok('PINs are stored as bcrypt hashes, never in clear', hashes.every((h) => /^\$2[aby]\$/.test(h.pin_hash)) && !hashes.some((h) => ['2580', '7391', '4826'].includes(h.pin_hash)));
const people = await as('authenticated', OWNER, () => rows('SELECT * FROM public.list_kiosk_people()'));
ok('list_kiosk_people is tenant scoped and shows PIN state', people.length === 3 && !people.some((p) => p.team_member_id === TM_B) && people.find((p) => p.team_member_id === TM1).has_pin === true && people.find((p) => p.team_member_id === TM_NOEMP).has_employee === false);

// ---------------------------------------------------------------- pairing
const pair = async (c) => call('anon', null, `SELECT public.kiosk_pair(${q(c)})`);
ok('wrong pairing code refused', (await pair('ZZZZZZZZ')).code === 'invalid_code');
ok('malformed pairing code refused', (await pair('abc')).code === 'invalid_code');
const paired = await pair(created.pairing_code.slice(0, 4) + '-' + created.pairing_code.slice(4).toLowerCase());
ok('pairing accepts the code case-insensitively with a dash and returns a 64-hex token', paired.ok === true && /^[0-9a-f]{64}$/.test(paired.token), JSON.stringify(paired));
const TOKEN = paired.token;
ok('device token is stored hashed only', (await rows(`SELECT count(*)::int n FROM public.kiosk_devices WHERE token_hash = ${q(TOKEN)}`))[0].n === 0 && (await rows('SELECT token_hash FROM public.kiosk_devices WHERE token_hash IS NOT NULL')).length === 1);
ok('pairing code is single use', (await pair(created.pairing_code)).code === 'invalid_code');
await db.exec(`UPDATE public.kiosk_throttle SET attempts = 20 WHERE bucket = 'pair'`);
ok('pairing is throttled globally', (await pair('AAAAAAAA')).code === 'throttled');
await db.exec(`DELETE FROM public.kiosk_throttle WHERE bucket = 'pair'`);
const expiredDev = await as('authenticated', OWNER, async () => (await db.query(`SELECT * FROM public.create_kiosk_device('Expired', 60, 300)`)).rows[0]);
await db.exec(`UPDATE public.kiosk_devices SET pairing_expires_at = now() - interval '1 minute' WHERE id = '${expiredDev.device_id}'`);
ok('expired pairing code refused', (await pair(expiredDev.pairing_code)).code === 'invalid_code');

// ---------------------------------------------------------------- roster
const roster = (t) => call('anon', null, `SELECT public.kiosk_roster(${q(t)})`);
ok('unknown token -> NULL', (await roster('f'.repeat(64))) === null);
ok('malformed token -> NULL', (await roster('nope')) === null);
let r = await roster(TOKEN);
ok('roster shows short names only for PIN holders of this tenant', r.people.map((p) => p.label).sort().join('|') === 'Maria G.|Sam O.', JSON.stringify(r));
ok('roster never carries other tenant people', !JSON.stringify(r).includes(TM_B));
ok('roster carries no emails or full names', !/@|Gonzalez|Okafor/.test(JSON.stringify(r)));

// ---------------------------------------------------------------- unlock + lockout
const unlock = (tm, pin, token = TOKEN) => call('anon', null, `SELECT public.kiosk_unlock(${q(token)}, ${q(tm)}, ${q(pin)})`);
ok('wrong PIN -> invalid_credentials', (await unlock(TM1, '1357')).code === 'invalid_credentials');
ok('unknown member returns the same code as a wrong PIN', (await unlock(U(999), '1357')).code === 'invalid_credentials');
ok('other tenant tech on this device -> same generic code', (await unlock(TM_B, '4826')).code === 'invalid_credentials');
ok('tech without PIN -> same generic code', (await unlock(TM_NOEMP, '2580')).code === 'invalid_credentials');
ok('malformed PIN -> invalid_credentials (no crash)', (await unlock(TM1, "1' OR '1'='1")).code === 'invalid_credentials');
for (let i = 0; i < 3; i++) await unlock(TM1, '1357'); // 1 earlier failure + 3 = 4; malformed PINs are not counted
const lockRes = await unlock(TM1, '1357');
ok('5th failure locks the technician with retryAfterSeconds', lockRes.code === 'locked' && lockRes.retryAfterSeconds > 0 && lockRes.retryAfterSeconds <= 300, JSON.stringify(lockRes));
ok('correct PIN is refused while locked', (await unlock(TM1, '2580')).code === 'locked');
ok('another technician is unaffected', (await unlock(TM2, '7391')).ok === true);
await db.exec(`UPDATE public.kiosk_pins SET locked_until = now() - interval '1 second' WHERE team_member_id = '${TM1}'`);
const un1 = await unlock(TM1, '2580');
ok('correct PIN works after the lock expires', un1.ok === true && /^[0-9a-f]{64}$/.test(un1.session), JSON.stringify(un1).slice(0, 200));
ok('success resets the failure counter', (await rows(`SELECT failed_count FROM public.kiosk_pins WHERE team_member_id = '${TM1}'`))[0].failed_count === 0);
ok('only one live session per device (previous person logged out)', (await rows(`SELECT count(*)::int n FROM public.kiosk_sessions WHERE device_id = '${DEV}' AND revoked_at IS NULL`))[0].n === 1);
const S1 = un1.session;
ok('session token stored hashed only', (await rows(`SELECT count(*)::int n FROM public.kiosk_sessions WHERE token_hash = ${q(S1)}`))[0].n === 0);
ok('unlock never leaks the PIN or hash in the response', !JSON.stringify(un1).includes('2580') && !/\$2[aby]\$/.test(JSON.stringify(un1)));

// device-level lockout across members
await db.exec(`UPDATE public.kiosk_devices SET fail_count = 14, fail_window_started_at = now() WHERE id = '${DEV}'`);
await unlock(U(998), '1357');
ok('device locks after 15 failures in the window', (await unlock(TM2, '7391')).code === 'device_locked');
await db.exec(`UPDATE public.kiosk_devices SET locked_until = NULL, fail_count = 0, fail_window_started_at = NULL WHERE id = '${DEV}'`);

// ---------------------------------------------------------------- state
const state = (t, s) => call('anon', null, `SELECT public.kiosk_state(${q(t)}, ${q(s)})`);
let st = await state(TOKEN, S1);
ok('state: person + shift closed', st.person.id === TM1 && st.shift.open === false, JSON.stringify(st).slice(0, 200));
const jobIds = st.jobs.map((j) => j.id).sort();
ok("state: only today's own + crew jobs", jobIds.join() === [JOB_MINE, JOB_CREW].sort().join(), JSON.stringify(jobIds));
ok('state: PII-light (short customer name, no address)', st.jobs.find((j) => j.id === JOB_MINE).customer === 'Joan W.' && !/Secret Street|address|Whitfield/.test(JSON.stringify(st)));
ok('state: wrong session -> NULL', (await state(TOKEN, 'a'.repeat(64))) === null);
ok('state: wrong device token -> NULL', (await state('b'.repeat(64), S1)) === null);

// ---------------------------------------------------------------- actions
const act = (action, job = null, req = null, s = S1) => call('anon', null, `SELECT public.kiosk_act(${q(TOKEN)}, ${q(s)}, ${q(action)}, ${job ? q(job) : 'NULL'}, ${q(req ?? crypto.randomUUID())})`);
const REQ1 = crypto.randomUUID();
let a = await act('clock_in', null, REQ1);
ok('clock_in applies, shift is open', a.ok === true && a.state.shift.open === true, JSON.stringify(a));
const shifts = await rows(`SELECT * FROM public.time_shifts WHERE team_member_id = '${TM1}'`);
ok('shift row is correct: owner scoped, server time, kiosk provenance, no GPS', shifts.length === 1 && shifts[0].user_id === OWNER && shifts[0].in_gps_error === 'kiosk_device' && shifts[0].in_lat === null);
const dup = await act('clock_in', null, REQ1);
ok('same request id is idempotent (duplicate, still one shift)', dup.duplicate === true && dup.ok === true && (await rows(`SELECT count(*)::int n FROM public.time_shifts WHERE team_member_id = '${TM1}'`))[0].n === 1, JSON.stringify(dup));
a = await act('clock_in');
ok('second clock_in with a new request is rejected', a.ok === false && a.code === 'tc_already_clocked_in', JSON.stringify(a));
a = await act('break_start');
ok('break_start', a.ok === true && a.state.shift.onBreak === true);
a = await act('break_start');
ok('double break_start rejected', a.ok === false && a.code === 'tc_already_on_break');
a = await act('break_end');
ok('break_end', a.ok === true && a.state.shift.onBreak === false);
a = await act('start_job', JOB_MINE);
ok('start_job on own job', a.ok === true && a.state.shift.currentJobId === JOB_MINE, JSON.stringify(a).slice(0, 200));
a = await act('start_job', JOB_CREW);
ok('start_job on crew job (helper)', a.ok === true && a.state.shift.currentJobId === JOB_CREW);
a = await act('start_job', JOB_OTHER);
ok("start_job on a colleague's job is refused", a.ok === false && a.code === 'tc_invalid_job', JSON.stringify(a));
a = await act('start_job', JOB_B);
ok('start_job on another tenant job is refused', a.ok === false && a.code === 'tc_invalid_job');
a = await act('start_job', null);
ok('start_job without a job is refused', a.ok === false && a.code === 'tc_invalid_job');
a = await act('clear_job');
ok('clear_job returns to non-job time', a.ok === true && a.state.shift.currentJobId === null);
a = await act('hack_the_planet');
ok('unknown action rejected', a.ok === false && a.code === 'tc_invalid_event');
ok('missing request id rejected', (await call('anon', null, `SELECT public.kiosk_act(${q(TOKEN)}, ${q(S1)}, 'clock_out', NULL, NULL)`)).code === 'tc_invalid_event');
await db.exec(`UPDATE public.time_shifts SET clock_in_at = clock_in_at - interval '2 hours' WHERE team_member_id = '${TM1}' AND status = 'open';
  UPDATE public.time_shift_jobs SET started_at = started_at - interval '2 hours' WHERE shift_id IN (SELECT id FROM public.time_shifts WHERE team_member_id = '${TM1}' AND status = 'open') AND started_at = (SELECT min(started_at) FROM public.time_shift_jobs j2 WHERE j2.shift_id = time_shift_jobs.shift_id);`);
a = await act('clock_out');
ok('clock_out closes the shift', a.ok === true && a.state.shift.open === false, JSON.stringify(a).slice(0, 200));
ok('payroll timesheet written by the existing writer', (await rows(`SELECT count(*)::int n FROM public.timesheets WHERE employee_id = '${EMP1}' AND notes LIKE 'Time clock%'`))[0].n >= 1);
a = await act('clock_out');
ok('clock_out with no open shift is rejected', a.ok === false && a.code === 'tc_no_open_shift');

// ---------------------------------------------------------------- lock / expiry / revocation
ok('kiosk_lock ends the session', (await call('anon', null, `SELECT public.kiosk_lock(${q(TOKEN)}, ${q(S1)})`)) === true);
ok('locked session is dead for state', (await state(TOKEN, S1)) === null);
ok('locked session is dead for actions', (await act('clock_in')).code === 'session_ended');

let s2 = (await unlock(TM2, '7391')).session;
await db.exec(`UPDATE public.kiosk_sessions SET last_activity_at = now() - interval '10 minutes' WHERE revoked_at IS NULL`);
ok('idle session is refused server-side', (await state(TOKEN, s2)) === null);
s2 = (await unlock(TM2, '7391')).session;
await db.exec(`UPDATE public.kiosk_sessions SET expires_at = now() - interval '1 second' WHERE revoked_at IS NULL`);
ok('absolute lifetime is enforced', (await state(TOKEN, s2)) === null);

s2 = (await unlock(TM2, '7391')).session;
ok('fresh session works', (await state(TOKEN, s2)) !== null);
await db.exec(`UPDATE public.team_members SET invite_status = 'pending', deactivated_at = now() WHERE id = '${TM2}'`);
ok('deactivating a technician ends the live session at once', (await state(TOKEN, s2)) === null);
ok('deactivated technician disappears from the roster', !(await roster(TOKEN)).people.some((p) => p.label === 'Sam O.'));
await db.exec(`UPDATE public.team_members SET invite_status = 'active', deactivated_at = NULL WHERE id = '${TM2}'`);

const s1b = (await unlock(TM1, '2580')).session;
ok('clearing a PIN ends the live session', (await call('authenticated', OWNER, `SELECT public.clear_kiosk_pin('${TM1}')`)) === true && (await state(TOKEN, s1b)) === null);
ok('cleared PIN cannot unlock', (await unlock(TM1, '2580')).code === 'invalid_credentials');
await call('authenticated', OWNER, `SELECT public.set_kiosk_pin('${TM1}', '2580')`);

ok('other tenant owner cannot revoke my device', (await call('authenticated', OWNER_B, `SELECT public.revoke_kiosk_device('${DEV}')`).catch(() => 'err')) !== true);
const s1c = (await unlock(TM1, '2580')).session;
ok('owner revokes the device', (await call('authenticated', OWNER, `SELECT public.revoke_kiosk_device('${DEV}')`)) === true);
ok('revoked device: roster NULL', (await roster(TOKEN)) === null);
ok('revoked device: state NULL', (await state(TOKEN, s1c)) === null);
ok('revoked device: unlock refused', (await unlock(TM1, '2580')).code === 'invalid_device');
ok('revoked device: token no longer stored', (await rows(`SELECT token_hash FROM public.kiosk_devices WHERE id = '${DEV}'`))[0].token_hash === null);

// ---------------------------------------------------------------- audit
const audit = await rows(`SELECT action, actor_email, metadata::text m FROM public.audit_log WHERE user_id = '${OWNER}'`);
const actions = new Set(audit.map((x) => x.action));
for (const x of ['kiosk_device_created', 'kiosk_device_paired', 'kiosk_unlock', 'kiosk_unlock_failed', 'kiosk_clock_in', 'kiosk_clock_out', 'kiosk_pin_set', 'kiosk_pin_cleared', 'kiosk_device_revoked']) {
  ok(`audit event recorded: ${x}`, actions.has(x));
}
ok('audit rows never contain PINs, tokens or hashes', !audit.some((x) => /2580|7391|1357|\$2[aby]\$|[0-9a-f]{64}/.test(x.m + (x.actor_email ?? ''))));
ok('kiosk audit rows are attributed to the device, not a person', audit.filter((x) => x.action.startsWith('kiosk_clock')).every((x) => x.actor_email === 'kiosk:Shop tablet'));
ok('no audit rows leaked into the other tenant', (await rows(`SELECT count(*)::int n FROM public.audit_log WHERE user_id = '${OWNER_B}'`))[0].n === 0);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
