// scripts/notifications/push-e2e.ts
//
// End-to-end check of the REAL send-push-notification and push-retry-sweep edge functions, with no cloud access:
// both run as Deno subprocesses against an in-process fake PostgREST (the Supabase REST API) and a fake TLS
// Web Push service. It proves, over real HTTP: Urgency + TTL on the wire, idempotent re-dispatch, retry scheduling and
// resend when due, pruning of gone subscriptions, permanent failures, expiry, fail-open when the ledger migration is
// missing, and the sweeper's auth + bounded dispatch. The claim RPC is re-implemented here with the same rules as
// claim_push_delivery() in 20290403000001_instant_alerts.sql (the SQL itself is tested separately against Postgres).
// The native (FCM) branch of the handler runs for real too (S19-S23): a --preload module redirects the two Google hosts, which
// fcm.ts hard-codes, to the fake backend. sendFcm() itself is also exercised directly with a stubbed fetch (S13-S18): OAuth
// signing, token cache, android.ttl / apns-expiration on the wire, UNREGISTERED, retryable and non-throwing behaviour.
//
// Needs: deno >= 2, openssl on PATH, network access to the npm registry (first run downloads web-push and supabase-js).
// Run:   npm run test:push-e2e
//        (= deno run --no-lock --allow-all --unsafely-ignore-certificate-errors scripts/notifications/push-e2e.ts)
// --node-modules-dir=none keeps Deno from resolving npm: imports through the repo package.json (edge functions resolve them themselves).
// The flag --unsafely-ignore-certificate-errors only affects these test subprocesses (self-signed localhost cert).

// E2E rig: real send-push-notification handler + fake PostgREST + fake (TLS) push service.
function assert(c: unknown, m = "assertion failed"): asserts c { if (!c) throw new Error(m); }
function assertEquals(a: unknown, b: unknown, m = "") { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`assertEquals ${m}: ${JSON.stringify(a)} !== ${JSON.stringify(b)}`); }
const encodeBase64Url = (u: Uint8Array) => btoa(String.fromCharCode(...u)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const tmp = await Deno.makeTempDir({ prefix: "push-e2e-" });
const gen = await new Deno.Command("openssl", {
  args: ["req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes", "-keyout", `${tmp}/k.pem`, "-out", `${tmp}/c.pem`, "-days", "1", "-subj", "/CN=localhost", "-addext", "subjectAltName=DNS:localhost,IP:127.0.0.1"],
  stdout: "null", stderr: "null",
}).output();
if (!gen.success) throw new Error("openssl could not create the test certificate");
const cert = await Deno.readTextFile(`${tmp}/c.pem`), key = await Deno.readTextFile(`${tmp}/k.pem`);
const vapidPair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign"]);
const vapidJwk = await crypto.subtle.exportKey("jwk", vapidPair.privateKey);
const b64u = (u: Uint8Array) => btoa(String.fromCharCode(...u)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromB64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const vapid = { publicKey: b64u(new Uint8Array([4, ...fromB64u(vapidJwk.x as string), ...fromB64u(vapidJwk.y as string)])), privateKey: vapidJwk.d as string };
const U = "11111111-1111-1111-1111-111111111111";
const SECRET = "test-dispatch-secret";
const rsa = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign"]);
const pkcs8 = new Uint8Array(await crypto.subtle.exportKey("pkcs8", rsa.privateKey));
const pem = `-----BEGIN PRIVATE KEY-----\n${btoa(String.fromCharCode(...pkcs8)).match(/.{1,64}/g)!.join("\n")}\n-----END PRIVATE KEY-----\n`;
const FCM_JSON = JSON.stringify({ project_id: "demo-project", client_email: "svc@demo-project.iam.gserviceaccount.com", private_key: pem });
// Redirects the two Google hosts to the fake backend inside the handler subprocess (fcm.ts hard-codes them).
await Deno.writeTextFile(`${tmp}/redirect.ts`, `const orig = globalThis.fetch;
globalThis.fetch = (input: Request | URL | string, init?: RequestInit) => {
  const url = String(input instanceof Request ? input.url : input);
  if (url.startsWith("https://oauth2.googleapis.com/") || url.startsWith("https://fcm.googleapis.com/")) return orig("http://127.0.0.1:54321/google?u=" + encodeURIComponent(url), init);
  return orig(input, init);
};
`);

// ---- state
type Row = Record<string, unknown>;
const notifications = new Map<string, Row>();
let subs: Row[] = [];
const ledger = new Map<string, Row>();
const pushHits: Array<{ path: string; ttl: string | null; urgency: string | null }> = [];
const pushScript = new Map<string, number>(); // path -> status
const pruned: string[] = [];
let ledgerBroken = false;
let dueIds: string[] = [];
let devices: Row[] = [];
let prefsRows: Row[] = [];
const prunedDevices: string[] = [];
const googleScript = new Map<string, number>(); // device token -> FCM status
const fcmHits: Array<{ token: string; message: any }> = [];

function newSub(id: string) {
  const ecdh = crypto.subtle; // generate P-256 public key bytes via WebCrypto
  return ecdh.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]).then(async (kp) => {
    const raw = new Uint8Array(await crypto.subtle.exportKey("raw", kp.publicKey));
    return { id, endpoint: `https://localhost:8443/push/${id}`, p256dh: encodeBase64Url(raw), auth_key: encodeBase64Url(crypto.getRandomValues(new Uint8Array(16))), subscriber_user_id: null, user_id: U };
  });
}
function addNotif(id: string, type = "emergency_call", agoSec = 5) {
  notifications.set(id, { id, user_id: U, type, title: "New emergency call", message: "Jane just called in with an emergency.", action_url: "/dashboard/calls", recipient_id: null, created_at: new Date(Date.now() - agoSec * 1000).toISOString(), push_dispatched_at: null });
}
const lk = (n: string, c: string, t: string) => `${n}|${c}|${t}`;
const q = (u: URL, k: string) => (u.searchParams.get(k) ?? "").replace(/^eq\./, "");

// ---- fake PostgREST
Deno.serve({ port: 54321, onListen() {} }, async (req) => {
  const u = new URL(req.url);
  if (u.pathname === "/functions/v1/send-push-notification") return fetch("http://127.0.0.1:8000", { method: "POST", headers: req.headers, body: await req.text() });
  const p = u.pathname.replace("/rest/v1/", "");
  const j = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "content-type": "application/json" } });
  if (p === "notifications" && req.method === "GET") { const n = notifications.get(q(u, "id")); return n ? j(n) : j({ message: "no rows" }, 406); }
  if (p === "notifications" && req.method === "PATCH") { const n = notifications.get(q(u, "id")); if (n) Object.assign(n, await req.json()); return new Response(null, { status: 204 }); }
  if (p === "push_subscriptions" && req.method === "GET") return j(subs);
  if (p === "push_subscriptions" && req.method === "DELETE") { const id = q(u, "id"); pruned.push(id); subs = subs.filter((s) => s.id !== id); return new Response(null, { status: 204 }); }
  if (p === "rpc/claim_push_delivery") {
    if (ledgerBroken) return j({ message: "function does not exist", code: "42883" }, 404);
    const a = await req.json(); const k = lk(a.p_notification_id, a.p_channel, a.p_target_id); const now = Date.now(); const r = ledger.get(k);
    if (!r) { ledger.set(k, { status: "sending", attempts: 1, next_retry_at: now + a.p_lease_seconds * 1000, last_error: null }); return j(1); }
    if ((r.attempts as number) < a.p_max_attempts && ["retry", "sending"].includes(r.status as string) && r.next_retry_at !== null && (r.next_retry_at as number) <= now) {
      r.status = "sending"; r.attempts = (r.attempts as number) + 1; r.next_retry_at = now + a.p_lease_seconds * 1000; return j(r.attempts);
    }
    return j(null);
  }
  if (p === "push_delivery_attempts" && req.method === "PATCH") {
    const k = lk(q(u, "notification_id"), q(u, "channel"), q(u, "target_id")); const r = ledger.get(k); const b = await req.json();
    if (r) { r.status = b.status; r.last_http_status = b.last_http_status; r.last_error = b.last_error; r.next_retry_at = b.next_retry_at ? Date.parse(b.next_retry_at) : null; }
    return new Response(null, { status: 204 });
  }
  if (p === "device_push_tokens" && req.method === "GET") { const plat = q(u, "platform"); return j(plat ? devices.filter((d) => d.platform === plat) : devices); }
  if (p === "device_push_tokens" && req.method === "DELETE") { const id = q(u, "id"); prunedDevices.push(id); devices = devices.filter((d) => d.id !== id); return new Response(null, { status: 204 }); }
  if (p === "user_mobile_surface_prefs" && req.method === "GET") return j(prefsRows);
  if (p === "/google") {
    const target = u.searchParams.get("u") ?? "";
    if (target.startsWith("https://oauth2.googleapis.com/")) return j({ access_token: "fake-token", expires_in: 3600 });
    const body = await req.json(); const status = googleScript.get(body.message.token) ?? 200; fcmHits.push({ token: body.message.token, message: body.message });
    return j(status === 200 ? { name: "projects/demo-project/messages/1" } : status === 404 ? { error: { status: "NOT_FOUND", details: [{ errorCode: "UNREGISTERED" }] } } : { error: { status: "ERR" } }, status);
  }
  if (p === "rpc/push_delivery_due") return j(dueIds.map((id) => ({ notification_id: id })));
  if (p === "rpc/push_delivery_finalize_exhausted") return j(3);
  if (p === "rpc/push_delivery_purge") return j(7);
  return j({ message: `unhandled ${req.method} ${p}` }, 500);
});

// ---- fake Web Push service (TLS)
Deno.serve({ port: 8443, cert, key, onListen() {} }, (req) => {
  const path = new URL(req.url).pathname;
  pushHits.push({ path, ttl: req.headers.get("ttl"), urgency: req.headers.get("urgency") });
  return new Response(null, { status: pushScript.get(path) ?? 201 });
});

// ---- the real handler
const child = new Deno.Command(Deno.execPath(), {
  args: ["run", "--no-lock", "--node-modules-dir=none", "--allow-all", "--unsafely-ignore-certificate-errors", `--preload=${tmp}/redirect.ts`, new URL("../../supabase/functions/send-push-notification/index.ts", import.meta.url).pathname],
  env: { SUPABASE_URL: "http://127.0.0.1:54321", SUPABASE_SERVICE_ROLE_KEY: "service", PUSH_DISPATCH_SECRET: SECRET, VAPID_PUBLIC_KEY: vapid.publicKey, VAPID_PRIVATE_KEY: vapid.privateKey, VAPID_SUBJECT: "mailto:test@example.com", NODE_TLS_REJECT_UNAUTHORIZED: "0", FCM_SERVICE_ACCOUNT_JSON: FCM_JSON, ANDROID_INSISTENT_EMERGENCY: "true", ANDROID_INSISTENT_MIN_APP_VERSION: "2.0.0" },
  stdout: Deno.env.get("PUSH_E2E_DEBUG") ? "inherit" : "null", stderr: Deno.env.get("PUSH_E2E_DEBUG") ? "inherit" : "null",
}).spawn();
for (let i = 0; i < 100; i++) { try { await fetch("http://127.0.0.1:8000", { method: "OPTIONS" }); break; } catch { await new Promise((r) => setTimeout(r, 200)); } }

const childOff = new Deno.Command(Deno.execPath(), {
  args: ["run", "--no-lock", "--node-modules-dir=none", "--allow-all", "--unsafely-ignore-certificate-errors", `--preload=${tmp}/redirect.ts`, new URL("../../supabase/functions/send-push-notification/index.ts", import.meta.url).pathname],
  env: { DENO_SERVE_ADDRESS: "tcp:127.0.0.1:8002", SUPABASE_URL: "http://127.0.0.1:54321", SUPABASE_SERVICE_ROLE_KEY: "service", PUSH_DISPATCH_SECRET: SECRET, VAPID_PUBLIC_KEY: vapid.publicKey, VAPID_PRIVATE_KEY: vapid.privateKey, VAPID_SUBJECT: "mailto:test@example.com", NODE_TLS_REJECT_UNAUTHORIZED: "0", FCM_SERVICE_ACCOUNT_JSON: FCM_JSON },
  stdout: Deno.env.get("PUSH_E2E_DEBUG") ? "inherit" : "null", stderr: Deno.env.get("PUSH_E2E_DEBUG") ? "inherit" : "null",
}).spawn();
for (let i = 0; i < 100; i++) { try { await fetch("http://127.0.0.1:8002", { method: "OPTIONS" }); break; } catch { await new Promise((r) => setTimeout(r, 200)); } }
const sweeper = new Deno.Command(Deno.execPath(), {
  args: ["run", "--no-lock", "--node-modules-dir=none", "--allow-all", "--unsafely-ignore-certificate-errors", new URL("../../supabase/functions/push-retry-sweep/index.ts", import.meta.url).pathname],
  env: { DENO_SERVE_ADDRESS: "tcp:127.0.0.1:8001", SUPABASE_URL: "http://127.0.0.1:54321", SUPABASE_SERVICE_ROLE_KEY: "service", PUSH_DISPATCH_SECRET: SECRET, CRON_SECRET: "cron-secret" },
  stdout: Deno.env.get("PUSH_E2E_DEBUG") ? "inherit" : "null", stderr: Deno.env.get("PUSH_E2E_DEBUG") ? "inherit" : "null",
}).spawn();
for (let i = 0; i < 100; i++) { try { await fetch("http://127.0.0.1:8001", { method: "OPTIONS" }); break; } catch { await new Promise((r) => setTimeout(r, 200)); } }
const sweep = async (secret: string | null) => { const r = await fetch("http://127.0.0.1:8001", { method: "POST", headers: secret ? { "X-Cron-Secret": secret } : {} }); return { status: r.status, body: await r.json() }; };

const dispatch = async (id: string, secret: string | null = SECRET, extra: Record<string, unknown> = {}, port = 8000) => {
  const r = await fetch(`http://127.0.0.1:${port}`, { method: "POST", headers: { "content-type": "application/json", ...(secret ? { "x-push-dispatch-secret": secret } : {}) }, body: JSON.stringify({ notification_id: id, ...extra }) });
  return { status: r.status, body: await r.json() };
};
const results: string[] = [];
const ok = (name: string) => { results.push(name); console.log("PASS", name); };

try {
  // S1 happy path, headers on the wire
  subs = [await newSub("s1"), await newSub("s2")]; addNotif("n1");
  let r = await dispatch("n1");
  assertEquals(r.status, 200); assertEquals(r.body.sent, 2); assertEquals(r.body.skipped, 0);
  assertEquals(pushHits.length, 2);
  for (const h of pushHits) { assertEquals(h.urgency, "high"); const t = Number(h.ttl); assert(t > 1700 && t <= 1800, `ttl ${h.ttl}`); }
  assertEquals([...ledger.values()].every((x) => x.status === "sent"), true);
  assert(notifications.get("n1")!.push_dispatched_at, "dispatched marker set");
  ok("S1 emergency: 2 pushes, Urgency=high, TTL<=1800s, ledger sent, marker set");

  // S2 redelivery is idempotent
  const before = pushHits.length; r = await dispatch("n1");
  assertEquals(r.body.sent, 0); assertEquals(r.body.skipped, 2); assertEquals(pushHits.length, before);
  ok("S2 repeated dispatch sends nothing (idempotent)");

  // S3 transient failure -> retry later, healthy target not resent
  addNotif("n2"); pushHits.length = 0; pushScript.set("/push/s1", 503);
  r = await dispatch("n2");
  assertEquals(r.body.sent, 1); assertEquals(r.body.retrying, 1);
  const a = ledger.get(lk("n2", "web", "s1"))!; assertEquals(a.status, "retry"); assertEquals(a.attempts, 1);
  const delta = (a.next_retry_at as number) - Date.now(); assert(delta > 20_000 && delta <= 30_500, `delay ${delta}`);
  assertEquals(ledger.get(lk("n2", "web", "s2"))!.status, "sent");
  pushHits.length = 0; r = await dispatch("n2", SECRET, { retry: true });
  assertEquals(r.body.skipped, 2); assertEquals(pushHits.length, 0); // s1 not due yet, s2 already sent
  a.next_retry_at = Date.now() - 1000; pushScript.delete("/push/s1");
  r = await dispatch("n2", SECRET, { retry: true });
  assertEquals(r.body.sent, 1); assertEquals(r.body.skipped, 1); assertEquals(pushHits.map((h) => h.path), ["/push/s1"]);
  assertEquals(ledger.get(lk("n2", "web", "s1"))!.status, "sent"); assertEquals(ledger.get(lk("n2", "web", "s1"))!.attempts, 2);
  ok("S3 503 -> retry scheduled (~30s), not resent early, resent when due, other target untouched");

  // S4 gone subscription pruned
  addNotif("n3"); pushHits.length = 0; pushScript.set("/push/s2", 410);
  r = await dispatch("n3");
  assertEquals(r.body.pruned, 1); assert(pruned.includes("s2")); assertEquals(ledger.get(lk("n3", "web", "s2"))!.status, "pruned");
  ok("S4 410 prunes the subscription and closes the ledger row");

  // S5 permanent 400 is not retried
  subs = [await newSub("s5")]; addNotif("n4"); pushScript.set("/push/s5", 400);
  r = await dispatch("n4"); assertEquals(ledger.get(lk("n4", "web", "s5"))!.status, "failed"); assertEquals(ledger.get(lk("n4", "web", "s5"))!.next_retry_at, null);
  ok("S5 400 fails permanently, no retry scheduled");

  // S6 auth
  assertEquals((await dispatch("n1", "wrong")).status, 401); assertEquals((await dispatch("n1", null)).status, 401);
  ok("S6 wrong / missing secret -> 401");

  // S7 expired emergency is not sent
  subs = [await newSub("s7")]; addNotif("n5", "emergency_call", 4000); pushHits.length = 0;
  r = await dispatch("n5"); assertEquals(pushHits.length, 0); assertEquals(ledger.get(lk("n5", "web", "s7"))!.last_error, "expired");
  ok("S7 alert older than its TTL is never sent");

  // S8 ledger unavailable -> fail-open, still delivered once
  ledgerBroken = true; subs = [await newSub("s8")]; addNotif("n6"); pushHits.length = 0;
  r = await dispatch("n6"); assertEquals(r.body.sent, 1); assertEquals(pushHits.length, 1);
  ledgerBroken = false;
  ok("S8 missing ledger RPC (migration not applied) still delivers");

  // S9 lower tier: urgency and TTL differ
  subs = [await newSub("s9")]; addNotif("n7", "job_summary"); pushHits.length = 0;
  await dispatch("n7"); assertEquals(pushHits[0].urgency, "low"); assert(Number(pushHits[0].ttl) > 80_000);
  ok("S9 quiet-tier type gets Urgency=low and a long TTL");
  // S10 sweeper auth
  assertEquals((await sweep(null)).status, 401); assertEquals((await sweep("nope")).status, 401);
  ok("S10 sweeper: missing / wrong X-Cron-Secret -> 401");

  // S11 sweeper re-dispatches a due retry end to end (sweeper -> handler -> push service -> ledger)
  subs = [await newSub("s1"), await newSub("s2")]; addNotif("n8"); pushHits.length = 0; pushScript.clear(); pushScript.set("/push/s1", 502);
  await dispatch("n8"); assertEquals(ledger.get(lk("n8", "web", "s1"))!.status, "retry");
  ledger.get(lk("n8", "web", "s1"))!.next_retry_at = Date.now() - 1000; pushScript.clear(); pushHits.length = 0; dueIds = ["n8"];
  const sw = await sweep("cron-secret");
  assertEquals(sw.status, 200); assertEquals(sw.body.due, 1); assertEquals(sw.body.dispatched, 1); assertEquals(sw.body.failed, 0);
  assertEquals(sw.body.closed, 3); assertEquals(sw.body.purged, 7);
  assertEquals(pushHits.map((h) => h.path), ["/push/s1"]); assertEquals(ledger.get(lk("n8", "web", "s1"))!.status, "sent");
  ok("S11 sweeper -> handler -> push service: due retry delivered once, healthy target untouched, housekeeping counts reported");

  // S12 sweeper counts a failing dispatch without crashing
  dueIds = ["does-not-exist", "n8"]; const sw2 = await sweep("cron-secret");
  assertEquals(sw2.body.due, 2); assertEquals(sw2.body.failed, 1); assertEquals(sw2.body.dispatched, 1);
  ok("S12 one failing dispatch is counted, the rest still run");
  // ---- native (FCM) branch of the REAL handler; Google hosts are redirected to the fake backend by --preload
  subs = []; pushHits.length = 0;
  const dev = (id: string, token: string, subscriber: string | null = null, platform: string | null = null, appVersion = "1.0.0") => ({ id, token, subscriber_user_id: subscriber, app_version: appVersion, platform, user_id: U });
  const hitsFor = (token: string) => fcmHits.filter((h) => h.token === token);

  devices = [dev("d1", "tok-em")]; addNotif("n20"); r = await dispatch("n20");
  assertEquals(r.body.sent, 1);
  let m = hitsFor("tok-em")[0].message;
  assertEquals(m.android.notification.tag, "n20"); assertEquals(m.android.priority, "HIGH");
  assert(parseInt(m.android.ttl) > 1700 && parseInt(m.android.ttl) <= 1800, `ttl ${m.android.ttl}`);
  assert(Number(m.apns.headers["apns-expiration"]) - Math.floor(Date.now() / 1000) > 1700, "apns-expiration");
  assertEquals(m.apns.headers["apns-priority"], "10");
  assertEquals(ledger.get(lk("n20", "native", "d1"))!.status, "sent");
  ok("S19 native emergency via the real handler: unique tag, android.ttl<=1800s, apns-expiration, ledger sent");

  devices = [dev("d1", "tok-lead")]; notifications.set("n21", { id: "n21", user_id: U, type: "new_lead", title: "New lead: Bob Builder", message: "Water heater just came in from Bob Builder.", action_url: "/dashboard/leads", recipient_id: null, created_at: new Date().toISOString(), push_dispatched_at: null });
  await dispatch("n21"); m = hitsFor("tok-lead")[0].message;
  const wire = JSON.stringify(m);
  assert(!/Bob|Water/.test(wire), "lead name/details must not be on the wire by default"); assertEquals(m.notification.title, "New lead"); assertEquals(m.android.notification.tag, "n21");
  ok("S20 new lead: lock-screen text is generic (no name/details in the FCM payload), own tag");

  devices = [dev("d2", "tok-open", "user-open")]; prefsRows = [{ user_id: "user-open", hide_customer_names: false, time_sensitive_enabled: true, sound_off_tiers: [] }];
  notifications.set("n22", { ...notifications.get("n21")!, id: "n22" }); await dispatch("n22"); m = hitsFor("tok-open")[0].message;
  assertEquals(m.notification.title, "New lead: Bob Builder"); assert(String(m.notification.body).includes("Bob Builder"));
  prefsRows = [];
  ok("S21 the person's own 'show customer names' preference is honoured");

  devices = [dev("d3", "tok-503")]; googleScript.set("tok-503", 503); addNotif("n23"); fcmHits.length = 0;
  r = await dispatch("n23"); assertEquals(r.body.retrying, 1); assertEquals(ledger.get(lk("n23", "native", "d3"))!.status, "retry");
  r = await dispatch("n23", SECRET, { retry: true }); assertEquals(r.body.skipped, 1); assertEquals(fcmHits.length, 1);
  ledger.get(lk("n23", "native", "d3"))!.next_retry_at = Date.now() - 1000; googleScript.delete("tok-503");
  r = await dispatch("n23", SECRET, { retry: true }); assertEquals(r.body.sent, 1); assertEquals(fcmHits.length, 2); assertEquals(ledger.get(lk("n23", "native", "d3"))!.attempts, 2);
  ok("S22 FCM 503 -> retry scheduled, not resent early, resent when due (attempt 2)");

  devices = [dev("d4", "tok-gone")]; googleScript.set("tok-gone", 404); addNotif("n24");
  r = await dispatch("n24"); assertEquals(r.body.pruned, 1); assert(prunedDevices.includes("d4")); assertEquals(ledger.get(lk("n24", "native", "d4"))!.status, "pruned");
  devices = [];
  ok("S23 FCM UNREGISTERED deletes the device token and closes the ledger row");

  // ---- Android insistent emergency ring (data message), gated by ANDROID_INSISTENT_EMERGENCY
  devices = [dev("a1", "tok-android", null, "android", "2.1.0")]; addNotif("n30"); fcmHits.length = 0;
  r = await dispatch("n30"); assertEquals(r.body.sent, 1);
  m = hitsFor("tok-android")[0].message;
  assertEquals(m.data.kind, "emergency_ring"); assertEquals(m.data.id, "n30"); assertEquals(m.data.url, "/dashboard/calls"); assert(["vireek_emergency_v2", "vireek_critical"].includes(m.data.channel), `channel ${m.data.channel}`);
  assert(!("notification" in m), "data-only: no notification block"); assertEquals(m.android.priority, "HIGH");
  assert(parseInt(m.android.ttl) > 1700 && parseInt(m.android.ttl) <= 1800, `ttl ${m.android.ttl}`);
  assert(!/Jane/.test(JSON.stringify(m)), "emergency ring payload is lock-screen generic by default");
  assertEquals(ledger.get(lk("n30", "native", "a1"))!.status, "sent");
  ok("S24 Android emergency with the flag on: data-only emergency_ring (id, url, channel, ttl), generic text, ledgered");

  // an Android build older than ANDROID_INSISTENT_MIN_APP_VERSION must keep getting the normal notification message
  devices = [dev("a0", "tok-old", null, "android", "1.9.9")]; addNotif("n35"); fcmHits.length = 0; await dispatch("n35"); m = hitsFor("tok-old")[0].message;
  assert("notification" in m && !m.data?.kind, "old app build: notification message, not data-only");
  // a person who muted emergency sound is not rung at: quiet channel via the normal notification path
  devices = [dev("a5", "tok-muted", "user-muted", "android", "2.1.0")]; prefsRows = [{ user_id: "user-muted", hide_customer_names: true, time_sensitive_enabled: true, sound_off_tiers: ["emergency"] }];
  addNotif("n36"); fcmHits.length = 0; await dispatch("n36"); m = hitsFor("tok-muted")[0].message; prefsRows = [];
  assert("notification" in m && !m.data?.kind, "muted emergency is not rung natively"); assert(!["vireek_emergency_v2", "vireek_critical"].includes(m.android.notification.channel_id), `channel ${m.android.notification.channel_id}`);
  devices = [dev("i1", "tok-ios", null, "ios")]; addNotif("n31"); fcmHits.length = 0; await dispatch("n31"); m = hitsFor("tok-ios")[0].message;
  assert("notification" in m && !m.data?.kind, "iOS keeps the notification message"); assertEquals(m.apns.headers["apns-priority"], "10");
  devices = [dev("a2", "tok-android2", null, "android", "2.1.0")]; addNotif("n32", "job_summary"); fcmHits.length = 0; await dispatch("n32"); m = hitsFor("tok-android2")[0].message;
  assert("notification" in m && !m.data?.kind, "non-emergency Android keeps the notification message");
  ok("S25 unchanged (notification messages): Android build below the min version, muted emergency, iOS, non-emergency Android");

  devices = [dev("a3", "tok-a3", null, "android", "2.1.0"), dev("i3", "tok-i3", null, "ios")]; fcmHits.length = 0;
  r = await dispatch("n30", SECRET, { cancel: true });
  assertEquals(r.status, 200); assertEquals(r.body.cancelled, 1); assertEquals(fcmHits.length, 1); assertEquals(fcmHits[0].token, "tok-a3");
  assertEquals(fcmHits[0].message.data.kind, "emergency_ring_cancel"); assertEquals(fcmHits[0].message.data.id, "n30"); assert(!("notification" in fcmHits[0].message));
  addNotif("n33", "job_summary"); fcmHits.length = 0; r = await dispatch("n33", SECRET, { cancel: true }); assertEquals(r.body.cancelled, 0); assertEquals(fcmHits.length, 0);
  ok("S26 cancel: only the account's Android devices get emergency_ring_cancel, only for emergency_call");

  devices = [dev("a4", "tok-a4", null, "android", "2.1.0")]; addNotif("n34"); fcmHits.length = 0;
  r = await dispatch("n34", SECRET, {}, 8002); m = hitsFor("tok-a4")[0].message;
  assert("notification" in m && !m.data?.kind, "flag off: Android emergency stays a notification message");
  fcmHits.length = 0; r = await dispatch("n34", SECRET, { cancel: true }, 8002); assertEquals(r.body.cancelled, 0); assertEquals(fcmHits.length, 0);
  ok("S27 flag off (default): Android emergency is unchanged and cancel is a no-op");
  devices = [];

  // ---- FCM at the sendFcm() level, with fetch stubbed for the two Google hosts
  Deno.env.set("FCM_SERVICE_ACCOUNT_JSON", FCM_JSON);
  const fcm = await import(new URL("../../supabase/functions/_shared/notify/fcm.ts", import.meta.url).href);
  const realFetch = globalThis.fetch;
  let oauthStatus = 200; let fcmStatus = 200; let fcmBody: unknown = { name: "projects/demo-project/messages/1" }; let fcmThrows = false;
  const seen: { oauth: number; fcm: Array<{ url: string; auth: string | null; body: any }> } = { oauth: 0, fcm: [] };
  globalThis.fetch = (async (input: Request | URL | string, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url === "https://oauth2.googleapis.com/token") { seen.oauth++; return new Response(JSON.stringify({ access_token: "tok-" + seen.oauth, expires_in: 3600 }), { status: oauthStatus }); }
    if (url.startsWith("https://fcm.googleapis.com/")) {
      if (fcmThrows) throw new TypeError("network down");
      seen.fcm.push({ url, auth: new Headers(init?.headers).get("authorization"), body: JSON.parse(String(init?.body)) });
      return new Response(JSON.stringify(fcmBody), { status: fcmStatus });
    }
    return realFetch(input as string, init);
  }) as typeof fetch;
  const msg = { title: "New emergency call", body: "Open Vireek for details.", url: "/dashboard/calls", tag: "n1", androidChannel: "vireek_emergency_v2", ttlSeconds: 900 };
  try {
    assertEquals(fcm.isFcmConfigured(), true);
    let f = await fcm.sendFcm("device-token-1", msg);
    assertEquals(f.ok, true); assertEquals(seen.oauth, 1);
    assertEquals(seen.fcm[0].url, "https://fcm.googleapis.com/v1/projects/demo-project/messages:send");
    assertEquals(seen.fcm[0].auth, "Bearer tok-1");
    assertEquals(seen.fcm[0].body.message.android.ttl, "900s");
    assertEquals(/^\d+$/.test(seen.fcm[0].body.message.apns.headers["apns-expiration"]), true);
    assert(Number(seen.fcm[0].body.message.apns.headers["apns-expiration"]) - Math.floor(Date.now() / 1000) > 880, "apns-expiration ~ now+900");
    assertEquals(seen.fcm[0].body.message.android.notification.tag, "n1");
    ok("S13 FCM: OAuth then send; android.ttl=900s and apns-expiration=now+900 on the wire; unique tag");

    f = await fcm.sendFcm("device-token-1", msg); assertEquals(seen.oauth, 1);
    ok("S14 FCM: access token is cached across sends");

    fcmStatus = 404; fcmBody = { error: { status: "NOT_FOUND", details: [{ errorCode: "UNREGISTERED" }] } };
    f = await fcm.sendFcm("stale", msg); assertEquals(f.ok, false); assertEquals(f.unregistered, true); assertEquals(f.retryable, false);
    ok("S15 FCM: 404 UNREGISTERED -> unregistered, not retryable");

    fcmStatus = 503; fcmBody = { error: { status: "UNAVAILABLE" } };
    f = await fcm.sendFcm("t", msg); assertEquals(f.unregistered, false); assertEquals(f.status, 503); assertEquals(f.retryable, true);
    fcmStatus = 429; f = await fcm.sendFcm("t", msg); assertEquals(f.retryable, true);
    fcmStatus = 400; fcmBody = { error: { status: "INVALID_ARGUMENT" } }; f = await fcm.sendFcm("t", msg); assertEquals(f.retryable, false); assertEquals(f.status, 400);
    ok("S16 FCM: 503/429 retryable, 400 permanent");

    fcmThrows = true; f = await fcm.sendFcm("t", msg);
    assertEquals(f.ok, false); assertEquals(f.status, 0); assertEquals(f.retryable, true);
    fcmThrows = false;
    ok("S17 FCM: a network failure is a retryable result, never an exception");

    // fresh module state to force a new OAuth exchange that fails
    const fcm2 = await import(new URL("../../supabase/functions/_shared/notify/fcm.ts", import.meta.url).href + "?fresh=1");
    oauthStatus = 500; f = await fcm2.sendFcm("t", msg);
    assertEquals(f.ok, false); assertEquals(f.status, 500); assertEquals(f.retryable, true);
    ok("S18 FCM: OAuth failure (500) is retryable and does not throw");
  } finally { globalThis.fetch = realFetch; Deno.env.delete("FCM_SERVICE_ACCOUNT_JSON"); }

  console.log(`\nE2E: ALL ${results.length} SCENARIOS PASSED`);
} catch (e) {
  console.error("FAIL:", e instanceof Error ? e.message : e);
} finally { child.kill(); childOff.kill(); sweeper.kill(); await Deno.remove(tmp, { recursive: true }).catch(() => undefined); Deno.exit(results.length === 27 ? 0 : 1); }
