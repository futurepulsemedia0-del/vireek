// node --test scripts/gameday/gameday.test.mjs   (no network, no Deno, no database: fakes only)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { percentile, pgEnvFromUrl, runChaos, runDbLatency, runWebhook } from './gameday.mjs';
import { SCENARIOS, UNWIRED_CHAOS_FAULTS, WIRED_CHAOS_FAULTS, byId } from './lib/scenarios.mjs';

// ---- fake clock: sleep() advances time, so loops finish instantly
const clock = () => { let t = 0; return { now: () => t, sleep: async (ms) => { t += ms; } }; };

function fakeAdmin({ levels, failOn } = {}) {
  const calls = []; let i = 0;
  return { calls, call: async (b) => {
    calls.push(b);
    if (failOn && failOn(b)) throw new Error('boom');
    if (b.action === 'status') return { platform_level: levels[Math.min(i++, levels.length - 1)] };
    return { ok: true };
  } };
}

test('chaos: PASSED when the ladder reaches the expected level, fault is cleared, ladder recovers', async () => {
  const c = clock(), a = fakeAdmin({ levels: [0, 1, 2, 2, 0] });
  const r = await runChaos(byId('engine_down'), { call: a.call, ...c });
  assert.equal(r.status, 'PASSED');
  assert.ok(r.detectSeconds !== null && r.recoverSeconds !== null);
  assert.deepEqual(a.calls.filter((x) => x.action === 'set_chaos').map((x) => x.active), [true, false]);
});

test('chaos: FAILED (and still cleaned up) when the ladder never reacts', async () => {
  const c = clock(), a = fakeAdmin({ levels: [0] });
  const r = await runChaos(byId('engine_down'), { call: a.call, ...c, detectMs: 60_000 });
  assert.equal(r.status, 'FAILED');
  assert.equal(a.calls.filter((x) => x.action === 'set_chaos' && x.active === false).length, 1);
});

test('chaos: an error while polling still clears the fault', async () => {
  const c = clock(), a = fakeAdmin({ levels: [0], failOn: (b) => b.action === 'status' });
  const active = new Set();
  const r = await runChaos(byId('engine_down'), { call: a.call, ...c, activeFaults: active });
  assert.equal(r.status, 'FAILED');
  assert.equal(active.size, 0);
  assert.ok(a.calls.some((x) => x.action === 'set_chaos' && x.active === false));
});

test('chaos: failed cleanup is reported loudly and the fault stays registered', async () => {
  const c = clock(), a = fakeAdmin({ levels: [2], failOn: (b) => b.action === 'set_chaos' && b.active === false });
  const active = new Set();
  const r = await runChaos(byId('engine_down'), { call: a.call, ...c, activeFaults: active });
  assert.equal(r.status, 'FAILED');
  assert.match(r.notes.join(' '), /CLEANUP FAILED/);
  assert.ok(active.has('engine_down'));
});

test('chaos: carrier_down must NOT move the ladder; observe-only scenarios never pass or fail', async () => {
  const c1 = clock();
  assert.equal((await runChaos(byId('carrier_down'), { call: fakeAdmin({ levels: [0, 0, 0] }).call, ...c1, detectMs: 30_000 })).status, 'PASSED');
  const c2 = clock();
  assert.equal((await runChaos(byId('carrier_down'), { call: fakeAdmin({ levels: [0, 2, 2, 0] }).call, ...c2, detectMs: 30_000 })).status, 'FAILED');
  const c3 = clock();
  assert.equal((await runChaos(byId('sms_down'), { call: fakeAdmin({ levels: [0, 0, 0] }).call, ...c3, detectMs: 30_000 })).status, 'OBSERVED');
});

const resp = (status, body) => async () => ({ status, json: async () => { if (body === undefined) throw new Error('no body'); return body; } });

test('webhook: app-level 401 passes, gateway-level 401 is INCONCLUSIVE, 5xx fails', async () => {
  const sc = byId('webhook_bad_secret');
  assert.equal((await runWebhook(sc, { base: 'https://x.supabase.co/functions/v1', fetchImpl: resp(401, { error: 'Unauthorized' }) })).status, 'PASSED');
  assert.equal((await runWebhook(sc, { base: 'https://x.supabase.co/functions/v1', fetchImpl: resp(401, { code: 401, message: 'Missing authorization header' }) })).status, 'INCONCLUSIVE');
  assert.equal((await runWebhook(sc, { base: 'https://x.supabase.co/functions/v1', fetchImpl: resp(500, { error: 'Server not configured' }) })).status, 'FAILED');
});

test('webhook: invalid JSON needs the secret, passes on 4xx, fails on 5xx', async () => {
  const sc = byId('webhook_invalid_json');
  assert.equal((await runWebhook(sc, { base: 'https://x.supabase.co/functions/v1', fetchImpl: resp(400, {}) })).status, 'BLOCKED');
  assert.equal((await runWebhook(sc, { base: 'https://x.supabase.co/functions/v1', secret: 's', fetchImpl: resp(400, {}) })).status, 'PASSED');
  assert.equal((await runWebhook(sc, { base: 'https://x.supabase.co/functions/v1', secret: 's', fetchImpl: resp(502, undefined) })).status, 'FAILED');
});

test('db latency: recovery is judged against baseline, sessions are always stopped', async () => {
  const c = clock(); let phase = 'base'; const stopped = [];
  const io = {
    ...c, sessions: 2, sleepSeconds: 10,
    probe: async () => ({ ok: true, ms: phase === 'during' ? 900 : 100 }),
    startSleeper: () => { phase = 'during'; const idx = stopped.length; stopped.push(false); return { done: Promise.resolve(), stop: () => { stopped[idx] = true; phase = 'after'; } }; },
  };
  const r = await runDbLatency(byId('db_latency'), io);
  assert.equal(r.status, 'PASSED');
  assert.ok(r.during.p95 > r.baseline.p95);
  assert.ok(stopped.every(Boolean));
});

test('db latency: FAILED when latency does not recover; BLOCKED when baseline probe never works', async () => {
  const c = clock();
  const bad = await runDbLatency(byId('db_latency'), { ...c, sessions: 1, sleepSeconds: 4, probe: async () => ({ ok: true, ms: 100 + c.now() / 10 }), startSleeper: () => ({ done: Promise.resolve(), stop() {} }) });
  assert.equal(bad.status, 'FAILED');
  const c2 = clock();
  assert.equal((await runDbLatency(byId('db_latency'), { ...c2, probe: async () => ({ ok: false, ms: 5 }), startSleeper: () => ({ done: Promise.resolve(), stop() {} }) })).status, 'BLOCKED');
});

test('helpers: percentile and pgEnvFromUrl (password goes to env, not argv)', () => {
  assert.equal(percentile([5, 1, 3, 2, 4], 50), 3);
  assert.equal(percentile([], 95), null);
  const e = pgEnvFromUrl('postgres://postgres:p%40ss@db.abc.supabase.co:5432/postgres');
  assert.deepEqual([e.PGHOST, e.PGUSER, e.PGPASSWORD, e.PGSSLMODE], ['db.abc.supabase.co', 'postgres', 'p@ss', 'require']);
});

// ---- drift guards against the real repo files
const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

test('drift: wired faults == CHAOS_TARGET keys in voice-health-tick; unwired faults are accepted by the admin function but not mapped', () => {
  const tick = read('supabase/functions/voice-health-tick/index.ts');
  const block = tick.match(/CHAOS_TARGET[^=]*=\s*\{([\s\S]*?)\n\};/)[1];
  const mapped = [...block.matchAll(/^\s{2}([a-z_]+):/gm)].map((m) => m[1]).sort();
  assert.deepEqual([...WIRED_CHAOS_FAULTS].sort(), mapped);
  const admin = read('supabase/functions/voice-resilience-admin/index.ts');
  const accepted = [...admin.match(/const FAULTS = new Set\(\[([^\]]*)\]/)[1].matchAll(/"([a-z_]+)"/g)].map((m) => m[1]);
  for (const f of [...WIRED_CHAOS_FAULTS, ...UNWIRED_CHAOS_FAULTS]) assert.ok(accepted.includes(f), `${f} not accepted by voice-resilience-admin`);
  for (const f of UNWIRED_CHAOS_FAULTS) assert.ok(!mapped.includes(f));
});

test('drift: no runnable chaos scenario uses an unwired fault; chaos scenarios are only wired faults', () => {
  for (const s of SCENARIOS.filter((x) => x.kind === 'chaos')) assert.ok(WIRED_CHAOS_FAULTS.includes(s.fault), s.id);
  assert.equal(new Set(SCENARIOS.map((s) => s.id)).size, SCENARIOS.length);
});

test('drift: every FMEA row cited by a scenario exists in docs/runbooks/voice-fmea.md; staging gate still exists server-side', () => {
  const rows = new Set([...read('docs/runbooks/voice-fmea.md').matchAll(/^\|\s*(\d+)\s*\|/gm)].map((m) => Number(m[1])));
  for (const s of SCENARIOS) for (const n of s.fmea) assert.ok(rows.has(n), `${s.id}: FMEA row ${n} missing`);
  assert.match(read('supabase/functions/voice-resilience-admin/index.ts'), /VOICE_CHAOS_ENABLED"\) !== "true"/);
  assert.match(read('supabase/functions/_shared/voice-resilience/runtime.ts'), /VOICE_CHAOS_ENABLED"\) !== "true"/);
});

test('webhook expectation is anchored in code: router answers 401 for bad secret and 405 for non-POST', () => {
  const router = read('supabase/functions/_shared/voice-hardening/router.ts');
  assert.match(router, /Method not allowed", ?\}?.*|Method not allowed/);
  assert.match(router, /Unauthorized"\s*},?\s*401|json\(\{ error: "Unauthorized" \}, 401\)/);
});
