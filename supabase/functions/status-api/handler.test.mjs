// Run: npm run test:scripts:status-api   (Node >= 22.18 strips TypeScript natively)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStatusHandler, FRESH_MS, STALE_MAX_MS } from './handler.ts';
import * as contract from './contract.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '../../..');

const SUMMARY = { generated_at: '2026-11-26T09:00:00Z', status: 'operational', components: [], active_incidents: [], scheduled_maintenance: [] };
const LIST = { generated_at: '2026-11-26T09:00:00Z', window_days: 90, incidents: [], next_cursor: null };
const UUID = '3f0a6a52-6c0e-4c53-9a4d-0b8f0c6c1d11';
const CURSOR = `2026-11-20T10:00:00.123456Z_${UUID}`;

function setup({ guard = async () => null, rpc } = {}) {
  const state = { t: 1_000_000, calls: [], logs: [], n: 0 };
  const defaultRpc = async (fn) => ({ data: fn === 'public_status_summary_v1' ? { ...SUMMARY, generated_at: `t${state.n++}` } : LIST, error: null });
  const handler = createStatusHandler({
    rpc: async (fn, args) => { state.calls.push({ fn, args }); return (rpc ?? defaultRpc)(fn, args, state); },
    guard,
    now: () => state.t,
    requestId: () => 'req-1',
    log: (e) => state.logs.push(e),
  });
  return { state, handler };
}
const get = (path, headers = {}, method = 'GET') => new Request(`https://edge.test${path}`, { method, headers });
const json = async (res) => JSON.parse(await res.text());

test('OPTIONS answers CORS preflight without touching the limiter or database', async () => {
  let guarded = false;
  const { handler, state } = setup({ guard: async () => { guarded = true; return null; } });
  const res = await handler(get('/status-api/v1/summary', {}, 'OPTIONS'));
  assert.equal(res.status, 204);
  assert.equal(res.headers.get('access-control-allow-origin'), '*');
  assert.match(res.headers.get('access-control-allow-methods'), /GET/);
  assert.equal(guarded, false);
  assert.equal(state.calls.length, 0);
});

test('write methods are 405 with an Allow header', async () => {
  const { handler, state } = setup();
  for (const m of ['POST', 'PUT', 'PATCH', 'DELETE']) {
    const res = await handler(get('/status-api/v1/summary', {}, m));
    assert.equal(res.status, 405, m);
    assert.equal(res.headers.get('allow'), 'GET, HEAD, OPTIONS');
    assert.equal((await json(res)).error, 'method_not_allowed');
  }
  assert.equal(state.calls.length, 0);
});

test('a rate-limited client gets the limiter response and nothing else runs', async () => {
  const blocked = new Response('{"error":"rate_limited"}', { status: 429, headers: { 'Retry-After': '42' } });
  const { handler, state } = setup({ guard: async () => blocked });
  for (const path of ['/status-api/v1/summary', '/status-api/v1/incidents?days=zzz', '/nope']) {
    const res = await handler(get(path));
    assert.equal(res.status, 429, path);
    assert.equal(res.headers.get('retry-after'), '42');
  }
  assert.equal(state.calls.length, 0);
});

test('routing accepts only /v1/summary and /v1/incidents behind at most one known prefix', async () => {
  for (const ok of ['/v1/summary', '/status-api/v1/summary', '/status/v1/summary', '/status-api/v1/incidents', '/status-api/v1/summary/']) {
    assert.ok(contract.resolveRoute(ok), ok);
  }
  for (const bad of ['/', '/v1', '/v1/', '/v1/summary/x', '/v1/other', '/other/v1/summary', '/a/b/v1/summary', '/status-api/v2/summary', '/status-api/v1/Summary', '/v1/incidents/abc']) {
    assert.equal(contract.resolveRoute(bad), null, bad);
  }
  const { handler, state } = setup();
  const res = await handler(get('/status-api/v1/nope'));
  assert.equal(res.status, 404);
  assert.equal((await json(res)).error, 'not_found');
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.equal(state.calls.length, 0);
});

test('summary takes no parameters (stops cache-busting and probing)', async () => {
  const { handler, state } = setup();
  for (const q of ['?x=1', '?_=123456', '?days=7']) {
    const res = await handler(get(`/status-api/v1/summary${q}`));
    assert.equal(res.status, 400, q);
    assert.equal((await json(res)).error, 'bad_request');
  }
  assert.equal(state.calls.length, 0);
});

test('incidents query validation rejects every malformed value before the database', async () => {
  const { handler, state } = setup();
  const bad = [
    'days=0', 'days=91', 'days=-1', 'days=abc', 'days=1.5', 'days=1e2', 'days=',
    'limit=0', 'limit=101', 'limit=ten',
    'days=1&days=2', 'limit=1&limit=2', 'state=all&state=active',
    'cursor=garbage', `cursor=${CURSOR}x`, 'cursor=2026-13-45T10:00:00.123456Z_' + UUID, `cursor=${UUID}`,
    'component=Voice-AI', 'component=a', `component=${'a'.repeat(65)}`, "component=voice-ai';drop table x;--", 'component=../etc',
    'state=bogus', 'state=ALL',
    'region=eu', 'before=2026-01-01', 'offset=5',
  ];
  for (const q of bad) {
    const res = await handler(get(`/status-api/v1/incidents?${q}`));
    assert.equal(res.status, 400, q);
    const body = await json(res);
    assert.equal(body.error, 'bad_request', q);
    assert.ok(body.message.length < 200, q);
  }
  assert.equal(state.calls.length, 0);
});

test('incidents defaults and explicit values reach the RPC exactly', async () => {
  const { handler, state } = setup();
  assert.equal((await handler(get('/status-api/v1/incidents'))).status, 200);
  assert.deepEqual(state.calls[0], {
    fn: 'public_status_incidents_v1',
    args: { p_days: 90, p_limit: 25, p_before_ts: null, p_before_id: null, p_component: null, p_state: 'all' },
  });
  await handler(get(`/status-api/v1/incidents?days=30&limit=100&component=voice-ai&state=active&cursor=${CURSOR}`));
  assert.deepEqual(state.calls[1].args, {
    p_days: 30, p_limit: 100, p_before_ts: '2026-11-20T10:00:00.123456Z', p_before_id: UUID, p_component: 'voice-ai', p_state: 'active',
  });
});

test('200 carries cache, validator, CORS and hardening headers; body is the RPC payload', async () => {
  const { handler } = setup();
  const res = await handler(get('/status-api/v1/summary'));
  assert.equal(res.status, 200);
  assert.match(res.headers.get('cache-control'), /^public, max-age=30, s-maxage=60, stale-while-revalidate=300/);
  assert.match(res.headers.get('etag'), /^W\/"[0-9a-f]{24}"$/);
  assert.equal(res.headers.get('content-type'), 'application/json; charset=utf-8');
  assert.equal(res.headers.get('access-control-allow-origin'), '*');
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('x-request-id'), 'req-1');
  assert.equal(res.headers.get('x-status-stale'), null);
  assert.equal((await json(res)).status, 'operational');
});

test('conditional requests: 304 on a matching ETag (weak, strong or *), 200 otherwise', async () => {
  const { handler } = setup();
  const etag = (await handler(get('/status-api/v1/summary'))).headers.get('etag');
  for (const inm of [etag, etag.replace(/^W\//, ''), `"x", ${etag}`, '*']) {
    const res = await handler(get('/status-api/v1/summary', { 'If-None-Match': inm }));
    assert.equal(res.status, 304, inm);
    assert.equal(await res.text(), '');
    assert.equal(res.headers.get('etag'), etag);
    assert.match(res.headers.get('cache-control'), /max-age=30/);
  }
  assert.equal((await handler(get('/status-api/v1/summary', { 'If-None-Match': 'W/"other"' }))).status, 200);
});

test('ETag ignores generated_at, so it is stable while the data is unchanged', async () => {
  const { handler, state } = setup();
  const a = (await handler(get('/status-api/v1/summary'))).headers.get('etag');
  state.t += FRESH_MS + 1; // forces a second RPC whose generated_at differs
  const b = (await handler(get('/status-api/v1/summary'))).headers.get('etag');
  assert.equal(state.calls.length, 2);
  assert.equal(a, b);
});

test('HEAD returns the headers without a body', async () => {
  const { handler } = setup();
  const res = await handler(get('/status-api/v1/summary', {}, 'HEAD'));
  assert.equal(res.status, 200);
  assert.equal(await res.text(), '');
  assert.ok(res.headers.get('etag'));
});

test('the memo absorbs bursts: one RPC per key per fresh window', async () => {
  const { handler, state } = setup();
  for (let i = 0; i < 25; i++) await handler(get('/status-api/v1/summary'));
  assert.equal(state.calls.length, 1);
  await handler(get('/status-api/v1/incidents?limit=5'));
  assert.equal(state.calls.length, 2); // different key
  state.t += FRESH_MS + 1;
  await handler(get('/status-api/v1/summary'));
  assert.equal(state.calls.length, 3);
});

test('database failure serves the last good payload (flagged stale), then 503 after the stale window', async () => {
  let failing = false;
  const { handler, state } = setup({ rpc: async () => (failing ? { data: null, error: { message: 'connection refused to 10.0.0.5' } } : { data: SUMMARY, error: null }) });
  assert.equal((await handler(get('/status-api/v1/summary'))).status, 200);

  failing = true;
  state.t += FRESH_MS + 1;
  const stale = await handler(get('/status-api/v1/summary'));
  assert.equal(stale.status, 200);
  assert.equal(stale.headers.get('x-status-stale'), '1');
  assert.equal(stale.headers.get('cache-control'), 'public, max-age=10');

  state.t += STALE_MAX_MS; // now older than the stale window
  const down = await handler(get('/status-api/v1/summary'));
  assert.equal(down.status, 503);
  assert.equal(down.headers.get('retry-after'), '30');
  assert.equal(down.headers.get('cache-control'), 'no-store');
  const text = await down.text();
  assert.ok(!text.includes('10.0.0.5') && !text.includes('refused'), 'internal error text must not leak');
  assert.ok(state.logs.some((l) => l.event === 'status_rpc_failed' && l.reason === 'db_error'));
});

test('a cold failure, a thrown RPC and a malformed payload are all 503 without internals', async () => {
  for (const rpc of [
    async () => ({ data: null, error: { message: 'boom secret' } }),
    async () => { throw new Error('boom secret'); },
    async () => ({ data: { unexpected: true }, error: null }),
    async () => ({ data: [1, 2], error: null }),
    async () => ({ data: null, error: null }),
  ]) {
    const { handler } = setup({ rpc });
    const res = await handler(get('/status-api/v1/summary'));
    assert.equal(res.status, 503);
    assert.ok(!(await res.text()).includes('secret'));
  }
});

test('limiter outage policy lives in the guard: a guard that returns null lets the request through', async () => {
  const { handler } = setup({ guard: async () => null });
  assert.equal((await handler(get('/status-api/v1/summary'))).status, 200);
});

/* ---------------- contract + published spec ---------------- */

test('the generated OpenAPI spec is valid and describes exactly the two GET operations', () => {
  const spec = contract.buildOpenApiSpec();
  assert.deepEqual(contract.validateSpec(spec), []);
  const ops = Object.entries(spec.paths).flatMap(([p, m]) => Object.keys(m).map((k) => `${k.toUpperCase()} ${p}`)).sort();
  assert.deepEqual(ops, ['GET /incidents', 'GET /summary']);
  for (const op of Object.values(spec.paths).flatMap((m) => Object.values(m))) assert.deepEqual(op.security, []);
});

test('published public/openapi-status.json equals the contract output (no drift)', () => {
  const published = readFileSync(resolve(ROOT, 'public/openapi-status.json'), 'utf8');
  assert.equal(published, contract.serializeSpec(contract.buildOpenApiSpec(contract.PUBLIC_SERVER_URL)));
});

test('spec limits are the same constants the validator enforces', () => {
  const spec = contract.buildOpenApiSpec();
  const p = Object.fromEntries(spec.paths['/incidents'].get.parameters.map((x) => [x.name, x.schema]));
  assert.equal(p.days.maximum, contract.WINDOW_DAYS);
  assert.equal(p.limit.maximum, contract.MAX_LIMIT);
  assert.equal(p.limit.default, contract.DEFAULT_LIMIT);
  assert.deepEqual(p.state.enum, [...contract.INCIDENT_STATE_FILTERS]);
});

test('public schemas never declare private fields', () => {
  const text = JSON.stringify(contract.buildOpenApiSpec().components.schemas);
  for (const forbidden of ['region', 'dedupe_key', 'source', 'user_id', 'tenant', 'phone', 'created_by', 'email']) {
    assert.ok(!new RegExp(`"${forbidden}"`).test(text), forbidden);
  }
});

/* ---------------- migration invariants (static; SQL itself needs a database) ---------------- */

const migration = readFileSync(resolve(ROOT, 'supabase/migrations/20290312000101_public_status_api_v1.sql'), 'utf8');

test('migration: RLS on the new table, functions are SECURITY DEFINER with a pinned search_path', () => {
  assert.match(migration, /ALTER TABLE public\.status_components ENABLE ROW LEVEL SECURITY/);
  assert.match(migration, /CREATE POLICY sc_operator_all/);
  for (const fn of ['public_status_summary_v1\\(\\)', 'public_status_incidents_v1\\(']) {
    const block = migration.slice(migration.search(new RegExp(`CREATE OR REPLACE FUNCTION public\\.${fn}`)));
    const head = block.slice(0, block.indexOf('$$'));
    assert.match(head, /SECURITY DEFINER/);
    assert.match(head, /SET search_path = public/);
  }
});

test('migration: functions are executable by service_role only', () => {
  assert.match(migration, /REVOKE ALL ON FUNCTION public\.public_status_summary_v1\(\) FROM PUBLIC, anon, authenticated/);
  assert.match(migration, /GRANT EXECUTE ON FUNCTION public\.public_status_summary_v1\(\) TO service_role/);
  assert.match(migration, /REVOKE ALL ON FUNCTION public\.public_status_incidents_v1\(integer, integer, timestamptz, uuid, text, text\) FROM PUBLIC, anon, authenticated/);
  assert.match(migration, /GRANT EXECUTE ON FUNCTION public\.public_status_incidents_v1\(integer, integer, timestamptz, uuid, text, text\) TO service_role/);
  assert.ok(!/GRANT EXECUTE[^;]*\bTO\b[^;]*\b(anon|authenticated|PUBLIC)\b/.test(migration));
});

test('migration: idempotent (no bare CREATE TABLE/INDEX/POLICY, seed uses ON CONFLICT)', () => {
  assert.ok(!/CREATE TABLE (?!IF NOT EXISTS)/.test(migration));
  assert.ok(!/CREATE INDEX (?!IF NOT EXISTS)/.test(migration));
  assert.match(migration, /DROP POLICY IF EXISTS sc_operator_all/);
  assert.match(migration, /ON CONFLICT \(id\) DO NOTHING/);
  assert.ok(!/\bCREATE (TEMP|TEMPORARY) TABLE\b/i.test(migration), 'STABLE functions cannot create tables');
});

test('migration: output JSON never includes private columns', () => {
  const keys = [...migration.matchAll(/jsonb_build_object\(([\s\S]*?)\)\s*(?:ORDER BY|AS|,\s*'|\)|;)/g)].flatMap((m) => [...m[1].matchAll(/'([a-z_0-9]+)',/g)].map((k) => k[1]));
  assert.ok(keys.includes('uptime_percent') && keys.includes('next_cursor'));
  for (const forbidden of ['region', 'dedupe_key', 'source', 'user_id', 'tenant_user_id', 'created_by', 'sink_token', 'target_number']) {
    assert.ok(!keys.includes(forbidden), forbidden);
  }
});

test('migration: sorts after every other migration and uses a real UTC version', () => {
  const versions = readdirSync(resolve(ROOT, 'supabase/migrations')).map((f) => f.slice(0, 14)).filter((v) => /^\d{14}$/.test(v));
  const mine = '20290312000101';
  assert.ok(versions.includes(mine));
  assert.equal(versions.filter((v) => v === mine).length, 1, 'version must be unique');
  assert.ok(versions.every((v) => v <= mine));
});

test('migration: component catalog matches the six components on /status', () => {
  const page = readFileSync(resolve(ROOT, 'src/pages/StatusPage.tsx'), 'utf8');
  const ids = [...page.matchAll(/id: '([a-z-]+)',\n\s+name:/g)].map((m) => m[1]);
  assert.equal(ids.length, 6);
  for (const id of ids) assert.match(migration, new RegExp(`\\('${id}', `), id);
});
