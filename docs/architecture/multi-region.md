# Multi-region: where Vireek is today, and the routing config

Status: **DRAFT** · Owner: TODO(owner) · Last reviewed: TODO(owner)
Evidence: static read of the uploaded snapshot only. Nothing was executed against live infrastructure, DNS, dashboards or databases. Items marked **[VERIFY]** need a human check.

## 1. What is single-region today

| Layer | Today | Evidence |
|---|---|---|
| Control plane (accounts, jobs, customers, billing, auth) | One Supabase project. Its cloud region: TODO(owner) | `PRIMARY_REGION` defaults to `us` (`src/lib/trustPack/regions.ts`); ADR-0001 (data residency) calls the control plane US |
| Regional data plane | Code exists for `us/eu/ca`, but only for recordings and sealed fields. `eu`/`ca` are described as not available and not enforced **[VERIFY in `data_regions`]** | `regions.ts`, `docs/compliance/adr-0001-data-residency.md`, migration `20271201000000_data_residency_enforcement_gate.sql` |
| App edge | Cloudflare Worker (`wrangler.jsonc`) and/or Vercel: **undetermined**. No placement or region setting in `wrangler.jsonc` | `docs/adr/production-hosting.md` |
| Live voice, STT/TTS, LLM | US providers | ADR-0001 (data residency) |
| Backups | `dr-backup-run` covers about 17 tables. No measured RTO/RPO | `docs/DB_BACKUP_RESTORE.md` |
| Failover | **None between regions.** The only "failover" in the repo is provider-level (voice providers, AI key pool) | repo-wide search: `voice-resilience/*`, `ai-core/*`, `docs/voice/PROVIDER_COUPLING.md` |

Availability and residency are different goals. A second region for uptime must never receive data from a tenant pinned elsewhere.

## 2. What this change adds

`src/lib/trustPack/regionRouting.ts`: a read-only **routing configuration report** and safety checks. It is not wired into any request path and routes nothing.

- `buildRoutingReport(env)` returns, per region, the env var names the resolver reads, whether the plane is `ready | not_configured | malformed | duplicate_endpoint`, and `failover: 'none'` (a literal type; there is no failover and none is claimed).
- `assertRoutingSafe(report)` throws on: missing primary, malformed/unsafe endpoint, two regions on the same endpoint, invalid `PRIMARY_REGION` (the resolver silently falls back to `us`; the report surfaces it). An unprovisioned regional plane is not an error: it is the expected state today.
- Never returns URLs or keys. A contract test pins the env names to `resolveDataPlane`, so the two cannot drift.

| Region | Env vars (when not primary) | Env vars (when primary) |
|---|---|---|
| `eu` / `ca` / `us` | `REGION_<CODE>_SUPABASE_URL`, `REGION_<CODE>_SERVICE_ROLE_KEY` | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` |

Suggested next step (not done): call `assertRoutingSafe(buildRoutingReport(Deno.env.get))` from an ops health check or a deploy-time gate.

## 3. Targets (to be set by the owner, then measured)

| Tier | RTO target | RPO target | Measured | Method |
|---|---|---|---|---|
| Control-plane database | TODO(owner) | TODO(owner) | none | PITR drill in `docs/DB_BACKUP_RESTORE.md` |
| Regional data plane (recordings, sealed fields) | TODO(owner) | TODO(owner) | none | TODO(owner) |
| App edge | TODO(owner) | n/a | none | depends on hosting decision |
| Voice | TODO(owner) | n/a | none | `scripts/chaos/voice-twilio-failure.ts` covers provider failure only |

## 4. Interplay with the data-residency ADR

Naming: there are two documents called ADR-0001: `docs/compliance/adr-0001-data-residency.md` and `docs/platform/adr-0001-infrastructure-as-code.md`. Renumber one. TODO(owner).

- Residency stays staged as in ADR-0001 (Phase 0 US, Phase 1 EU data plane). Multi-region availability must not change a residency claim; `RESIDENCY_SCOPE.ai_processing` stays `third_party`.
- Rule to carry into any failover design: a tenant pinned to region X may fail over only to another plane that is enforced for X, otherwise it fails closed (the existing `resolveDataPlane` behaviour). Cross-region support access counts as a transfer: TODO(counsel).
- Dedicated tenants (`dedicated_tenants`) are the only per-tenant isolation path today.

## 5. Not claimed

No failover, no RTO/RPO, no active-active, no residency beyond what ADR-0001's release gate allows. Do not use this document in sales or security questionnaires until section 3 is filled with measured numbers.

## 6. Open decisions

1. Cloud region of the control-plane Supabase project: TODO(owner)
2. Which host serves production (blocks any edge routing): `docs/adr/production-hosting.md` §5
3. RTO/RPO targets per tier: TODO(owner)
4. Is a second region for availability wanted before the EU data plane? TODO(owner)
5. Cross-region backup copies and sub-processor listing: TODO(counsel)

## 7. Verify

`npx vitest run src/lib/trustPack/regionRouting.test.ts` and `src/lib/trustPack/regions.test.ts`.
