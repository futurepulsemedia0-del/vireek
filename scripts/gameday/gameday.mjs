#!/usr/bin/env node
// scripts/gameday/gameday.mjs
//
// STAGING-ONLY game-day runner (provider timeouts, webhook failures, DB latency) built on the existing FMEA
// (docs/runbooks/voice-fmea.md). It changes no vendor state. Faults are either synthetic outcomes injected through
// voice-resilience-admin `set_chaos`, plain HTTP probes against staging, or pg_sleep sessions on the staging DB.
//
//   STAGING_PROJECT_REF=<ref> PRODUCTION_PROJECT_REFS=<prod-ref> \
//   STAGING_FUNCTIONS_URL=https://<ref>.supabase.co/functions/v1 STAGING_STAFF_JWT=<jwt> \
//   [STAGING_VAPI_SECRET=<staging secret>] [STAGING_DB_URL=postgres://...] \
//   node scripts/gameday/gameday.mjs --i-am-on-staging [--only id,id] [--list] [--dry-run]
//
// Exit: 0 = no FAILED scenario (BLOCKED / NOT RUN / MANUAL are reported, never counted as passed) | 1 = a scenario FAILED | 2 = guard refused.
// STATUS: written and unit-tested with fakes. NOT RUN against a real staging project.

import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { assertStaging } from './lib/staging-guard.mjs';
import { SCENARIOS, byId } from './lib/scenarios.mjs';

export const sleepReal = (ms) => new Promise((r) => setTimeout(r, ms));

export function percentile(values, p) {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.ceil((p / 100) * s.length) - 1))];
}

// ------------------------------------------------------------------ chaos (set_chaos + ladder level)
/** io: { call(body) -> json, sleep(ms), now(), detectMs, recoverMs, pollMs, activeFaults:Set } */
export async function runChaos(sc, io) {
  const { call, sleep, now = Date.now, detectMs = 8 * 60_000, recoverMs = 25 * 60_000, pollMs = 10_000, activeFaults = new Set() } = io;
  const out = { id: sc.id, fmea: sc.fmea, expectedLevel: sc.expectLevel, status: 'NOT RUN', detectSeconds: null, recoverSeconds: null, maxLevel: null, notes: [] };
  const level = async () => Number((await call({ action: 'status' })).platform_level);
  try {
    await call({ action: 'set_chaos', fault: sc.fault, minutes: 15, active: true });
    activeFaults.add(sc.fault);
    const t0 = now();
    let max = 0, detected = false;
    const window = sc.expectLevel === 0 || sc.expectLevel === null ? Math.min(detectMs, 3 * 60_000) : detectMs;
    while (now() - t0 < window) {
      const l = await level();
      max = Math.max(max, l);
      if (sc.expectLevel > 0 && l >= sc.expectLevel) { detected = true; out.detectSeconds = Math.round((now() - t0) / 1000); break; }
      await sleep(pollMs);
    }
    out.maxLevel = max;
    if (sc.expectLevel === null) { out.status = 'OBSERVED'; out.notes.push('no pass/fail: expected level unverified, record the observed max level'); }
    else if (sc.expectLevel === 0) { out.status = max === 0 ? 'PASSED' : 'FAILED'; if (max !== 0) out.notes.push(`ladder rose to L${max} but this fault must not move it`); }
    else out.status = detected ? 'PASSED' : 'FAILED';
  } catch (e) {
    out.status = 'FAILED';
    out.notes.push(`error: ${e instanceof Error ? e.message : String(e)}`);
  } finally {
    try {
      await call({ action: 'set_chaos', fault: sc.fault, minutes: 1, active: false });
      activeFaults.delete(sc.fault);
    } catch (e) {
      out.status = 'FAILED';
      out.notes.push(`CLEANUP FAILED, clear the fault by hand (set_chaos active:false, or unset VOICE_CHAOS_ENABLED): ${e instanceof Error ? e.message : e}`);
    }
  }
  if (!activeFaults.has(sc.fault)) { // skipped when cleanup failed: the fault may still be active
    try {
      const t1 = now();
      let rec = null;
      while (now() - t1 < recoverMs) { if ((await level()) === 0) { rec = Math.round((now() - t1) / 1000); break; } await sleep(pollMs); }
      out.recoverSeconds = rec;
      if (rec === null && out.status === 'PASSED') { out.status = 'FAILED'; out.notes.push('ladder did not return to L0 within the recovery window'); }
    } catch (e) { out.notes.push(`recovery check error: ${e instanceof Error ? e.message : e}`); }
  }
  return out;
}

// ------------------------------------------------------------------ webhook failure probes
export async function runWebhook(sc, { base, secret, fetchImpl = fetch }) {
  const url = `${base.replace(/\/$/, '')}/vapi-webhook`;
  const out = { id: sc.id, fmea: sc.fmea, status: 'NOT RUN', httpStatus: null, notes: [] };
  const send = async (init) => {
    const r = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(15_000) });
    let body = null; try { body = await r.json(); } catch { /* non-JSON body */ }
    return { status: r.status, body };
  };
  try {
    let r;
    if (sc.case === 'bad_secret') r = await send({ method: 'POST', headers: { 'Content-Type': 'application/json', 'x-vapi-secret': 'gameday-invalid-secret' }, body: '{}' });
    else if (sc.case === 'wrong_method') r = await send({ method: 'GET' });
    else if (sc.case === 'invalid_json') {
      if (!secret) { out.status = 'BLOCKED'; out.notes.push('STAGING_VAPI_SECRET not set'); return out; }
      r = await send({ method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${secret}` }, body: '{not json' });
    } else { out.status = 'FAILED'; out.notes.push(`unknown case ${sc.case}`); return out; }
    out.httpStatus = r.status;
    const appLevel = r.body && typeof r.body === 'object' && 'error' in r.body && !('code' in r.body);
    if (sc.case === 'invalid_json') out.status = r.status >= 400 && r.status < 500 ? 'PASSED' : 'FAILED';
    else if (r.status === 401 && !appLevel) { out.status = 'INCONCLUSIVE'; out.notes.push('401 came from the gateway (verify_jwt on?), not from the app'); }
    else out.status = r.status === (sc.case === 'wrong_method' ? 405 : 401) ? 'PASSED' : 'FAILED';
    if (out.status === 'FAILED') out.notes.push(`unexpected HTTP ${r.status}`);
  } catch (e) { out.status = 'FAILED'; out.notes.push(`error: ${e instanceof Error ? e.message : e}`); }
  return out;
}

// ------------------------------------------------------------------ DB latency / connection pressure
/** Converts a postgres URL into PG* env vars so the password never appears in argv (visible in `ps`). */
export function pgEnvFromUrl(urlString) {
  const u = new URL(urlString);
  return { PGHOST: u.hostname, PGPORT: u.port || '5432', PGUSER: decodeURIComponent(u.username), PGPASSWORD: decodeURIComponent(u.password), PGDATABASE: u.pathname.replace(/^\//, '') || 'postgres', PGSSLMODE: 'require', PGCONNECT_TIMEOUT: '10' };
}

/** io: { probe() -> {ms, ok}, startSleeper(seconds) -> {done:Promise, stop()}, sleep(ms), now(), sessions, sleepSeconds } */
export async function runDbLatency(sc, io) {
  const { probe, startSleeper, sleep, now = Date.now, sessions = sc.sessions, sleepSeconds = sc.sleepSeconds } = io;
  const out = { id: sc.id, fmea: sc.fmea, status: 'NOT RUN', sessions, sleepSeconds, baseline: null, during: null, after: null, notes: [] };
  const sample = async (n, gapMs) => { const ms = [], errors = []; for (let i = 0; i < n; i++) { const r = await probe(); (r.ok ? ms : errors).push(r.ms); await sleep(gapMs); } return { p50: percentile(ms, 50), p95: percentile(ms, 95), ok: ms.length, errors: errors.length }; };
  const sleepers = [];
  try {
    out.baseline = await sample(10, 500);
    if (!out.baseline.ok) { out.status = 'BLOCKED'; out.notes.push('probe never succeeded at baseline'); return out; }
    for (let i = 0; i < sessions; i++) sleepers.push(startSleeper(sleepSeconds));
    const t0 = now();
    const ms = [], errs = [];
    while (now() - t0 < sleepSeconds * 1000) { const r = await probe(); (r.ok ? ms : errs).push(r.ms); await sleep(2000); }
    out.during = { p50: percentile(ms, 50), p95: percentile(ms, 95), ok: ms.length, errors: errs.length };
    sleepers.forEach((s) => s.stop());
    await Promise.allSettled(sleepers.map((s) => s.done));
    await sleep(30_000);
    out.after = await sample(10, 500);
    const limit = Math.max(out.baseline.p95 * 2, out.baseline.p95 + 500);
    const recovered = out.after.ok > 0 && out.after.p95 <= limit;
    out.status = recovered ? 'PASSED' : 'FAILED';
    out.notes.push('PASSED means the probe recovered to <= max(2x, +500 ms) of baseline p95 after the sessions ended; degradation DURING the fault is recorded, not judged (no SLO set: TODO(owner)).');
    if (!recovered) out.notes.push(`after p95 ${out.after.p95} ms exceeds ${limit} ms`);
  } catch (e) { out.status = 'FAILED'; out.notes.push(`error: ${e instanceof Error ? e.message : e}`); }
  finally { sleepers.forEach((s) => s.stop()); }
  return out;
}

export function psqlSleeper(dbUrl) {
  return (seconds) => {
    const child = spawn('psql', ['-X', '-q', '-t', '-c', `select pg_sleep(${Number(seconds)})`], { env: { ...process.env, ...pgEnvFromUrl(dbUrl) }, stdio: 'ignore' });
    const done = new Promise((resolve) => { child.on('error', resolve); child.on('exit', resolve); });
    return { done, stop: () => { try { child.kill('SIGTERM'); } catch { /* already gone */ } } };
  };
}

// ------------------------------------------------------------------ CLI
async function main() {
  const argv = process.argv.slice(2), env = process.env;
  const flag = (n) => argv.includes(n);
  const val = (n) => (argv.includes(n) ? argv[argv.indexOf(n) + 1] : null);
  if (flag('--list')) { for (const s of SCENARIOS) console.log(`${s.id.padEnd(26)} ${s.kind.padEnd(8)} FMEA ${s.fmea.join(',')}  ${s.title}`); return 0; }

  const only = val('--only')?.split(',').map((s) => s.trim()).filter(Boolean) ?? null;
  const picked = only ? only.map((id) => byId(id) ?? (() => { console.error(`unknown scenario: ${id}`); process.exit(2); })()) : SCENARIOS;
  const needsDb = picked.some((s) => s.kind === 'db');
  const guard = assertStaging({ argv, env, targets: { functions: env.STAGING_FUNCTIONS_URL, ...(needsDb && env.STAGING_DB_URL ? { db: env.STAGING_DB_URL } : {}) } });
  console.log(`staging guard OK (project ${guard.ref}). Scenarios: ${picked.map((s) => s.id).join(', ')}`);
  if (flag('--dry-run')) { console.log('dry run: nothing was sent.'); return 0; }

  const base = env.STAGING_FUNCTIONS_URL.replace(/\/$/, '');
  const jwt = env.STAGING_STAFF_JWT;
  const active = new Set();
  const call = async (body) => {
    const r = await fetch(`${base}/voice-resilience-admin`, { method: 'POST', headers: { Authorization: `Bearer ${jwt}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(20_000) });
    if (!r.ok) throw new Error(`${body.action} -> HTTP ${r.status}`);
    return r.json();
  };
  const cleanup = async () => { for (const f of [...active]) { try { await call({ action: 'set_chaos', fault: f, minutes: 1, active: false }); active.delete(f); } catch { console.error(`!! could not clear fault ${f}; clear it by hand`); } } };
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => cleanup().finally(() => process.exit(130)));

  const probe = async () => { const t = Date.now(); try { const r = await fetch(`${base}/status-feed`, { signal: AbortSignal.timeout(20_000) }); return { ok: r.ok, ms: Date.now() - t }; } catch { return { ok: false, ms: Date.now() - t }; } };
  const results = [];
  for (const sc of picked) {
    console.log(`== ${sc.id}: ${sc.title}`);
    let r;
    if (sc.kind === 'manual') r = { id: sc.id, fmea: sc.fmea, status: 'MANUAL', notes: ['do this by hand, see docs/runbooks/gameday.md'] };
    else if (sc.kind === 'chaos') r = jwt ? await runChaos(sc, { call, sleep: sleepReal, activeFaults: active }) : { id: sc.id, fmea: sc.fmea, status: 'BLOCKED', notes: ['STAGING_STAFF_JWT not set'] };
    else if (sc.kind === 'webhook') r = await runWebhook(sc, { base, secret: env.STAGING_VAPI_SECRET });
    else if (sc.kind === 'db') r = env.STAGING_DB_URL ? await runDbLatency(sc, { probe, startSleeper: psqlSleeper(env.STAGING_DB_URL), sleep: sleepReal }) : { id: sc.id, fmea: sc.fmea, status: 'BLOCKED', notes: ['STAGING_DB_URL not set (or psql missing)'] };
    results.push(r);
    console.log(`   ${r.status}${r.notes?.length ? ` - ${r.notes.join('; ')}` : ''}`);
  }
  await cleanup();
  mkdirSync('docs/runbooks/gameday-results', { recursive: true });
  const file = `docs/runbooks/gameday-results/${new Date().toISOString().slice(0, 10)}-gameday.json`;
  writeFileSync(file, JSON.stringify({ environment: 'staging', projectRef: guard.ref, startedAt: new Date().toISOString(), results }, null, 2));
  const count = (s) => results.filter((r) => r.status === s).length;
  console.log(`wrote ${file}\nPASSED ${count('PASSED')} | FAILED ${count('FAILED')} | BLOCKED ${count('BLOCKED')} | INCONCLUSIVE ${count('INCONCLUSIVE')} | OBSERVED ${count('OBSERVED')} | MANUAL ${count('MANUAL')}`);
  return count('FAILED') ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().then((c) => process.exit(c), (e) => { console.error(e); process.exit(1); });
