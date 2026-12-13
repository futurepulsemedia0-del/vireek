// Run: node --experimental-strip-types --no-warnings --test supabase/functions/_shared/notify/alertPolicy.test.mjs
// Covers alertPolicy.ts (TTL, urgency, tags, retry), pushLedger.ts (idempotent delivery), and the FCM/lock-screen
// changes that belong to the instant-alert feature (emergency call, missed call, new lead).
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  classifyPushFailure, isExpired, MAX_DELIVERY_ATTEMPTS, outcomeForFailure, policyFor, POLICY_BY_TIER, pushTagFor,
  remainingTtlSeconds, retryDelaySeconds, RETRY_DELAYS_SECONDS, webPushOptions,
} from "./alertPolicy.ts";
import { deliverOnce, markDispatched } from "./pushLedger.ts";
import { buildFcmDataMessage, buildFcmMessage } from "./fcm.ts";
import { buildMobilePayload } from "./mobilePayload.ts";
import { SOUND_TIERS } from "./soundTiers.ts";

const NOW = Date.parse("2029-04-03T12:00:00Z");
const iso = (agoSec) => new Date(NOW - agoSec * 1000).toISOString();

test("every tier has a policy; emergency and alert are high urgency with unique tags", () => {
  for (const t of SOUND_TIERS) assert.ok(POLICY_BY_TIER[t].ttlSeconds > 0, t);
  assert.equal(policyFor("emergency_call").webUrgency, "high");
  assert.equal(policyFor("missed_call").webUrgency, "high");
  assert.equal(policyFor("job_summary").webUrgency, "low");
  assert.ok(policyFor("emergency_call").ttlSeconds < policyFor("missed_call").ttlSeconds);
  assert.equal(policyFor(undefined).uniqueTag, false); // unknown -> normal, never throws
});

test("tags: alert types and new leads never collapse into each other; other types keep today's grouping", () => {
  assert.equal(pushTagFor({ id: "n1", type: "emergency_call" }), "n1");
  assert.equal(pushTagFor({ id: "n2", type: "emergency_call" }), "n2");
  assert.equal(pushTagFor({ id: "n3", type: "missed_call" }), "n3");
  assert.equal(pushTagFor({ id: "n4", type: "new_lead" }), "n4");
  assert.equal(pushTagFor({ id: "n5", type: "job_update" }), "job_update");
  assert.equal(pushTagFor({ id: "n6", type: "comment_mention", recipient_id: "u1" }), "n6");
  assert.equal(pushTagFor({ id: "n7", type: "NEW_LEAD" }), "n7");
});

test("remaining TTL shrinks with age, never goes negative, and is capped at the policy TTL", () => {
  assert.equal(remainingTtlSeconds(iso(0), NOW, 1800), 1800);
  assert.equal(remainingTtlSeconds(iso(600), NOW, 1800), 1200);
  assert.equal(remainingTtlSeconds(iso(5000), NOW, 1800), 0);
  assert.equal(remainingTtlSeconds(new Date(NOW + 60_000).toISOString(), NOW, 1800), 1800); // clock skew: future timestamp
  assert.equal(remainingTtlSeconds("not a date", NOW, 1800), 1800);
  assert.equal(remainingTtlSeconds(null, NOW, 1800), 1800);
  assert.equal(isExpired(iso(1800), NOW, 1800), true);
  assert.equal(isExpired(iso(1799), NOW, 1800), false);
});

test("web push options carry the remaining TTL and the tier urgency", () => {
  assert.deepEqual(webPushOptions("emergency_call", 900), { TTL: 900, urgency: "high" });
  assert.deepEqual(webPushOptions("job_summary", 50.9), { TTL: 50, urgency: "low" });
  assert.equal(webPushOptions("job_update", 0).TTL, 1);
});

test("retry schedule is bounded and monotonic", () => {
  assert.equal(RETRY_DELAYS_SECONDS.length, MAX_DELIVERY_ATTEMPTS - 1);
  for (let i = 1; i < RETRY_DELAYS_SECONDS.length; i++) assert.ok(RETRY_DELAYS_SECONDS[i] > RETRY_DELAYS_SECONDS[i - 1]);
  assert.equal(retryDelaySeconds(1), 30);
  assert.equal(retryDelaySeconds(4), 1800);
  assert.equal(retryDelaySeconds(MAX_DELIVERY_ATTEMPTS), null);
  assert.equal(retryDelaySeconds(0), null);
  assert.equal(retryDelaySeconds(1.5), null);
});

test("failure classification", () => {
  for (const s of [404, 410]) assert.equal(classifyPushFailure(s), "gone");
  assert.equal(classifyPushFailure(200, true), "gone");
  for (const s of [undefined, 0, 408, 425, 429, 500, 502, 503]) assert.equal(classifyPushFailure(s), "retry", String(s));
  for (const s of [400, 401, 403, 413]) assert.equal(classifyPushFailure(s), "permanent", String(s));
});

test("outcome: retry only while attempts and TTL remain", () => {
  assert.deepEqual(outcomeForFailure("retry", 1, 1000), { status: "retry", retryInSeconds: 30 });
  assert.deepEqual(outcomeForFailure("retry", 1, 30), { status: "failed", retryInSeconds: null }); // TTL ends before the retry
  assert.deepEqual(outcomeForFailure("retry", MAX_DELIVERY_ATTEMPTS, 99999), { status: "failed", retryInSeconds: null });
  assert.equal(outcomeForFailure("gone", 1, 999).status, "pruned");
  assert.equal(outcomeForFailure("permanent", 1, 999).status, "failed");
});

// ---------------------------------------------------------------- pushLedger.deliverOnce
function fakeDb({ claim = 1, claimError = null, claimThrows = false } = {}) {
  const calls = { rpc: [], updates: [] };
  return {
    calls,
    rpc(fn, args) {
      calls.rpc.push({ fn, args });
      if (claimThrows) throw new Error("boom");
      return Promise.resolve({ data: claim, error: claimError });
    },
    from(table) {
      return {
        update(values) {
          const keys = [];
          const chain = { eq(c, v) { keys.push([c, v]); return keys.length === 3 ? Promise.resolve({ error: null }).then((r) => { calls.updates.push({ table, values, keys }); return r; }) : chain; } };
          return chain;
        },
      };
    },
  };
}
const notif = (agoSec = 5) => ({ id: "n1", user_id: "u1", type: "emergency_call", created_at: iso(agoSec) });
const opts = { nowMs: NOW, ttlSeconds: 1800 };

test("ledger: success is claimed, sent once and recorded", async () => {
  const db = fakeDb({ claim: 1 });
  let sends = 0;
  const r = await deliverOnce(db, notif(), "native", "d1", async (ttl) => { sends++; assert.ok(ttl > 1700); return { ok: true }; }, opts);
  assert.deepEqual(r, { id: "d1", ok: true });
  assert.equal(sends, 1);
  assert.equal(db.calls.rpc[0].fn, "claim_push_delivery");
  assert.equal(db.calls.rpc[0].args.p_channel, "native");
  assert.equal(db.calls.updates[0].values.status, "sent");
  assert.deepEqual(db.calls.updates[0].keys, [["notification_id", "n1"], ["channel", "native"], ["target_id", "d1"]]);
});

test("ledger: a target that is already sent / not due / exhausted is skipped and never sent again", async () => {
  const db = fakeDb({ claim: null });
  let sends = 0;
  const r = await deliverOnce(db, notif(), "web", "s1", async () => { sends++; return { ok: true }; }, opts);
  assert.deepEqual(r, { id: "s1", ok: false, skipped: true });
  assert.equal(sends, 0);
  assert.equal(db.calls.updates.length, 0);
});

test("ledger: transient failure schedules a retry with the next delay", async () => {
  const db = fakeDb({ claim: 2 });
  const r = await deliverOnce(db, notif(), "web", "s1", async () => ({ ok: false, status: 503, code: "http_503" }), opts);
  assert.equal(r.retry, true);
  const u = db.calls.updates[0].values;
  assert.equal(u.status, "retry");
  assert.equal(u.last_http_status, 503);
  assert.equal(u.last_error, "http_503");
  assert.equal(Date.parse(u.next_retry_at), NOW + 120_000); // attempt 2 -> RETRY_DELAYS_SECONDS[1]
});

test("ledger: 410 prunes, 400 fails permanently, last attempt gives up", async () => {
  let db = fakeDb({ claim: 1 });
  let r = await deliverOnce(db, notif(), "web", "s1", async () => ({ ok: false, gone: true, status: 410 }), opts);
  assert.equal(r.pruned, true); assert.equal(db.calls.updates[0].values.status, "pruned"); assert.equal(db.calls.updates[0].values.next_retry_at, null);
  db = fakeDb({ claim: 1 });
  r = await deliverOnce(db, notif(), "native", "d1", async () => ({ ok: false, status: 400 }), opts);
  assert.equal(r.retry, undefined); assert.equal(db.calls.updates[0].values.status, "failed");
  db = fakeDb({ claim: MAX_DELIVERY_ATTEMPTS });
  r = await deliverOnce(db, notif(), "native", "d1", async () => ({ ok: false, status: 503 }), opts);
  assert.equal(db.calls.updates[0].values.status, "failed");
});

test("ledger: an expired alert is not sent and is closed", async () => {
  const db = fakeDb({ claim: 3 });
  let sends = 0;
  const r = await deliverOnce(db, notif(4000), "native", "d1", async () => { sends++; return { ok: true }; }, opts);
  assert.equal(sends, 0);
  assert.equal(r.skipped, true);
  assert.equal(db.calls.updates[0].values.status, "failed");
  assert.equal(db.calls.updates[0].values.last_error, "expired");
});

test("ledger: a throwing sender is a retryable failure, never an exception", async () => {
  const db = fakeDb({ claim: 1 });
  const r = await deliverOnce(db, notif(), "native", "d1", async () => { throw new TypeError("fetch failed"); }, opts);
  assert.equal(r.ok, false); assert.equal(r.retry, true);
  assert.equal(db.calls.updates[0].values.last_error, "TypeError");
});

test("ledger: missing table/RPC (migration not applied) or a throwing RPC still delivers exactly once", async () => {
  for (const db of [fakeDb({ claimError: { message: "function does not exist" } }), fakeDb({ claimThrows: true })]) {
    let sends = 0;
    const ok = await deliverOnce(db, notif(), "web", "s1", async () => { sends++; return { ok: true }; }, opts);
    assert.deepEqual(ok, { id: "s1", ok: true }); assert.equal(sends, 1); assert.equal(db.calls.updates.length, 0);
    const bad = await deliverOnce(db, notif(), "web", "s1", async () => ({ ok: false, gone: true, status: 410 }), opts);
    assert.equal(bad.ok, false); assert.equal(bad.pruned, true);
  }
});

test("markDispatched never throws, even when the column is missing", async () => {
  await markDispatched({ from() { throw new Error("no such column"); } }, "n1");
  let seen;
  await markDispatched({ from: (t) => ({ update: (v) => ({ eq: (c, id) => { seen = [t, Object.keys(v), c, id]; return Promise.resolve(); } }) }) }, "n9");
  assert.deepEqual(seen, ["notifications", ["push_dispatched_at"], "id", "n9"]);
});

// ---------------------------------------------------------------- FCM + lock screen
test("fcm: TTL becomes android.ttl and apns-expiration; omitted TTL changes nothing", () => {
  const m = buildFcmMessage("tok", { title: "t", body: "b", url: "/x", tag: "n1", ttlSeconds: 900 }, 1_000);
  assert.equal(m.android.ttl, "900s");
  assert.equal(m.apns.headers["apns-expiration"], "1900");
  assert.equal(m.apns.headers["apns-priority"], "10");
  const plain = buildFcmMessage("tok", { title: "t", body: "b", url: "/x", tag: "n1" });
  assert.ok(!("ttl" in plain.android)); assert.ok(!("apns-expiration" in plain.apns.headers));
  for (const bad of [0, -5, NaN, Infinity, undefined]) {
    const x = buildFcmMessage("tok", { title: "t", body: "b", url: "/x", tag: "n1", ttlSeconds: bad }, 1_000);
    assert.ok(!("ttl" in x.android), String(bad));
  }
});

test("lock screen: a new lead and a missed call never show the caller's name or number when hiding is on", () => {
  const lead = buildMobilePayload({ type: "new_lead", title: "New lead: Jane Doe", message: "Water heater just came in from Jane Doe." });
  assert.equal(lead.title, "New lead");
  assert.ok(!/Jane|Water/.test(lead.title + lead.body));
  const missed = buildMobilePayload({ type: "missed_call", title: "Missed call", message: "Jane Doe (+4915112345678) was not answered." });
  assert.equal(missed.title, "Missed call");
  assert.ok(!/Jane|4915/.test(missed.title + missed.body));
  const shown = buildMobilePayload({ type: "new_lead", title: "New lead: Jane Doe", message: "m" }, { hide_customer_names: false, time_sensitive_enabled: true });
  assert.equal(shown.title, "New lead: Jane Doe");
  assert.equal(buildMobilePayload({ type: "payment_failed", title: "T", message: "m" }).title, "Vireek"); // unchanged default
});

test("fcm data message: optional TTL, unchanged without it (live-surface contract)", () => {
  const plain = buildFcmDataMessage("tok", { kind: "alert", id: "1" });
  assert.deepEqual(plain.android, { priority: "HIGH" });
  assert.deepEqual(plain.data, { kind: "alert", id: "1", channel: plain.data.channel });
  const ring = buildFcmDataMessage("tok", { kind: "emergency_ring", id: "n1" }, { androidChannel: "vireek_emergency_v2", ttlSeconds: 900.9 });
  assert.deepEqual(ring.android, { priority: "HIGH", ttl: "900s" });
  assert.equal(ring.data.channel, "vireek_emergency_v2");
  assert.ok(!("notification" in ring), "data-only");
  for (const bad of [0, -1, NaN, Infinity]) assert.ok(!("ttl" in buildFcmDataMessage("tok", {}, { ttlSeconds: bad }).android), String(bad));
});
