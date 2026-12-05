---
owner: TBD
kind: runbook
area: voice
last_tested: never
next_test: TBD
---
# Game days: fault injection in staging

**Status: scripts written and unit-tested with fakes. NOT RUN against a real staging project.** Every result table below is empty until a person runs it. Owner: `TODO(owner)`.

Basis: `docs/runbooks/voice-fmea.md` (rows cited per scenario), `voice-resilience.md`, `voice-first-staging-drill.md`. The older `scripts/gameday/voice-gameday.mjs` (4 ladder drills) stays; `gameday.mjs` adds webhook and DB scenarios and shares one guard.

## 1. Safety rules
- **Staging only, enforced in code.** `scripts/gameday/lib/staging-guard.mjs` refuses unless all hold: `--i-am-on-staging` on the command line; `STAGING_PROJECT_REF` set; every target URL (functions, DB) belongs to exactly that Supabase project; the ref is not in `PRODUCTION_PROJECT_REFS`; no host is a production host (`vireek.com`, `www.`, `api.`, `app.`, plus `PRODUCTION_HOSTS`); localhost/custom domains are refused. Exit code 2, nothing is sent.
- **Server-side gate (already in code):** chaos faults are honored only where the functions have `VOICE_CHAOS_ENABLED=true` (`voice-resilience-admin`, `_shared/voice-resilience/runtime.ts`). Never set it in production.
- No vendor (Vapi, Twilio, Telnyx) is touched. Faults are synthetic outcomes, plain HTTP probes, or `pg_sleep` sessions on the staging DB.
- Set `PRODUCTION_PROJECT_REFS` every time (`TODO(owner)`: supply the production ref). Without it the guard still works (positive allow-list) but loses its second check.

## 2. Preconditions
- [ ] Everything in `voice-first-staging-drill.md` §Preconditions.
- [ ] `STAGING_STAFF_JWT` (staff), and for webhook/DB scenarios `STAGING_VAPI_SECRET` and `STAGING_DB_URL` (direct or pooler URL of the **staging** DB; needs `psql` on the runner).
- [ ] Nobody real is on staging; alert recipients are test recipients; a second person knows the run is happening.
- [ ] Record the staging pool size and compute size in the results sheet (`TODO(owner)`), they decide how hard the DB scenario hits.

## 3. Scenarios (FMEA mapping)
`node scripts/gameday/gameday.mjs --list` prints the same table.

| Scenario | Injection | FMEA rows | Expected | How it is judged |
|---|---|---|---|---|
| `engine_down` | `set_chaos` | 3, 5 | ladder reaches L2 | level >= 2 within 8 min, back to L0 within 25 min after clearing |
| `engine_slow` | `set_chaos` (9 s latency outcomes) | 4, 6 | ladder reaches L1 | same |
| `tools_down` | `set_chaos` | 10 | ladder reaches L1 | same |
| `carrier_down` | `set_chaos` | 1 | breaker opens, ladder stays L0 | max level over a 3 min window is 0 |
| `sms_down` | `set_chaos` | 18 | **unverified**, observe | OBSERVED: record max level, no pass/fail |
| `webhook_bad_secret` | POST wrong `x-vapi-secret` | 9 | 401 `{"error":"Unauthorized"}` from the app | a 401 from the gateway (`code` in body) = INCONCLUSIVE (check `verify_jwt` for `vapi-webhook`) |
| `webhook_wrong_method` | GET | 9 | 405 | same rule |
| `webhook_invalid_json` | POST `{not json` with the real staging secret | 13, 14 | any 4xx, never 5xx | status 400-499 |
| `db_latency` | N `psql` sessions of `pg_sleep(S)` (default 5 x 60 s) | 12 | `status-feed` latency rises, then recovers | after-p95 <= max(2 x, +500 ms) of baseline p95; the rise itself is recorded, not judged (`TODO(owner)`: set an SLO) |
| `webhook_outage_reconcile` | manual | 14, 15 | missed calls recovered or flagged | §5 |
| `provider_keys_expired` | manual | 9 | breaker + ladder react to a rejected key | §5 |

**Known gap (verified in code):** `voice-resilience-admin` accepts `db_slow`, `tts_fail`, `keys_expired`, but `voice-health-tick` maps only the five faults above. Setting those three does **nothing**. That is why DB latency uses real `pg_sleep` pressure and key expiry is manual. A test (§7) fails if this list drifts. Decision for `TODO(owner)`: wire them in `CHAOS_TARGET`, or remove them from `FAULTS`.

## 4. Run
```
export STAGING_PROJECT_REF=<staging ref>            PRODUCTION_PROJECT_REFS=<prod ref>
export STAGING_FUNCTIONS_URL=https://<staging ref>.supabase.co/functions/v1
export STAGING_STAFF_JWT=<jwt>  STAGING_VAPI_SECRET=<staging secret>  STAGING_DB_URL=<staging db url>
node scripts/gameday/gameday.mjs --i-am-on-staging --dry-run        # guard + plan, sends nothing
node scripts/gameday/gameday.mjs --i-am-on-staging --only webhook_bad_secret,webhook_wrong_method,webhook_invalid_json
node scripts/gameday/gameday.mjs --i-am-on-staging --only engine_down
node scripts/gameday/gameday.mjs --i-am-on-staging --only db_latency
```
Run one group at a time, the ladder scenarios take up to ~30 min each. Output: `docs/runbooks/gameday-results/<date>-gameday.json` (no secrets are written; commit it). Statuses: PASSED, FAILED, BLOCKED (missing credential/tool), INCONCLUSIVE, OBSERVED, MANUAL. Only PASSED is a pass. Exit code 1 if anything FAILED.

**Abort:** Ctrl+C (the script clears every fault it set), or `set_chaos` with `active:false`, or unset `VOICE_CHAOS_ENABLED`. If the script prints `CLEANUP FAILED`, clear the fault by hand before doing anything else. DB sessions end when the script exits or on `select pg_terminate_backend(pid) from pg_stat_activity where query like 'select pg_sleep%'` (staging only).

## 5. Manual scenarios
1. **Webhook outage + reconcile (rows 14, 15):** disable/undeploy the staging `vapi-webhook` for ~10 min while placing 3 test calls; re-enable; run `voice-reconcile`; record calls recovered / flagged / lost. Do not rely on `fallbackDestination` until this passes (FMEA row 3).
2. **Provider key expired (row 9):** revoke or replace the **staging** engine key only; note time to breaker open, ladder level, owner alert, status-page entry; restore the key and note recovery.
3. Place real test calls at each level as in `voice-first-staging-drill.md` §Manual checks.

## 6. Results template
Copy per run. Fill only from a real run; leave blanks blank.

**Run:** date ____ · staging ref ____ · pool size ____ · compute ____ · operator ____ · observer ____ · commit ____ · JSON file ____

| Scenario | FMEA | Status | Expected | Observed | Time to react | Time to recover | Customer-visible impact | Follow-up issue |
|---|---|---|---|---|---|---|---|---|
| engine_down | 3, 5 | | L2 | | | | | |
| engine_slow | 4, 6 | | L1 | | | | | |
| tools_down | 10 | | L1 | | | | | |
| carrier_down | 1 | | L0 | | | | | |
| sms_down | 18 | | observe | | | | | |
| webhook_bad_secret | 9 | | 401 app | | n/a | n/a | | |
| webhook_wrong_method | 9 | | 405 | | n/a | n/a | | |
| webhook_invalid_json | 13, 14 | | 4xx | | n/a | n/a | | |
| db_latency | 12 | | recovers | baseline p95 / during p95 / after p95: | | | | |
| webhook_outage_reconcile | 14, 15 | | recovered/flagged | | | | | |
| provider_keys_expired | 9 | | breaker opens | | | | | |

**Findings:** (what surprised us; each gets an owner and a date) ____
**FMEA update:** rows whose "Mitigation (now)" or S·L·D changed: ____
**Runbook update:** set `last_tested` / `next_test` / `evidence` in this file's frontmatter only after a real run.

## 7. Tests (no network, no Deno)
```
node --test scripts/gameday/gameday.test.mjs scripts/gameday/lib/staging-guard.test.mjs
```
Covers the guard (production host, wrong ref, localhost, pooler URLs), fault cleanup on error, pass/fail logic, webhook classification, DB recovery logic, and drift against `voice-health-tick`, `voice-resilience-admin`, the router, and the FMEA rows. They prove the harness, not the platform.
