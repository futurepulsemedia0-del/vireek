# Homeowner widgets (PWA)

Scope shipped: web push + "Add to Home Screen" ETA/booking card for homeowners, PWA only.

## How it works
- Homeowner has no account; the job link token (`/track/:token`, `jobs.reschedule_token`) is the credential.
- `/track/*` swaps `<link rel="manifest">` to `/homeowner.webmanifest` (id `/track/`, scope `/track/`) while the page is open; the staff manifest stays the default everywhere else.
- Home Screen icon opens `/track/?source=pwa` -> `TrackingHomePage` resumes the last followed visit (kept in localStorage, 3-day TTL) or explains how to get a link.
- Card data: edge function `homeowner-eta` (POST `{token}` -> minimal card; no coordinates, customer name, photo or review token; uniform 404 for any non-available token; `no-store`; 60 req/min/IP per isolate).
- Push: RPC `homeowner_push_subscribe` / `_unsubscribe` (token-gated, honours `allow_live_tracking`, max 5 devices/job); trigger `dispatch_homeowner_push` -> edge function `send-homeowner-push` (secret-gated, VAPID). Throttle: ETA updates at most every 5 min per device; status changes (on the way / arrived / cancelled) always sent once.
- iOS: web push works only for the installed Home Screen app (iOS 16.4+) — the card says so.

## Config to supply
- `VITE_VAPID_PUBLIC_KEY`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `PUSH_DISPATCH_SECRET`, `app.settings.edge_function_base_url`, `app.settings.push_dispatch_secret` (same as staff push). `TODO(owner)`.
- Notification wording/consent text shown before enabling push: `TODO(counsel)` review per jurisdiction (this build shows only a neutral explanation line).

## Follow-up (documented, NOT built): native iOS widget / App Clip
- Widget: WidgetKit extension reading `homeowner-eta` (POST token from a shared App Group container), timeline refresh by `poll_after_seconds`; Live Activity via APNs would replace polling. Needs Apple Developer account, bundle ids, App Group — `TODO(owner)`.
- App Clip: invocation URL `https://<domain>/track/<token>` with an Associated Domains entry + `apple-app-site-association` — `TODO(owner)` domain and app id.
- Android: Trusted Web Activity / widget is a separate follow-up.

## Open decisions
1. Shared (DB-backed) rate limit for `homeowner-eta` instead of per-isolate.
2. One device following several jobs (today: one active job per device endpoint).
3. Fixed-window limiter key is the first `x-forwarded-for` hop; confirm the platform sets it trustworthily.
