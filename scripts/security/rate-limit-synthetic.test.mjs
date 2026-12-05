// node --experimental-transform-types --test scripts/security/rate-limit-synthetic.test.mjs   (Node >= 22.18, no network)
//
// 1. Drift: every guardPublic()/enforceRateLimit() call in supabase/functions/*/index.ts is in
//    docs/security/rate-limit-registry.json with identical limit/window/fail mode, and vice versa.
// 2. Synthetic behaviour: for every registered limiter, request #limit passes, #limit+1 is 429 with Retry-After,
//    another client IP is unaffected, and a limiter outage follows the registered fail mode (503/500 vs pass).
// Limits of this test: it exercises the app-level limiter contract against an in-memory limiter, NOT the database
// function edge_rate_limit_hit() and NOT Cloudflare/Vercel edge rules (see scripts/security/rate-limit-probe.mjs).

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { guardPublicRequest, enforceRateLimit } from "../../supabase/functions/_shared/http/publicGuard.ts";

const root = new URL("../../", import.meta.url);
const registry = JSON.parse(readFileSync(new URL("docs/security/rate-limit-registry.json", root), "utf8"));
const fnDir = new URL("supabase/functions/", root);

function memLimiter() {
  const buckets = new Map();
  return { async hit(bucket, limit) { const n = (buckets.get(bucket) ?? 0) + 1; buckets.set(bucket, n); return { allowed: n <= limit, remaining: Math.max(limit - n, 0), retryAfter: 17 }; } };
}
const broken = { async hit() { throw new Error("db down"); } };
const req = (ip) => new Request("https://x.test/", { headers: { "cf-connecting-ip": ip } });

const num = (s, k) => { const m = new RegExp(`${k}:\\s*(\\d+)`).exec(s); return m ? Number(m[1]) : null; };
const str = (s, k) => { const m = new RegExp(`${k}:\\s*"([^"]+)"`).exec(s); return m ? m[1] : null; };

function scanSources() {
  const found = [];
  for (const d of readdirSync(fnDir, { withFileTypes: true })) {
    if (!d.isDirectory() || d.name.startsWith("_")) continue;
    const f = new URL(`${d.name}/index.ts`, fnDir);
    if (!existsSync(f)) continue;
    const src = readFileSync(f, "utf8");
    for (const m of src.matchAll(/guardPublic\(\s*req,\s*\{([^}]*)\}/g)) {
      found.push({ function: d.name, mechanism: "guardPublic", name: str(m[1], "endpoint"), limit: num(m[1], "limit"), windowSeconds: num(m[1], "windowSeconds"), failMode: /failClosed:\s*true/.test(m[1]) ? "closed" : "open" });
    }
    for (const m of src.matchAll(/enforceRateLimit\([\s\S]*?\breq,\s*\{([^}]*)\}/g)) {
      found.push({ function: d.name, mechanism: "enforceRateLimit", name: str(m[1], "name"), limit: num(m[1], "limit"), windowSeconds: num(m[1], "windowSeconds"), failMode: /onError:\s*"open"/.test(m[1]) ? "open" : "closed" });
    }
  }
  return found;
}
const sig = (e) => `${e.function}|${e.mechanism}|${e.name}|${e.limit}|${e.windowSeconds}|${e.failMode}`;

test("registry matches the limiters actually present in code (no unregistered, no stale entries)", () => {
  const code = scanSources().map(sig).sort();
  const reg = registry.limiters.map(sig).sort();
  assert.deepEqual(code, reg);
});

test("every function that talks to the limiter RPC directly is either registered or listed in otherLimiters", () => {
  const known = new Set([...registry.limiters.map((l) => l.function), ...registry.otherLimiters.map((l) => l.function)]);
  const unknown = [];
  for (const d of readdirSync(fnDir, { withFileTypes: true })) {
    if (!d.isDirectory() || d.name.startsWith("_")) continue;
    const f = new URL(`${d.name}/index.ts`, fnDir);
    if (!existsSync(f)) continue;
    if (/edge_rate_limit_hit|dbRateLimiter|wr_rate_limit_hit/.test(readFileSync(f, "utf8")) && !known.has(d.name)) unknown.push(d.name);
  }
  assert.deepEqual(unknown, []);
});

for (const l of registry.limiters.filter((x) => x.limit != null)) {
  const label = `${l.function} / ${l.name} (${l.mechanism}, ${l.limit}/${l.windowSeconds}s, fail-${l.failMode})`;
  const call = (db, r) => l.mechanism === "guardPublic"
    ? guardPublicRequest(r, db, { endpoint: l.name, limit: l.limit, windowSeconds: l.windowSeconds, failClosed: l.failMode === "closed" })
    : enforceRateLimit(db, r, { name: l.name, limit: l.limit, windowSeconds: l.windowSeconds, onError: l.failMode, ...(l.keyed ? { key: "k" } : {}) }, () => {})
        .then(() => null, (e) => ({ status: e.code === "rate_limited" ? 429 : 500, retryAfter: e.headers?.["Retry-After"] }));
  const status = (x) => (x === null ? 200 : x.status);

  test(`synthetic burst: ${label}`, async () => {
    const db = memLimiter();
    for (let i = 0; i < l.limit; i++) assert.equal(status(await call(db, req("198.51.100.1"))), 200, `request ${i + 1} must pass`);
    const blocked = await call(db, req("198.51.100.1"));
    assert.equal(status(blocked), 429);
    const retry = blocked.headers?.get?.("Retry-After") ?? blocked.retryAfter;
    assert.equal(retry, "17");
    assert.equal(status(await call(db, req("198.51.100.2"))), 200, "a different client must not share the bucket");
  });

  test(`limiter outage follows the registered fail mode: ${label}`, async () => {
    const r = await call(broken, req("198.51.100.3"));
    if (l.failMode === "open") assert.equal(status(r), 200);
    else assert.ok([500, 503].includes(status(r)), "fail-closed endpoints must refuse when the limiter is down");
  });
}
