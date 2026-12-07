# Vireek — Reference architecture (buyer overview)

> **DRAFT — not for external distribution yet.** Owner: `TODO(owner)` · Approved by: `TODO(owner)` · Last verified against code: `TODO(owner: date + commit)`.
> Derived from `ARCHITECTURE.md`; every statement below was re-checked against files in the repository. Anything that could not be
> verified was removed or is marked **[VERIFY]** / **TODO(owner)**. Section 9 is **internal** and must be deleted before this goes to a buyer.
> Legal wording (DPA, transfer mechanism, certifications) is **TODO(counsel)** and is deliberately absent.

## 1. System at a glance

```
 Browser (React SPA, PWA)  /  Mobile shell (Capacitor)
        │  HTTPS, Supabase JS client (anon key + user JWT)
        ▼
 Static host ........ TODO(owner): Vercel or Cloudflare Worker (decision D-6, still open)
        │
        ▼
 Supabase project (one control plane)
   ├─ Auth                       users, sessions, MFA
   ├─ Postgres + Row Level Security   tenant boundary
   ├─ Realtime                   live dashboards
   ├─ Storage (private buckets)  photos, evidence, backups
   ├─ Edge Functions (Deno)      all server-side logic, webhooks, scheduled jobs
   └─ pg_cron / pg_net           scheduled SQL, database → function calls
        │
        ▼
 Third-party providers called from edge functions (voice, SMS/email, payments, AI models, …)
 → authoritative list: public sub-processor page (`src/lib/subprocessors.ts`), see §6
```

| Layer | What it is | Evidence |
|---|---|---|
| Web app | React single-page app, every route lazy-loaded, installable as PWA | `src/App.tsx`, `public/sw.js` |
| Mobile | Capacitor shells: *Vireek Field* (`com.vireek.field`) and *Vireek Home* (`com.vireek.home`, built with `VIREEK_APP=home`) | `capacitor.config.ts` |
| Backend | Supabase Edge Functions (Deno), one folder per function under `supabase/functions/` | `supabase/functions/*/index.ts` |
| Data | Postgres with RLS on tenant tables; schema evolves only through `supabase/migrations/` | migrations, `docs/generated/TABLES.md` |
| Edge security headers | HSTS, CSP, frame rules defined once in `vercel.json` (the Worker re-applies the same rules) | `vercel.json`, `worker/index.ts` |

## 2. Tenancy and isolation

- A **tenant is an account owner**. Business tables carry a `user_id` that holds the *owner's* profile id.
- Row Level Security policies compare that column to `public.get_account_owner_id()`, which returns the caller's own id for owners and `team_members.account_owner_id` for team members (defined in `20260821101104_create_profiles_and_team_members.sql`).
- Writes that must not be client-controlled go through `SECURITY DEFINER` functions or service-role edge functions instead of table policies.
- Roles: `profiles.role` is `owner | admin | member`; Vireek's own employees are marked `profiles.is_staff` and use separate `/staff/*` routes guarded by `StaffRoute`.
- Public flows (booking page, customer portal, demo chat) have no user session: they use token-gated functions and rate-limit tables.
- Per-tenant custom RBAC, session policy and IP allow-list exist for enterprise accounts (`ProtectedRoute` + `check-ip-policy`). **[VERIFY]** which of these are enabled on which plan — `TODO(owner)`.

**What we do not claim here:** a penetration-test result, a SOC 2 report or any isolation guarantee beyond the RLS design above. The repository holds readiness material only (`docs/compliance/SOC2_READINESS.md`). `TODO(owner)`: attach audit/pen-test status if and when it exists.

## 3. Main data flows

| Flow | Path |
|---|---|
| **Inbound call** | Caller → voice provider → `vapi-webhook` (verified by shared secret) → AI answers using the tenant's business profile and knowledge base → `calls` row, lead/booking, notification → dashboard, push |
| **Messages** | Provider webhook (`sms-webhook`, `email-webhook`, `whatsapp-webhook`) → conversation tables → AI draft or human reply → `sms-send` / `email-send`; sending goes through a compliance layer (opt-out / do-not-contact checks) |
| **Payments / subscription** | UI → `create-checkout-session` (validates the user JWT) → Stripe → `stripe-webhook` (verifies signature, records each event once by event id in `billing_events`) → account plan state |
| **Integrations** | OAuth start/callback functions per provider (`google-calendar-*`, `hubspot-*`, `jobber-*`, `ads-*`). **[VERIFY]** token storage and encryption per provider — `TODO(owner)` |
| **Public API / agents** | `api-v1` (API key stored as SHA-256 hash, read scopes) and `mcp-server` (agent key, per-tool scopes, rate limit and daily quota; writes require approval and an idempotency key) |
| **Device / sensor data** | Device → `iot-ingest` (device key, size-capped batch) → telemetry tables → scheduled analysis → predictions/missions |

AI calls go through one router (`supabase/functions/_shared/ai-core/`): a task maps to an ordered provider chain, usage and cost are logged (`ai_usage_logs`) and budget limits are stored per account (`ai_budget_limits`). **[VERIFY]** what happens when a limit is hit — `TODO(owner)`.

## 4. Regions and data residency

State this plainly to buyers:

- **Production data is hosted in the United States.** The control plane (accounts, customers, jobs, billing, transcripts) is US-based.
- A fail-closed router for *recordings and sealed fields* exists (`REGION_CODES = us | eu | ca`), but in the migrations `eu` and `ca` are seeded `is_available = false`, so **no non-US region is offered today**. **[VERIFY against the live database]** before any customer sees this page.
- UK and AU are not representable in the current schema.
- Live voice and LLM processing run at US providers.
- **Do not advertise data residency.** `TODO(counsel)`: approved wording for cross-border transfers.

## 5. Scheduling and background work

Two mechanisms: `pg_cron` jobs created by migrations, and edge functions called by an external scheduler with an `X-Cron-Secret` header. Functions that are intentionally *not* scheduled are recorded in `docs/governance/cron-exemptions.json`. Generated catalog: `docs/generated/CRON_CATALOG.md`.

## 6. Sub-processors

The only customer-facing source of truth is `src/lib/subprocessors.ts` (rendered on the public Sub-processors page and Trust Center).
**Do not copy vendor names into this document.** Known gap: other vendors appear in code and docs but not on the public list (decision D-8, open). Until D-8 is closed, send buyers the public page and nothing more specific. `TODO(counsel)`: approve the final list and notice process.

## 7. Failure modes

Behavior below is what the code does; **no uptime or recovery number is promised.** The repo's SLO file is explicitly *proposed, not measured* (`docs/SLO.md`).

| If this fails | What happens | Evidence |
|---|---|---|
| An AI provider errors, hits quota or is down | Router falls through to the next provider in the chain | `_shared/ai-core/registry.ts`, `router.ts` |
| A webhook is delivered twice or out of order | Stripe events are recorded once per event id; call lifecycle goes through a ledger for idempotency | `stripe-webhook`, `voice-reconcile` header |
| A call event never reaches us | `voice-reconcile` compares the voice provider's log with `calls` and replays missing calls through the normal webhook; pages when something stays unrecovered | `supabase/functions/voice-reconcile` |
| The user is offline, the app is in maintenance, or the backend is degraded | App shows offline / maintenance / degraded states; maintenance can be switched on via a remote status JSON without a redeploy | `src/components/system/ConnectivityShell.tsx`, `RUNBOOK.md` |
| A realtime connection drops | Client hook exposes `connecting` / `live` / `reconnecting` so the UI shows a live indicator. **[VERIFY]** reconnect behavior | `src/lib/realtime.ts` |
| Data loss or corruption | Application-level logical backups to a private bucket with checksum, plus a weekly restore-integrity drill, **in addition to** the Supabase platform's own backups | `dr-backup-run`, `dr-restore-drill` |
| A tenant requests deletion or retention expires | Daily sweep executes retention policies and deletion requests after the grace period | `data-retention-sweep` |
| Production host outage | `TODO(owner)` — depends on D-6; no failover is documented in the repo |  |
| Supabase region outage | `TODO(owner)` — single control plane; no multi-region failover is documented in the repo |  |
| RTO / RPO | `TODO(owner)`: measured values only |  |

## 8. Fill-in checklist (owner)

1. Resolve D-6, then replace the host line in §1 and the host row in §7.
2. Re-verify §4 against the live `data_regions` / `tenant_residency` rows.
3. Close D-8 (sub-processor list) and get counsel sign-off on §6.
4. Provide RTO/RPO, backup retention and restore-drill results (§7).
5. Add real audit / certification status to §2, or leave it out.
6. Delete §9, set the approval fields at the top.

## 9. INTERNAL — verification log and mismatches (delete before sharing)

Checked on a static copy of the repository (no git history, no live services, nothing executed).

| # | `ARCHITECTURE.md` says | Repository shows | Action |
|---|---|---|---|
| M1 | Host "under decision"; §1 diagram names Vercel OR Worker | D-6 open; `docs/adr/production-hosting.md` says **undetermined**. `src/lib/subprocessors.ts` lists *Vercel* only; `wrangler.jsonc` and `worker/` also exist | Not resolved here. This doc leaves the host as `TODO(owner)` |
| M2 | "176 functions with an index.ts" | **511** folders with `index.ts` (excluding `_shared`) | Fix `ARCHITECTURE.md` §3.5 or regenerate via `npm run docs:inventory` |
| M3 | "~326 migrations" | **884** files in `supabase/migrations/` | Fix `ARCHITECTURE.md` §3.2 |
| M4 | "~340 pages, ~230 components, ~400 lib modules" | **802** page `.tsx`, **1125** component `.tsx`, **1047** top-level `src/lib/*.ts` (non-test) | Fix `ARCHITECTURE.md` §2.2; no counts used in this doc |
| M5 | Mobile: only `com.vireek.field` | `capacitor.config.ts` also defines `com.vireek.home` | Fixed in this doc; `ARCHITECTURE.md` §1 still stale |
| M6 | §1 third-party list (Plaid, ElevenLabs, Cohere, Meta, …) | Public list has Telnyx, Daily.co, PagerDuty that §1 omits; several §1 vendors are absent from the public list (D-8) | Resolve via D-8; this doc defers to the public list |
| M7 | Stray top-level `functions/` mirrors `agent-runtime` | `functions/` exists | Confirmed; only `supabase/functions/` deploys |
| M8 | "`audit_log` is append-only … readable only by the actual owner" | Not re-verified for this doc | Omitted from the buyer text |
| M9 | Region: not addressed in ARCHITECTURE.md | `docs/compliance/data-map.md` §2 says no non-US region is offered | Added §4, flagged **[VERIFY]** against the live DB |

Removed as unverifiable for buyers: provider-chain order, per-function secret names, cron cadences, table/function/page counts, CSP contents.
