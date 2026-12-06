// supabase/functions/send-homeowner-push/index.ts
//
// Delivers "your technician is on the way" web pushes to homeowner devices subscribed to ONE job.
// Called by the dispatch_homeowner_push() Postgres trigger via pg_net. Not callable by clients.
//
// Secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (platform), PUSH_DISPATCH_SECRET (same as the staff push function),
//          VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY / VAPID_SUBJECT (same as send-push-notification).
// Deploy:  supabase functions deploy send-homeowner-push --no-verify-jwt

import { createClient } from "npm:@supabase/supabase-js@2.57.4";
import webpush from "npm:web-push@3.6.7";
import { buildEtaCard, buildPushPayload, shouldNotify, pushKey, type PushKind, type TrackingRow } from "../_shared/homeowner-widget/etaCard.ts";

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

const UUID_RX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const expected = Deno.env.get("PUSH_DISPATCH_SECRET");
  if (!expected) return json({ error: "not_configured" }, 500);
  if (req.headers.get("x-push-dispatch-secret") !== expected) return json({ error: "unauthorized" }, 401);

  const pub = Deno.env.get("VAPID_PUBLIC_KEY");
  const priv = Deno.env.get("VAPID_PRIVATE_KEY");
  const subject = Deno.env.get("VAPID_SUBJECT");
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!pub || !priv || !subject || !url || !key) return json({ error: "not_configured" }, 500);
  webpush.setVapidDetails(subject, pub, priv);

  let body: { job_id?: unknown; kind?: unknown };
  try { body = await req.json(); } catch { return json({ error: "invalid_request" }, 400); }
  const jobId = typeof body.job_id === "string" ? body.job_id : "";
  const kind: PushKind | null = body.kind === "status" || body.kind === "eta" ? body.kind : null;
  if (!UUID_RX.test(jobId) || !kind) return json({ error: "invalid_request" }, 400);

  const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

  const { data: subs, error: subErr } = await admin
    .from("homeowner_push_subscriptions")
    .select("id, endpoint, p256dh, auth_key, last_notified_at, last_kind")
    .eq("job_id", jobId).is("revoked_at", null);
  if (subErr) { console.error("[send-homeowner-push] subs lookup failed"); return json({ error: "lookup_failed" }, 500); }
  if (!subs || subs.length === 0) return json({ sent: 0 });

  const { data: job } = await admin.from("jobs").select("reschedule_token, user_id").eq("id", jobId).maybeSingle();
  if (!job?.reschedule_token) return json({ sent: 0 });

  // Same gate + same display-safe shape as the tracking page (get_job_tracking checks allow_live_tracking).
  const { data: tracking } = await admin.rpc("get_job_tracking", { p_token: job.reschedule_token });
  const card = buildEtaCard((tracking ?? null) as TrackingRow | null, Date.now());
  if (!card) return json({ sent: 0 });

  const payload = buildPushPayload(kind, card, job.reschedule_token, jobId);
  if (!payload) return json({ sent: 0 });
  const nextKey = pushKey(kind, card);

  let sent = 0, pruned = 0, failed = 0;
  for (const s of subs) {
    if (!shouldNotify(s, kind, card, Date.now())) continue;
    try {
      await webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth_key } },
        JSON.stringify(payload),
        { TTL: 600, urgency: "normal" },
      );
      sent++;
      await admin.from("homeowner_push_subscriptions")
        .update({ last_notified_at: new Date().toISOString(), last_kind: nextKey }).eq("id", s.id);
    } catch (err) {
      const status = (err as { statusCode?: number })?.statusCode;
      if (status === 404 || status === 410) {
        pruned++;
        await admin.from("homeowner_push_subscriptions").update({ revoked_at: new Date().toISOString() }).eq("id", s.id);
      } else {
        failed++;
        console.error("[send-homeowner-push] delivery failed", status ?? "unknown");
      }
    }
  }
  return json({ sent, pruned, failed });
});
