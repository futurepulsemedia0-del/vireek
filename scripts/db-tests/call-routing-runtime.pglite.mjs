#!/usr/bin/env node
// Executes the REAL supabase/migrations/20270501000000_call_routing.sql followed by 20290404000000_call_routing_runtime.sql
// against an in-process Postgres (PGlite) and asserts: server-side validation, publish/rollback RPCs, guard against direct
// writes to `published`, append-only history, audit rows, cross-tenant isolation, pending-member lockout, decision-log
// privileges, retention helper and the territories permission gate.
//
//   npm i -D @electric-sql/pglite      (dev-only; same convention as the other *.pglite.mjs scripts)
//   node scripts/db-tests/call-routing-runtime.pglite.mjs
//
// Limits: PGlite is real Postgres (WASM) but not Supabase. auth.* and roles are stubbed; profiles, team_members, custom_roles,
// audit_log, feature_flags and territories are minimal stand-ins that keep the repository's column names. get_account_owner_id(),
// log_audit_event() and can_manage_service_areas() are extracted VERBATIM from their real migrations (regex), not re-written.
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const file = (n) => readFileSync(new URL(`../../supabase/migrations/${n}`, import.meta.url), 'utf8');
const extractFn = (migration, name) => {
  const m = new RegExp(`CREATE OR REPLACE FUNCTION public\\.${name}\\([\\s\\S]*?\\$\\$;`).exec(file(migration));
  if (!m) throw new Error(`function ${name} not found in ${migration}`);
  return m[0];
};

const db = new PGlite();
let failed = 0;
const ok = (name, cond, extra = '') => { if (cond) console.log(`PASS  ${name}`); else { failed++; console.log(`FAIL  ${name} ${extra}`); } };
const rows = async (sql) => (await db.query(sql)).rows;
const err = async (sql) => { try { await db.query(sql); return null; } catch (e) { return `${e.code ?? ''}|${String(e.message ?? e)}`; } };
const as = async (role, uid, fn) => {
  await db.exec(`SET ROLE ${role}; SELECT set_config('test.uid', '${uid ?? ''}', false);`);
  try { return await fn(); } finally { await db.exec(`RESET ROLE; SELECT set_config('test.uid', '', false);`); }
};
const asUser = (uid, fn) => as('authenticated', uid, fn);
const U = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const OWNER_A = U(1), ADMIN_A = U(2), MEMBER_A = U(3), PENDING_A = U(4), TECH_A = U(5), OWNER_B = U(6), NOPERM_A = U(7);
const TM_PHONE = U(101), TM_B = U(102);

await db.exec(`
  CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN BYPASSRLS;
  CREATE SCHEMA auth;
  GRANT USAGE ON SCHEMA public, auth TO anon, authenticated, service_role;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon, authenticated, service_role;
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid', true), '')::uuid $$;
  CREATE TABLE auth.users (id uuid PRIMARY KEY, email text);
  CREATE TABLE public.profiles (id uuid PRIMARY KEY, email text, role text NOT NULL DEFAULT 'owner');
  CREATE TABLE public.custom_roles (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), permissions jsonb NOT NULL DEFAULT '{}');
  CREATE TABLE public.team_members (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), account_owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    user_id uuid, member_email text, member_name text, member_phone text, role text NOT NULL DEFAULT 'technician',
    invite_status text NOT NULL DEFAULT 'pending', permissions jsonb NOT NULL DEFAULT '{}', custom_role_id uuid REFERENCES public.custom_roles(id));
  CREATE TABLE public.audit_log (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, actor_id uuid, actor_email text,
    action text NOT NULL, target_table text, target_id text, created_at timestamptz NOT NULL DEFAULT now());
  CREATE TABLE public.feature_flags (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), key text NOT NULL UNIQUE, name text NOT NULL,
    description text, enabled boolean NOT NULL DEFAULT false, rollout_pct integer NOT NULL DEFAULT 0);
  CREATE TABLE public.territories (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL DEFAULT auth.uid(), name text NOT NULL,
    center_latitude double precision NOT NULL DEFAULT 0, center_longitude double precision NOT NULL DEFAULT 0);
`);
await db.exec(extractFn('20260821101104_create_profiles_and_team_members.sql', 'get_account_owner_id'));
await db.exec(extractFn('20260831090000_notifications_and_audit_log.sql', 'log_audit_event'));
await db.exec(extractFn('20270402000000_service_areas.sql', 'can_manage_service_areas'));
await db.exec(extractFn('20280301000000_pbx_ivr_auto_attendant.sql', 'pbx_valid_destination'));
await db.exec(`
  ALTER TABLE public.territories ENABLE ROW LEVEL SECURITY;
  CREATE POLICY "select_own_territories" ON public.territories FOR SELECT TO authenticated USING (user_id = public.get_account_owner_id());
  CREATE POLICY "insert_own_territories" ON public.territories FOR INSERT TO authenticated WITH CHECK (user_id = public.get_account_owner_id());
  CREATE POLICY "update_own_territories" ON public.territories FOR UPDATE TO authenticated USING (user_id = public.get_account_owner_id());
  CREATE POLICY "delete_own_territories" ON public.territories FOR DELETE TO authenticated USING (user_id = public.get_account_owner_id());
`);

const users = [
  [OWNER_A, 'owner-a@x.test', 'owner'], [ADMIN_A, 'admin-a@x.test', 'staff'], [MEMBER_A, 'member-a@x.test', 'staff'],
  [PENDING_A, 'pending-a@x.test', 'staff'], [TECH_A, 'tech-a@x.test', 'staff'], [OWNER_B, 'owner-b@x.test', 'owner'], [NOPERM_A, 'noperm-a@x.test', 'staff'],
];
for (const [id, email, role] of users) {
  await db.exec(`INSERT INTO auth.users VALUES ('${id}', '${email}');`);
  if (role === 'owner') await db.exec(`INSERT INTO public.profiles (id, email, role) VALUES ('${id}', '${email}', 'owner');`);
}
await db.exec(`
  INSERT INTO public.team_members (id, account_owner_id, user_id, member_email, member_name, member_phone, role, invite_status, permissions) VALUES
   ('${TM_PHONE}', '${OWNER_A}', '${ADMIN_A}', 'admin-a@x.test', 'Maria', '+15125550101', 'admin', 'active', '{"can_manage_numbers": true}'),
   (gen_random_uuid(), '${OWNER_A}', '${MEMBER_A}', 'member-a@x.test', 'Sam', '+15125550102', 'dispatcher', 'active', '{"can_manage_numbers": true}'),
   (gen_random_uuid(), '${OWNER_A}', '${PENDING_A}', 'pending-a@x.test', 'Pat', NULL, 'dispatcher', 'pending', '{"can_manage_numbers": true}'),
   (gen_random_uuid(), '${OWNER_A}', '${TECH_A}', 'tech-a@x.test', 'Tess', '+15125550103', 'technician', 'active', '{}'),
   (gen_random_uuid(), '${OWNER_A}', '${NOPERM_A}', 'noperm-a@x.test', 'Nia', NULL, 'dispatcher', 'active', '{"can_manage_numbers": false}'),
   ('${TM_B}', '${OWNER_B}', NULL, 'b-member@x.test', 'Bob', '+15125550999', 'technician', 'active', '{}');
`);
// get_account_owner_id() resolves team members by e-mail through auth.users (real function); PENDING/TECH/NOPERM share that path.

// ------------------------------------------------------------ pre-existing published row (backfill path)
await db.exec(file('20270501000000_call_routing.sql'));
ok('base call_routing migration applies (real file)', true);
const legacyCfg = {
  schemaVersion: 1, timezone: 'America/Chicago', departments: [], voicemail: { greeting: 'hi', transcribe: true },
  rules: [], fallback: { kind: 'ai', ringSeconds: 20 },
};
await db.query(`INSERT INTO public.call_routing_configs (account_owner_id, draft, published, published_version, published_at, published_by)
                VALUES ('${OWNER_B}', $1::jsonb, $1::jsonb, 3, now(), '${OWNER_B}')`, [JSON.stringify(legacyCfg)]);

const migration = file('20290404000000_call_routing_runtime.sql');
await db.exec(migration);
ok('runtime migration applies cleanly', true);
const rerun = await db.exec(migration).then(() => null, (e) => String(e.message ?? e));
ok('runtime migration is re-runnable', rerun === null, String(rerun).slice(0, 300));

ok('backfill created version row for already-published config', (await rows(`SELECT version FROM call_routing_versions WHERE account_owner_id='${OWNER_B}'`)).map((r) => r.version).join() === '3');
ok('three flags registered and OFF', (await rows(`SELECT key, enabled FROM feature_flags WHERE key IN ('call_routing_runtime','call_routing_live','call_routing_preai') ORDER BY key`)).length === 3 && (await rows(`SELECT 1 FROM feature_flags WHERE key LIKE 'call_routing_%' AND enabled`)).length === 0);
ok('pbx_valid_destination accepts routing and still validates the rest', (await rows(`SELECT pbx_valid_destination('{"type":"routing"}') a, pbx_valid_destination('{"type":"ai"}') b, pbx_valid_destination('{"type":"external","number":"+15125550123"}') c, pbx_valid_destination('{"type":"external","number":"5125550123"}') d, pbx_valid_destination('{"type":"ivr"}') e, pbx_valid_destination('{"type":"nope"}') f, pbx_valid_destination(NULL) g`)).map((r) => [r.a, r.b, r.c, r.d, r.e, r.f, r.g].join()).join() === 'true,true,true,false,false,false,true');

const cfg = (over = {}) => ({
  schemaVersion: 1, timezone: 'America/Chicago',
  departments: [{ id: 'dept_1', name: 'Dispatch', memberIds: [TM_PHONE], ringStrategy: 'sequential' }],
  rules: [
    { id: 'rule_e', kind: 'emergency', name: 'Emergency', enabled: true, languages: [], departmentId: null, hoursState: 'closed', target: { kind: 'member', memberId: TM_PHONE, ringSeconds: 25 }, overflow: { kind: 'phone', phone: '+15125550123', ringSeconds: 20 } },
    { id: 'rule_h', kind: 'hours', name: 'After hours', enabled: true, languages: [], departmentId: null, hoursState: 'closed', target: { kind: 'ai', ringSeconds: 20 }, overflow: null },
  ],
  fallback: { kind: 'department', departmentId: 'dept_1', ringSeconds: 20 },
  voicemail: { greeting: 'Leave a message.', transcribe: true },
  ...over,
});
const q = (json) => `'${JSON.stringify(json).replace(/'/g, "''")}'::jsonb`;
const publish = (uid, json, ver, upd = 'NULL') => asUser(uid, () => err(`SELECT call_routing_publish(${q(json)}, ${ver}, ${upd})`));

// ------------------------------------------------------------ authorization
ok('no JWT user -> publish rejected', /28000/.test(await as('authenticated', null, () => err(`SELECT call_routing_publish(${q(cfg())}, 0)`)) ?? ''));
ok('member without can_manage_numbers cannot publish', /42501/.test((await publish(NOPERM_A, cfg(), 0)) ?? ''));
ok('technician cannot publish', /42501/.test((await publish(TECH_A, cfg(), 0)) ?? ''));
ok('member with permission but invite pending cannot publish (hardened gate)', /42501/.test((await publish(PENDING_A, cfg(), 0)) ?? ''));
ok('anon cannot execute publish', /permission denied/i.test((await as('anon', null, () => err(`SELECT call_routing_publish(${q(cfg())}, 0)`))) ?? ''));

// ------------------------------------------------------------ server-side validation
const bad = async (json, re, label) => { const e = (await publish(ADMIN_A, json, 0)) ?? ''; ok(`validation rejects: ${label} (SQLSTATE 22023)`, re.test(e) && /22023/.test(e) && !/22P02/.test(e), e.slice(0, 160)); };
await bad(cfg({ fallback: { kind: 'phone', phone: '5125550123', ringSeconds: 20 } }), /22023.*E\.164/s, 'non-E.164 fallback phone');
await bad(cfg({ fallback: { kind: 'phone', phone: '+15125550123', ringSeconds: 99 } }), /5-60/, 'ring time 99');
await bad(cfg({ fallback: { kind: 'member', memberId: TM_B, ringSeconds: 20 } }), /does not exist in this account/, 'member of ANOTHER tenant');
await bad(cfg({ fallback: { kind: 'member', memberId: 'not-a-uuid', ringSeconds: 20 } }), /does not exist in this account/, 'garbage member id');
await bad(cfg({ fallback: { kind: 'department', departmentId: 'ghost', ringSeconds: 20 } }), /department does not exist/, 'ghost department');
await bad(cfg({ timezone: 'Mars/Olympus' }), /time zone is not valid/, 'unknown time zone');
await bad(cfg({ timezone: "UTC'; DROP TABLE x;--" }), /time zone is not valid/, 'injection-shaped time zone');
await bad(cfg({ schemaVersion: 2 }), /schemaVersion/, 'schemaVersion 2');
await bad(cfg({ rules: [{ ...cfg().rules[0], kind: 'bogus' }] }), /unknown rule kind/, 'unknown rule kind');
await bad(cfg({ rules: [cfg().rules[0], { ...cfg().rules[0] }] }), /duplicated/, 'duplicate rule id');
await bad(cfg({ rules: [{ id: 'l', kind: 'language', name: 'Lang', enabled: true, languages: [], departmentId: null, hoursState: 'closed', target: { kind: 'ai', ringSeconds: 20 }, overflow: null }] }), /pick 1-20 languages/, 'language rule without languages');
await bad(cfg({ voicemail: { greeting: 'x'.repeat(501), transcribe: true } }), /greeting/, 'greeting 501 chars');
await bad(cfg({ departments: [{ id: 'a', name: 'Same', memberIds: [], ringStrategy: 'sequential' }, { id: 'b', name: 'same', memberIds: [], ringStrategy: 'sequential' }] }), /unique/, 'duplicate department names');
await bad([1, 2, 3], /object/, 'array instead of object');
ok('disabled rule with broken target is allowed (mirrors client)', (await publish(ADMIN_A, cfg({ rules: [{ ...cfg().rules[0], enabled: false, target: { kind: 'phone', phone: 'x', ringSeconds: 20 } }] }), 0)) === null);
// that publish was version 1; reset by publishing the real config as version 2
// ------------------------------------------------------------ happy path, locking, history, audit
let rec = (await rows(`SELECT published_version, updated_at FROM call_routing_configs WHERE account_owner_id='${OWNER_A}'`))[0];
ok('first publish created version 1', rec.published_version === 1);
ok('stale expected version -> conflict 40001', /40001/.test((await publish(ADMIN_A, cfg(), 0)) ?? ''));
ok('stale expected updated_at -> conflict 40001', /40001/.test((await publish(ADMIN_A, cfg(), 1, `'2000-01-01T00:00:00Z'`)) ?? ''));
ok('publish v2 with correct version + updated_at', (await publish(ADMIN_A, cfg(), 1, `'${rec.updated_at.toISOString()}'`)) === null);
ok('members with permission (active) can publish too', (await publish(MEMBER_A, cfg({ voicemail: { greeting: 'v3', transcribe: false } }), 2)) === null);
const hist = await rows(`SELECT version, action, rolled_back_from FROM call_routing_versions WHERE account_owner_id='${OWNER_A}' ORDER BY version`);
ok('history has versions 1,2,3', hist.map((h) => h.version).join() === '1,2,3');
const audit = await rows(`SELECT action, actor_id, target_id FROM audit_log WHERE user_id='${OWNER_A}' ORDER BY created_at, target_id`);
ok('audit_log has one row per publish with the real actor', audit.length === 3 && audit.every((a) => a.action === 'call_routing.publish') && audit[2].actor_id === MEMBER_A);

// ------------------------------------------------------------ guard against direct writes
ok('direct UPDATE of published by authenticated is blocked', /42501/.test((await asUser(ADMIN_A, () => err(`UPDATE call_routing_configs SET published = ${q(cfg())} WHERE account_owner_id='${OWNER_A}'`))) ?? ''));
ok('direct UPDATE of published_version is blocked', /42501/.test((await asUser(ADMIN_A, () => err(`UPDATE call_routing_configs SET published_version = 99 WHERE account_owner_id='${OWNER_A}'`))) ?? ''));
ok('draft can still be saved directly', (await asUser(ADMIN_A, () => err(`UPDATE call_routing_configs SET draft = ${q(cfg({ voicemail: { greeting: 'draft only', transcribe: true } }))} WHERE account_owner_id='${OWNER_A}'`))) === null);
ok('draft save does not change published (published still the v3 config)', (await rows(`SELECT published->'voicemail'->>'greeting' AS g FROM call_routing_configs WHERE account_owner_id='${OWNER_A}'`))[0].g === 'v3');
ok('direct INSERT carrying published is blocked', /42501/.test((await asUser(OWNER_B, () => err(`DELETE FROM call_routing_configs WHERE account_owner_id='${OWNER_B}'`).then(() => err(`INSERT INTO call_routing_configs (account_owner_id, draft, published, published_version) VALUES ('${OWNER_B}', ${q(cfg())}, ${q(cfg())}, 1)`)))) ?? ''));
ok('service role (no JWT user) may still write published (ops/backfill path)', await as('service_role', null, async () => (await rows(`UPDATE call_routing_configs SET published_version = published_version WHERE account_owner_id='${OWNER_A}' RETURNING 1`)).length === 1));

await db.exec('BEGIN');
await db.exec(`SELECT set_config('test.uid', '${ADMIN_A}', true)`);
const cur = (await rows(`SELECT published_version v FROM call_routing_configs WHERE account_owner_id='${OWNER_A}'`))[0].v;
await db.exec(`SELECT call_routing_publish(${q(cfg({ voicemail: { greeting: 'tx', transcribe: true } }))}, ${cur})`);
ok('RPC marker does not leak: a direct write later in the SAME transaction is still blocked', /42501/.test((await err(`UPDATE call_routing_configs SET published_version = 99 WHERE account_owner_id='${OWNER_A}'`)) ?? ''));
await db.exec('ROLLBACK');
await db.exec(`SELECT set_config('test.uid', '', false)`);

// ------------------------------------------------------------ rollback
ok('rollback to current version rejected', /22023/.test((await asUser(ADMIN_A, () => err(`SELECT call_routing_rollback(3, 3)`))) ?? ''));
ok('rollback to missing version rejected', /P0002/.test((await asUser(ADMIN_A, () => err(`SELECT call_routing_rollback(42, 3)`))) ?? ''));
ok('rollback with stale expected version -> conflict', /40001/.test((await asUser(ADMIN_A, () => err(`SELECT call_routing_rollback(1, 2)`))) ?? ''));
ok('rollback 3 -> 1 succeeds as version 4', (await asUser(ADMIN_A, () => err(`SELECT call_routing_rollback(2, 3)`))) === null);
const after = (await rows(`SELECT published_version, published->'voicemail'->>'greeting' AS g, draft->'voicemail'->>'greeting' AS d FROM call_routing_configs WHERE account_owner_id='${OWNER_A}'`))[0];
ok('rollback restored v2 config into published AND draft', after.published_version === 4 && after.g === 'Leave a message.' && after.d === 'Leave a message.');
ok('rollback recorded with rolled_back_from', (await rows(`SELECT action, rolled_back_from FROM call_routing_versions WHERE account_owner_id='${OWNER_A}' AND version=4`))[0].rolled_back_from === 2);
ok('rollback audited', (await rows(`SELECT 1 FROM audit_log WHERE action='call_routing.rollback' AND user_id='${OWNER_A}'`)).length === 1);

// team change after a version was live: rollback is re-validated against today's team
await db.exec(`DELETE FROM team_members WHERE id='${TM_PHONE}'`);
ok('rollback to a version whose member was deleted is rejected', /22023.*team member/s.test((await asUser(OWNER_A, () => err(`SELECT call_routing_rollback(2, 4)`))) ?? ''));

// ------------------------------------------------------------ history is append-only
ok('UPDATE on history blocked even for superuser', /append-only/.test((await err(`UPDATE call_routing_versions SET version = version + 100`)) ?? ''));
ok('DELETE with an end-user session blocked (defence in depth, even if privileges drifted)', await (async () => {
  await db.exec(`SELECT set_config('test.uid', '${ADMIN_A}', false)`);
  const e = await err(`DELETE FROM call_routing_versions WHERE account_owner_id='${OWNER_A}'`);
  await db.exec(`SELECT set_config('test.uid', '', false)`);
  return /append-only/.test(e ?? '');
})());
ok('authenticated has no DELETE privilege on history', /permission denied/i.test((await asUser(ADMIN_A, () => err(`DELETE FROM call_routing_versions`))) ?? ''));
ok('authenticated has no INSERT on history', /permission denied/i.test((await asUser(ADMIN_A, () => err(`INSERT INTO call_routing_versions (account_owner_id, version, config, action) VALUES ('${OWNER_A}', 99, ${q(cfg())}, 'publish')`))) ?? ''));

// ------------------------------------------------------------ tenant isolation
ok('tenant B cannot read tenant A history', (await asUser(OWNER_B, () => rows(`SELECT 1 FROM call_routing_versions WHERE account_owner_id='${OWNER_A}'`))).length === 0);
ok('tenant B sees only its own history', (await asUser(OWNER_B, () => rows(`SELECT version FROM call_routing_versions`))).map((r) => r.version).join() === '3');
ok('team member without permission sees no history', (await asUser(NOPERM_A, () => rows(`SELECT 1 FROM call_routing_versions`))).length === 0);
ok('pending member sees no history', (await asUser(PENDING_A, () => rows(`SELECT 1 FROM call_routing_versions`))).length === 0);

// ------------------------------------------------------------ decision log
ok('authenticated cannot INSERT decisions', /permission denied/i.test((await asUser(ADMIN_A, () => err(`INSERT INTO call_routing_decisions (account_owner_id, mode, decision_kind, legacy_source) VALUES ('${OWNER_A}','shadow','ai','none')`))) ?? ''));
const ins = (call, mode = 'shadow') => `INSERT INTO call_routing_decisions (account_owner_id, vapi_call_id, mode, config_version, decision_kind, legacy_source, destination_last4) VALUES ('${OWNER_A}', '${call}', '${mode}', 4, 'phone', 'forwarding', '0123')`;
ok('service role can INSERT decisions', await as('service_role', null, async () => (await err(ins('call_1'))) === null));
ok('duplicate (call, mode) is rejected by unique index (replay-safe)', /duplicate key|unique/i.test((await as('service_role', null, () => err(ins('call_1')))) ?? ''));
ok('ON CONFLICT (account_owner_id, vapi_call_id, mode, stage) DO NOTHING infers the index (PostgREST upsert ignoreDuplicates)', await as('service_role', null, async () => (await err(ins('call_1').replace(/$/, ' ON CONFLICT (account_owner_id, vapi_call_id, mode, stage) DO NOTHING'))) === null));
ok('same call + mode at another stage is a separate row (transfer vs pre_ai vs pbx)', await as('service_role', null, async () => (await err(`INSERT INTO call_routing_decisions (account_owner_id, vapi_call_id, mode, stage, config_version, decision_kind, legacy_source) VALUES ('${OWNER_A}', 'call_1', 'shadow', 'pre_ai', 4, 'ai', 'none')`)) === null));
ok('unknown stage rejected', /check/i.test((await err(`INSERT INTO call_routing_decisions (account_owner_id, stage, mode, decision_kind, legacy_source) VALUES ('${OWNER_A}','bogus','shadow','ai','none')`)) ?? ''));
ok('NULL call ids are never deduplicated', await as('service_role', null, async () => (await err(ins('x').replace("'x'", 'NULL'))) === null && (await err(ins('x').replace("'x'", 'NULL'))) === null));
ok('same call in live mode is a different row', await as('service_role', null, async () => (await err(ins('call_1', 'live'))) === null));
ok('destination_last4 cannot hold a full number', /check/i.test((await err(`INSERT INTO call_routing_decisions (account_owner_id, mode, decision_kind, legacy_source, destination_last4) VALUES ('${OWNER_A}','shadow','phone','none','+15125550123')`)) ?? ''));
ok('manager reads own decisions', (await asUser(OWNER_A, () => rows(`SELECT 1 FROM call_routing_decisions`))).length === 5);
ok('tenant B cannot read tenant A decisions', (await asUser(OWNER_B, () => rows(`SELECT 1 FROM call_routing_decisions`))).length === 0);
ok('purge: authenticated cannot call', /permission denied/i.test((await asUser(OWNER_A, () => err(`SELECT call_routing_purge_decisions(90)`))) ?? ''));
ok('purge: below 7 days refused', /22023/.test((await as('service_role', null, () => err(`SELECT call_routing_purge_decisions(1)`))) ?? ''));
await db.exec(`UPDATE call_routing_decisions SET created_at = now() - interval '100 days' WHERE vapi_call_id='call_1' AND mode='shadow'`);
ok('purge deletes only rows past retention', (await as('service_role', null, async () => (await rows(`SELECT call_routing_purge_decisions(90) AS n`))[0].n)) === 2);

// ------------------------------------------------------------ account erasure still works (cascade through append-only trigger)
await db.exec(`DELETE FROM profiles WHERE id='${OWNER_B}'`);
ok('erasing an account cascades history + decisions despite append-only trigger', (await rows(`SELECT 1 FROM call_routing_versions WHERE account_owner_id='${OWNER_B}'`)).length === 0);

// ------------------------------------------------------------ erase_user_rows coverage (catalog: base tables with a uuid user_id)
const cat = await rows(`SELECT c.table_name FROM information_schema.columns c JOIN information_schema.tables t USING (table_schema, table_name)
  WHERE c.table_schema='public' AND c.column_name='user_id' AND c.data_type='uuid' AND t.table_type='BASE TABLE'
    AND c.table_name IN ('call_routing_configs','call_routing_versions','call_routing_decisions') ORDER BY 1`);
ok('catalog sees user_id on all three routing tables', cat.map((r) => r.table_name).join() === 'call_routing_configs,call_routing_decisions,call_routing_versions');
ok('user_id mirrors account_owner_id and is not writable', /non-DEFAULT|generated/i.test((await err(`INSERT INTO call_routing_decisions (account_owner_id, user_id, mode, decision_kind, legacy_source) VALUES ('${OWNER_A}', '${OWNER_B}', 'shadow', 'ai', 'none')`)) ?? ''));
await as('service_role', null, async () => {
  for (const t of ['call_routing_decisions', 'call_routing_versions', 'call_routing_configs']) await db.exec(`DELETE FROM public.${t} WHERE user_id = '${OWNER_A}'`);
});
ok('catalog-style delete (server session) removes history, decisions and config', (await rows(`SELECT (SELECT count(*) FROM call_routing_versions WHERE user_id='${OWNER_A}')::int + (SELECT count(*) FROM call_routing_decisions WHERE user_id='${OWNER_A}')::int + (SELECT count(*) FROM call_routing_configs WHERE user_id='${OWNER_A}')::int AS n`))[0].n === 0);

// ------------------------------------------------------------ territories gate (Advanced Routing)
const ter = (uid, sql) => asUser(uid, () => err(sql));
ok('owner can create territory', (await ter(OWNER_A, `INSERT INTO territories (name) VALUES ('North')`)) === null);
ok('technician can no longer create territory', /row-level security/i.test((await ter(TECH_A, `INSERT INTO territories (user_id, name) VALUES ('${OWNER_A}', 'Hack')`)) ?? ''));
ok('technician cannot update territory (0 rows)', (await asUser(TECH_A, () => rows(`UPDATE territories SET name='x' RETURNING id`))).length === 0);
ok('technician cannot delete territory (0 rows)', (await asUser(TECH_A, () => rows(`DELETE FROM territories RETURNING id`))).length === 0);
ok('technician can still READ territories', (await asUser(TECH_A, () => rows(`SELECT 1 FROM territories`))).length === 1);
ok('owner can update territory', (await asUser(OWNER_A, () => rows(`UPDATE territories SET name='North 2' RETURNING id`))).length === 1);
ok('owner cannot move a territory to another tenant (WITH CHECK)', /row-level security/i.test((await ter(OWNER_A, `UPDATE territories SET user_id='${OWNER_B}'`)) ?? ''));

console.log(failed === 0 ? '\nALL PASSED' : `\n${failed} FAILED`);
process.exit(failed === 0 ? 0 : 1);
