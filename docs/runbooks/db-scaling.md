---
owner: TBD
kind: runbook
area: unassigned
last_tested: never
next_test: TBD
---
# Database scaling: pooling, read-replica routing, baselines

**Status: documentation and proposals only. No production setting was changed. No load test has been run, so the baseline tables in §5 are empty on purpose.** Owner: `TODO(owner)`. Tags: **[VC]** verified in code (snapshot, may differ from the live repo) · **[VERIFY]** needs the live Supabase project/docs · **[PROPOSAL]** a decision for the owner.
Related: `docs/SCALE_READINESS.md`, `docs/audit/05b-scalability-reliability.md` (P-02, P-06, P-09), `database-outage.md`, `docs/SLO.md`.

## 1. How the app reaches Postgres today [VC]
- Edge functions use `supabase-js` (`createClient(SUPABASE_URL, SERVICE_ROLE_KEY)`, e.g. `_shared/data-platform/http.ts`). That is PostgREST over HTTPS: **the function holds no Postgres connection**. Connection limits that matter there are PostgREST's own pool and plan limits, not the pooler mode chosen by the function. [VERIFY pool size on the project]
- Only two files open raw Postgres connections (`node scripts/db/check-direct-db-connections.mjs`):
  1. `dr-restore-drill` (`postgres(dbUrl, { max: 1 })` on `SUPABASE_DB_URL`): CREATE/DROP of a scratch schema with parameterised inserts, no `prepare:false`.
  2. `_shared/data-platform/adapters/postgres.ts`: a customer-supplied external DB, already `prepare: false`.
- BI/Grafana readers get a database login (`bi-export-run`, `grafana_voice_ro`): they connect from outside, host `db.<ref>.supabase.co:5432` (direct) is what the UI shows. Those are the connections most likely to pile up.
- Transaction-mode hazards found in SQL: session-level advisory locks **0** (122 `pg_advisory_xact_lock`, safe), `NOTIFY pgrst` only inside migrations (run by the CLI over a direct connection). So today nothing in `supabase/` depends on session state, which is what makes transaction mode viable.

## 2. Pooling [PROPOSAL, nothing applied]
| Connection type | Use | Why |
|---|---|---|
| Browser/app, edge functions (`supabase-js`) | nothing to choose, HTTPS | no Postgres session |
| BI tools, Grafana, any new direct client | **transaction pooler** (port 6543), `prepare: false` / no named prepared statements | many short clients, few server connections |
| `dr-restore-drill` and migrations (`supabase db push`, `psql`) | **direct or session mode** (5432) | DDL, scratch schema, `NOTIFY`, long sessions |
| Long reports, `LISTEN`, session `SET`, temp tables, session advisory locks | session/direct | break or behave differently in transaction mode |

Rules for any code that opens a Postgres connection: (1) no session state outside a transaction (`SET LOCAL`, not `SET`); (2) `pg_advisory_xact_lock`, never the session variant; (3) `prepare: false` with `postgres.js`; (4) `max` small and explicit (edge isolates are many and short-lived); (5) must be added to the ALLOWED list in `scripts/db/check-direct-db-connections.mjs` after review.

Settings to decide (`TODO(owner)`, read them from the Supabase dashboard first, do not guess): pool mode = transaction; default pool size ____ ; max client connections ____ ; project compute size ____ ; `max_connections` ____ ; reserved for PostgREST/auth/realtime ____ . Sizing rule of thumb to check against measurements: server connections needed ≈ peak queries/s × mean query seconds (Little's law); keep the pooler size below `max_connections` minus the reserved share.
Local CLI equivalent (`supabase/config.toml` has no `[db]` section today, so it was **not** edited; adding `[db.pooler]` changes `supabase start` for CI and local dev): `[db.pooler] enabled = true`, `pool_mode = "transaction"`, `default_pool_size`, `max_client_conn`. [VERIFY key names against the installed CLI version]

## 3. Read-replica routing candidates [PROPOSAL]
Prerequisite [VERIFY]: a read replica exists on the project's plan, how reads reach it from `supabase-js`/PostgREST (automatic for GET vs a separate URL), replica region/size, and the typical replay lag measured with `load/db-baseline.sql` §6. Nothing below is routed today.

Good candidates (read-only, tolerate seconds of staleness) [VC]:
| Where | Why it qualifies | Staleness check |
|---|---|---|
| `metrics-query` → `loadMetricData` (`_shared/data-platform/loader.ts`) | up to 5 paged scans, 20k rows each (jobs, quotes, calls, recoveries) + `job_cost_entries`, no writes; takes any Db client, so the seam already exists | dashboards, minutes-old is fine |
| `officialMetricFacts` (Ask Vireek), `loadAudienceData` (reverse-ETL, up to 50k customers + 100k jobs) | same loader, heavy reads | fine |
| `bi-gateway` `readRows` (dataset pages) and `bi-export-run` reads | read-heavy by design, rate-limited per token | the `bi_begin_request` **rate-limit RPC writes**: keep it on the primary |
| BI/Grafana/Power BI logins | external, bursty | point these at the replica host, not the primary |
| `scheduled-reports-run`, `executive-report-run` data reads | batch, off-peak | their delivery/status writes stay on the primary |
| `status-feed` → `public_status_feed()` (STABLE, SECURITY DEFINER) | public, unauthenticated, aggregates 30 days of `synthetic_sli_events` on every hit; also the page people open during an incident | needs a replica in a **different failure domain** to help in a primary outage (FMEA row 21) [VERIFY], and a cache in front |
| Evidence queries (`perf.top_queries`, etc.) | admin diagnostics | fine |
| `api-v1` GET list endpoints | reads, but `api_v1_admit` (limiter/quota) writes: split admission from the read | per-key limits stay on the primary |

Must stay on the primary: anything read-after-write (booking, dispatch, job status), entitlement/plan checks and billing state, `voice-front-door` level/contact reads and the webhook ledger (`claim`/`reclaim`), rate limiters and idempotency keys, auth/permission lookups, outbox/DLQ.
Risks: replication lag (a user saves, then a report shows old data: show "as of" time, `generated_at` already exists in `metrics-query`), replica failover behaviour, RLS cost is the same on a replica (`05b` P-02 applies there too), extra cost.
Suggested first step if approved: route only `loadMetricData` callers by passing a replica-backed client (it already accepts one), behind a flag, with a fallback to the primary on error. `TODO(owner)`: approve, or choose none.

## 4. Order of work [PROPOSAL]
1. Read the real settings (§2 list) and record them here. 2. Run the baselines in §5 on staging **before** changing anything. 3. Apply pooler changes on staging, repeat §5, compare. 4. Move BI/Grafana to the pooler (or replica) first, they are the least risky. 5. Replica routing for §3 candidates, one at a time, behind a flag. 6. Only then production, in a change window (`docs/change-calendar.md`), one change at a time, with a rollback line written down beforehand.
Rollback: pooler/DSN changes are config, revert the connection string/mode; replica routing is a flag, switch it off and the primary serves everything.

## 6. Existing load assets (what they exercise)
`load/k6/api-v1.load.js` (public API reads, per-key 120/min), `booking-and-overview.load.js` (booking RPCs + dashboard queries, needs `USER_JWT`), `webhook.soak.js` / `webhook.dupes.load.js` (ledger writes), `workflow-executor.load.js`. All refuse production hosts (`load/k6/lib.js`). Weekly smoke: `.github/workflows/k6-load.yml` (staging). Gap: no k6 scenario for `metrics-query`, `bi-gateway` or `status-feed`, the three heaviest read paths above (`TODO(owner)` approve adding them).

## 5. Baselines (measured values only; every cell is empty until a real staging run)
Method for each row: `k6 run ...` (commands in each script header) while capturing `psql -f load/db-baseline.sql` before / at peak / after.
**Environment:** staging ref ____ · compute ____ · pool mode/size ____ · seed data size (accounts / jobs / calls) ____ · date ____ · commit ____

| Scenario (k6 file, profile) | Run? | RPS | p50 / p95 / p99 ms | Error % | DB conns (peak / max) | Cache hit % | Top query (queryid, mean ms) | Notes |
|---|---|---|---|---|---|---|---|---|
| api-v1.load.js, load | NOT RUN | | | | | | | |
| booking-and-overview.load.js, load | NOT RUN | | | | | | | |
| webhook.soak.js | NOT RUN | | | | | | | |
| webhook.dupes.load.js | NOT RUN | | | | | | | |
| workflow-executor.load.js | NOT RUN | | | | | | | |
| metrics-query (no k6 scenario yet) | NOT RUN | | | | | | | |
| status-feed (no k6 scenario yet) | NOT RUN | | | | | | | |

**Replica lag (if a replica exists):** idle ____ · during peak ____ · after write burst ____ (from `load/db-baseline.sql` §6)
**Acceptance for any change:** p95 and error rate no worse than the "before" row, peak DB connections lower or equal, no new `wait_event` pile-ups. Thresholds come from `docs/SLO.md` (`TODO(owner)`: confirm numbers).

## 7. Checks that exist now
```
node scripts/db/check-direct-db-connections.mjs
node --test scripts/db/check-direct-db-connections.test.mjs
```
