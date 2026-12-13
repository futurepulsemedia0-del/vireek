# Instant alerts: emergency call, missed call, new lead

## Flow
1. Producers (database triggers, one `notifications` row each, deduplicated by `notifications.source_key`):
   `notify_on_emergency_call` (INSERT, and UPDATE when `calls.is_emergency` becomes true), `notify_on_missed_call`,
   `notify_on_new_lead`. Profile switches `notify_emergency_call / notify_missed_call / notify_new_lead` still apply.
2. `dispatch_push_notification` (pg_net) calls `send-push-notification`. Each target (browser subscription or native
   device) is claimed through `push_delivery_attempts`, so a repeated dispatch never sends the same push twice.
3. Provider options come from `_shared/notify/alertPolicy.ts`: TTL (emergency 30 min, alert 4 h, others longer),
   Web Push urgency, and a unique tag for emergency, missed call and new lead.
4. Transient failures (5xx, 429, timeout) are retried after 30 s, 2 min, 10 min, 30 min while the alert's TTL lasts.
   `push-retry-sweep` (every minute) re-dispatches due retries and alerts whose first dispatch never finished.
5. In the dashboard, `InstantAlertBanner` (flag `instant_alert_ring`) rings and asks for acknowledgement.
   "Acknowledge" calls `acknowledge_notification()`, which also closes the matching `escalation_events` row.

## Ring rules (in-app)
- Emergency: rings every 3 s for up to 60 s until acknowledged, silenced, or read. Missed call: two rings. Lead: one chime.
- Only alerts younger than 2 minutes ring; unacknowledged alerts younger than 15 minutes keep their banner.
- Follows the person's existing alert-sound switch (`vireek_notif_sound_enabled`). The banner always shows.
- Browsers block sound before a user gesture: the banner says so, and the first tap or key press unlocks it.
- A dropped realtime connection is covered by a re-read on reconnect, on tab focus, and every 20 s while disconnected.

## Deploy order
1. Apply migration `20290403000001_instant_alerts.sql`.
2. Deploy `send-push-notification`, `live-surface-dispatch` (shares `fcm.ts`) and the new `push-retry-sweep`
   (`--no-verify-jwt`). Deploying `send-push-notification` before the migration is safe: without the ledger RPC it
   sends once, exactly as before.
3. Schedule `push-retry-sweep` every minute with header `X-Cron-Secret: $CRON_SECRET`.
4. Deploy the web app. Turn the `instant_alert_ring` flag on for staff accounts first, then widen the rollout.

## Switches
- `instant_alert_ring` (feature flag): off = previous chime/toast behaviour in the dashboard.
- `PUSH_RETRY_DISABLED=true` (edge secret): `push-retry-sweep` does nothing.
- Per person: `user_mobile_surface_prefs.sound_off_tiers`, `hide_customer_names` (lock-screen text for emergency,
  missed call and new lead is generic while it is on, which is the default).

## Observability (no PII in any of it)
- Log events: `push_dispatch_complete` (sent, pruned, retrying, skipped), `push_send_failed`, `fcm_send_failed`,
  `push_retry_sweep_done` (due, dispatched, failed, closed, purged).
- Stuck or failing deliveries:
  `select status, count(*) from push_delivery_attempts where created_at > now() - interval '1 day' group by 1;`
- Alerts that never got a dispatch pass: `select id, type, created_at from notifications where push_dispatched_at is null
  and type in ('emergency_call','missed_call','new_lead') and created_at > now() - interval '30 minutes';`

## Limits
- Notification titles and messages written by the database triggers are English. Only the banner chrome is localized.
- A browser tab that is closed cannot ring. Web Push and native push deliver the system notification instead.
- iOS Critical Alerts are not used (no entitlement). Emergency is `time-sensitive` plus the emergency Android channel.
- iOS has no looping ring (it would need CallKit or Critical Alerts).

## Tests
- `npm run test:scripts:notify-tiers` : policy, ledger, FCM options, lock-screen text (node:test, no services).
- `npx vitest run src/lib/alertRinger.test.ts src/components/notifications src/locales/instantAlerts.locales.test.ts`
- `npm run test:instant-alerts-sql` : applies the real notification migrations plus 20290403000001 to an in-process
  Postgres. Needs `npm i --no-save @electric-sql/pglite`. RLS and grants are not exercised.
- `npm run test:push-e2e` : runs the real `send-push-notification` and `push-retry-sweep` under Deno against a fake
  PostgREST, a fake TLS Web Push service and a redirect for the Google FCM hosts (needs deno >= 2 and openssl).
  Real Apple/Google/browser push services and real devices are not exercised.

## Android looping ring (optional, off by default)
Without it an emergency on Android plays the emergency channel's ringtone once (the push is a normal notification message
that the system shows even when the app is closed). With it, an emergency is sent as the data message `emergency_ring`; the app
posts the same notification with `FLAG_INSISTENT`, so the sound repeats until the notification is opened, silenced, cancelled,
or 60 s pass. The server sends `emergency_ring_cancel` to the account's Android phones when the call is acknowledged anywhere.

Trade-off, decide before turning it on: a data message depends on the app being able to start. Aggressive battery managers
(some Xiaomi/Huawei/Oppo/Samsung settings) can delay or drop it, while system-shown notification messages are more robust.
Hence the server falls back to the normal notification message for: iOS, web, non-emergency types, a person who muted emergency
sound, and every Android build older than `ANDROID_INSISTENT_MIN_APP_VERSION`.

Server settings (edge function secrets): `ANDROID_INSISTENT_EMERGENCY=true` and `ANDROID_INSISTENT_MIN_APP_VERSION=<first app
version that contains VireekRingMessagingService>`. Both are needed; with either missing nothing changes (fail closed).

Native files (all new): `VireekEmergencyRing.java`, `VireekRingMessagingService.java` (extends the plugin's MessagingService),
`VireekRingActionReceiver.java`, `res/values*/vireek_ring_strings.xml`, plus three entries in `AndroidManifest.xml`.
Compiled here only with javac against android.jar (API 34), the plugin's real MessagingService source and hand-written androidx
and Firebase stubs. Not built with Gradle and not run on a device.

Device test matrix before enabling in production: app open / background / swipe-closed / Doze / battery saver, on at least a
Pixel, a Samsung and a Xiaomi; Android 8, 12, 13+ (POST_NOTIFICATIONS); acknowledge on the web while the phone rings (must go
quiet); Silence action; tap opens /dashboard/calls; muted emergency channel must not ring; do-not-disturb behaviour.
