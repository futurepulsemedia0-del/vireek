// supabase/functions/send-push-notification/index.ts
//
// Delivers a real push notification for a `notifications` row to every device the
// account has registered: browsers (Web Push protocol) and the native iOS / Android app
// (Firebase Cloud Messaging).
//
// Called internally by the trigger_dispatch_push_notification Postgres
// trigger via pg_net. Not meant to be called directly by the client.
//
// Required secrets (set with `supabase secrets set`):
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY  — already provided
//   VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY     — from `npx web-push generate-vapid-keys`
//   VAPID_SUBJECT                             — e.g. "mailto:ali@vireek.com"
//   PUSH_DISPATCH_SECRET                      — same string as app.settings.push_dispatch_secret
// Optional (native app push):
//   FCM_SERVICE_ACCOUNT_JSON                  — Firebase service-account JSON; without it the
//                                               native devices are skipped, web push is unaffected
//
// Deploy:
//   supabase functions deploy send-push-notification --no-verify-jwt

import { createClient } from "npm:@supabase/supabase-js@2.57.4";
import webpush from "npm:web-push@3.6.7";
import { isFcmConfigured, sendFcm, sendFcmData } from "../_shared/notify/fcm.ts";
import { buildMobilePayload, DEFAULT_PREFS, type MobilePrefs, versionAtLeast } from "../_shared/notify/mobilePayload.ts";
import { parseSoundOffTiers, resolveTier } from "../_shared/notify/soundTiers.ts";
import { checkSharedSecret } from "../_shared/http/core.ts";
import { policyFor, pushTagFor, webPushOptions } from "../_shared/notify/alertPolicy.ts";
import { deliverOnce, markDispatched, type DeliveryResult, type DispatchClient, type LedgerClient } from "../_shared/notify/pushLedger.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, x-push-dispatch-secret",
};

interface DispatchPayload {
  notification_id?: string;
  subscriber_user_ids?: string[];
  include_unattributed?: boolean;
  /** Set by push-retry-sweep. Informational: the delivery ledger decides which targets are actually (re)sent. */
  retry?: boolean;
  /** Sent by the trigger_emergency_ring_cancel database trigger when an emergency call is acknowledged. */
  cancel?: boolean;
}

interface PushSubscriptionRow {
  id: string;
  endpoint: string;
  p256dh: string;
  auth_key: string;
  subscriber_user_id: string | null;
}

interface DeviceTokenRow {
  id: string;
  token: string;
  subscriber_user_id: string | null;
  app_version: string | null;
  platform: string | null;
}

interface Delivery {
  id: string;
  ok: boolean;
  pruned?: boolean;
}

function jsonResponse(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req: Request) => {
  const requestId = crypto.randomUUID();

  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return jsonResponse({ success: false, error: "Method not allowed", requestId }, 405);
  }

  const expectedSecret = Deno.env.get("PUSH_DISPATCH_SECRET");
  if (!expectedSecret) {
    console.error(JSON.stringify({ event: "config_error_missing_secret", requestId }));
    return jsonResponse({ success: false, error: "Server not configured", requestId }, 500);
  }
  const providedSecret = req.headers.get("x-push-dispatch-secret");
  if (!checkSharedSecret(expectedSecret, providedSecret)) {
    console.error(JSON.stringify({ event: "unauthorized_request", requestId }));
    return jsonResponse({ success: false, error: "Unauthorized", requestId }, 401);
  }

  const vapidPublicKey = Deno.env.get("VAPID_PUBLIC_KEY");
  const vapidPrivateKey = Deno.env.get("VAPID_PRIVATE_KEY");
  const vapidSubject = Deno.env.get("VAPID_SUBJECT");
  if (!vapidPublicKey || !vapidPrivateKey || !vapidSubject) {
    console.error(JSON.stringify({ event: "config_error_missing_vapid", requestId }));
    return jsonResponse({ success: false, error: "Server not configured", requestId }, 500);
  }
  webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);

  let payload: DispatchPayload;
  try {
    payload = (await req.json()) as DispatchPayload;
  } catch {
    return jsonResponse({ success: false, error: "Invalid JSON body", requestId }, 400);
  }
  if (!payload.notification_id) {
    return jsonResponse({ success: false, error: "Missing notification_id", requestId }, 400);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) {
    console.error(JSON.stringify({ event: "config_error_missing_supabase_env", requestId }));
    return jsonResponse({ success: false, error: "Server not configured", requestId }, 500);
  }
  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  try {
    const { data: notification, error: notifError } = await admin
      .from("notifications")
      .select("id, user_id, type, title, message, action_url, recipient_id, created_at")
      .eq("id", payload.notification_id)
      .maybeSingle();

    if (notifError) {
      console.error(JSON.stringify({ event: "notification_lookup_failed", requestId, error: notifError }));
      return jsonResponse({ success: false, error: "Failed to load notification", requestId }, 500);
    }
    if (!notification) {
      return jsonResponse({ success: false, error: "Notification not found", requestId }, 404);
    }

    // Acknowledged emergency: silence the ring on the account's Android phones. Best effort, no ledger, no retry.
    if (payload.cancel === true) {
      if (Deno.env.get("ANDROID_INSISTENT_EMERGENCY") !== "true" || String(notification.type) !== "emergency_call" || !isFcmConfigured()) {
        return jsonResponse({ success: true, cancelled: 0, requestId });
      }
      const { data: androidRows } = await admin
        .from("device_push_tokens")
        .select("id, token")
        .eq("user_id", notification.user_id)
        .eq("platform", "android");
      const cancelled = await Promise.all(
        ((androidRows ?? []) as Array<{ id: string; token: string }>).map(async (d) => {
          const r = await sendFcmData(d.token, { kind: "emergency_ring_cancel", id: notification.id as string }, { androidChannel: "vireek_emergency_v2", ttlSeconds: 60 });
          if (!r.ok && r.unregistered) await admin.from("device_push_tokens").delete().eq("id", d.id);
          return r.ok;
        }),
      );
      return jsonResponse({ success: true, cancelled: cancelled.filter(Boolean).length, requestId });
    }

    // Per-person notifications (comment @mentions / thread replies): honour the
    // recipient's own switch, then limit delivery to that person's devices.
    if (notification.recipient_id && String(notification.type).startsWith("comment_")) {
      const { data: pref } = await admin
        .from("profiles")
        .select("notify_comment_mention")
        .eq("id", notification.recipient_id)
        .maybeSingle();
      if (pref?.notify_comment_mention === false) {
        return jsonResponse({ success: true, sent: 0, skipped: "recipient_muted", requestId });
      }
    }

    const { data: allSubscriptions, error: subsError } = await admin
      .from("push_subscriptions")
      .select("id, endpoint, p256dh, auth_key, subscriber_user_id")
      .eq("user_id", notification.user_id);

    if (subsError) {
      console.error(JSON.stringify({ event: "subscriptions_lookup_failed", requestId, error: subsError }));
      return jsonResponse({ success: false, error: "Failed to load subscriptions", requestId }, 500);
    }

    // Targeting: a notification may be limited to specific people (e.g. @mentions).
    // Explicit ids from the dispatcher win; otherwise a notification addressed to one
    // person (recipient_id) goes only to that person's devices. Devices with no known
    // owner are never used for a person-addressed notification (privacy).
    // The same rule applies to browsers and to native devices.
    const subscriberIds: string[] | null = Array.isArray(payload.subscriber_user_ids)
      ? payload.subscriber_user_ids
      : notification.recipient_id
        ? [notification.recipient_id as string]
        : null;
    const isTargeted = (subscriberUserId: string | null): boolean =>
      !subscriberIds ||
      (subscriberUserId !== null && subscriberIds.includes(subscriberUserId)) ||
      (payload.include_unattributed === true && subscriberUserId === null);

    const webSubs = ((allSubscriptions ?? []) as PushSubscriptionRow[]).filter((s) => isTargeted(s.subscriber_user_id));

    // Native app devices (FCM). Skipped entirely while FCM_SERVICE_ACCOUNT_JSON is not set.
    let devices: DeviceTokenRow[] = [];
    let devicesLookupFailed = false;
    if (isFcmConfigured()) {
      const { data: deviceRows, error: devicesError } = await admin
        .from("device_push_tokens")
        .select("id, token, subscriber_user_id, app_version, platform")
        .eq("user_id", notification.user_id);
      if (devicesError) {
        console.error(JSON.stringify({ event: "device_tokens_lookup_failed", requestId, error: devicesError }));
        devicesLookupFailed = true;
      } else {
        devices = ((deviceRows ?? []) as DeviceTokenRow[]).filter((d) => isTargeted(d.subscriber_user_id));
      }
    }

    if (webSubs.length === 0 && devices.length === 0) {
      console.log(JSON.stringify({ event: "no_subscriptions", requestId, user_id: notification.user_id }));
      // A failed device lookup is not "nobody to notify": leave the row undispatched so push-retry-sweep tries again.
      if (!devicesLookupFailed) await markDispatched(admin as unknown as DispatchClient, notification.id as string);
      return jsonResponse({ success: true, sent: 0, requestId });
    }

    const url = notification.action_url || "/dashboard";
    // Person-addressed notifications keep their own tag so two mentions never replace each other.
    // Emergency / alert-tier types and new leads get their own tag, so two of them never replace each other on the device.
    const tag = pushTagFor({ id: notification.id as string, type: String(notification.type), recipient_id: notification.recipient_id as string | null });
    const policy = policyFor(String(notification.type));
    // Android emergency as a data message the app turns into a looping ring (VireekRingMessagingService).
    // Off unless ANDROID_INSISTENT_EMERGENCY=true AND ANDROID_INSISTENT_MIN_APP_VERSION names the first app build that ships
    // the native ring: an older build would drop the data message and the emergency would never show. Fail closed.
    const insistentMinVersion = Deno.env.get("ANDROID_INSISTENT_MIN_APP_VERSION") ?? "";
    const insistentRingOn = Deno.env.get("ANDROID_INSISTENT_EMERGENCY") === "true" && insistentMinVersion !== "";
    const db = admin as unknown as LedgerClient;
    const ledgerNotif = {
      id: notification.id as string,
      user_id: notification.user_id as string,
      type: String(notification.type),
      created_at: (notification.created_at as string | null) ?? null,
    };
    // Web cannot choose a sound; the only control is `silent` (quiet tier). Read by public/sw.js.
    const webTier = resolveTier(String(notification.type));
    const notificationPayload = JSON.stringify({
      title: notification.title,
      body: notification.message,
      url,
      tag,
      silent: webTier.webSilent,
    });

    const webResults: DeliveryResult[] = await Promise.all(
      webSubs.map((sub) =>
        deliverOnce(
          db, ledgerNotif, "web", sub.id,
          async (remainingTtl) => {
            try {
              await webpush.sendNotification(
                { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth_key } },
                notificationPayload,
                { ...webPushOptions(String(notification.type), remainingTtl), timeout: 8000 },
              );
              return { ok: true };
            } catch (error) {
              const statusCode = (error as { statusCode?: number })?.statusCode;
              if (statusCode === 404 || statusCode === 410) {
                await admin.from("push_subscriptions").delete().eq("id", sub.id);
                return { ok: false, gone: true, status: statusCode };
              }
              console.error(JSON.stringify({ event: "push_send_failed", requestId, subscription_id: sub.id, statusCode }));
              return { ok: false, status: statusCode ?? 0, code: statusCode ? `http_${statusCode}` : "network" };
            }
          },
          { ttlSeconds: policy.ttlSeconds },
        ),
      ),
    );

    const subIds = [...new Set(devices.map((d) => d.subscriber_user_id).filter((x): x is string => !!x))];
    const prefsById = new Map<string, MobilePrefs>();
    if (subIds.length) {
      const { data: prefRows } = await admin
        .from("user_mobile_surface_prefs")
        .select("user_id, hide_customer_names, time_sensitive_enabled")
        .in("user_id", subIds);
      for (const r of prefRows ?? []) {
        prefsById.set(r.user_id as string, {
          hide_customer_names: r.hide_customer_names as boolean,
          time_sensitive_enabled: r.time_sensitive_enabled as boolean,
        });
      }
    }
    // Per-tier "sound off" override. Separate, failure-tolerant query: if the column is not migrated yet,
    // the privacy prefs above still apply and nobody is muted.
    const soundOffById = new Map<string, ReturnType<typeof parseSoundOffTiers>>();
    if (subIds.length) {
      const { data: soundRows, error: soundErr } = await admin
        .from("user_mobile_surface_prefs")
        .select("user_id, sound_off_tiers")
        .in("user_id", subIds);
      if (!soundErr) {
        for (const r of soundRows ?? []) soundOffById.set(r.user_id as string, parseSoundOffTiers(r.sound_off_tiers));
      }
    }
    const deviceResults: DeliveryResult[] = await Promise.all(
      devices.map((device) =>
        deliverOnce(
          db, ledgerNotif, "native", device.id,
          async (remainingTtl) => {
            const basePrefs = (device.subscriber_user_id && prefsById.get(device.subscriber_user_id)) || DEFAULT_PREFS;
            const prefs: MobilePrefs = {
              ...basePrefs,
              sound_off_tiers: (device.subscriber_user_id && soundOffById.get(device.subscriber_user_id)) || [],
            };
            const mp = buildMobilePayload(
              { type: String(notification.type), title: notification.title, message: notification.message },
              prefs,
              { appVersion: device.app_version },
            );
            // A person who muted emergency sound gets the quiet channel (tier stays "emergency"), so also require an emergency channel.
            const ringsNatively = insistentRingOn && device.platform === "android" && mp.tier === "emergency" &&
              (mp.androidChannel === "vireek_emergency_v2" || mp.androidChannel === "vireek_critical") &&
              versionAtLeast(device.app_version, insistentMinVersion);
            const result = ringsNatively
              ? await sendFcmData(
                device.token,
                { kind: "emergency_ring", id: ledgerNotif.id, title: mp.title, body: mp.body, url, tag, channel: mp.androidChannel },
                { androidChannel: mp.androidChannel, ttlSeconds: remainingTtl },
              )
              : await sendFcm(device.token, {
                title: mp.title, body: mp.body, url, tag,
                androidChannel: mp.androidChannel, interruptionLevel: mp.interruptionLevel,
                category: mp.category, severity: mp.severity, haptic: mp.haptic,
                tier: mp.tier, iosSound: mp.iosSound, ttlSeconds: remainingTtl,
              });
            if (result.ok) return { ok: true };
            if (result.unregistered) {
              await admin.from("device_push_tokens").delete().eq("id", device.id);
              return { ok: false, gone: true, status: result.status };
            }
            console.error(JSON.stringify({ event: "fcm_send_failed", requestId, device_id: device.id, status: result.status }));
            return { ok: false, status: result.status ?? 0, code: result.status ? `http_${result.status}` : "network" };
          },
          { ttlSeconds: policy.ttlSeconds },
        ),
      ),
    );

    const results: DeliveryResult[] = [...webResults, ...deviceResults];
    const sent = results.filter((r) => r.ok).length;
    const pruned = results.filter((r) => r.pruned).length;

    const retrying = results.filter((r) => r.retry).length;
    const skipped = results.filter((r) => r.skipped).length;
    if (!devicesLookupFailed) await markDispatched(admin as unknown as DispatchClient, notification.id as string);

    console.log(JSON.stringify({ event: "push_dispatch_complete", requestId, notification_id: notification.id, sent, pruned, retrying, skipped }));
    return jsonResponse({ success: true, sent, pruned, retrying, skipped, total: results.length, requestId });
  } catch (error) {
    console.error(JSON.stringify({ event: "push_function_error", requestId, error: error instanceof Error ? error.message : String(error) }));
    return jsonResponse({ success: false, error: "Internal server error", requestId }, 500);
  }
});
