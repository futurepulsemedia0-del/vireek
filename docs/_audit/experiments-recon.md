# Field experiments — Phase 0 recon (read-only findings)

Source of truth: the unzipped `vireek-main__8_.zip` working tree (no git history available). Items marked **NOT VERIFIED** were not read.

## Reusable from the Causal Dispatch Loop
* `hashUnit(seed)` and `looksLikeEmergency()` in `supabase/functions/_shared/dispatch/exploration.ts` (imported, not copied). Seeded deterministic draw, logged propensity, append-only log, kill-switch and auto-disable pattern in `20281102000100_causal_dispatch_loop.sql` (settings table, `time_off_can_manage()` write gate, `get_account_owner_id()` RLS).
* Right-censoring in `dispatch/outcomes.ts` `callbackWithin()` (null until the window has fully elapsed; windowed). Cross-checked against the new classifier in a unit test.
* Edge modules may import `src/lib` code via relative `.ts` paths; `tsconfig` allows `.ts` extensions.
## Dispatch-specific (not reused)
Indifference-set construction, exploration budget/epsilon policy, technician-ranking logic, `CausalDispatchCard`.

## Repeat-visit link reliability (the STOP condition)
`jobs.rework_of_job_id` is set by trigger `set_job_rework_flag()` (`20260923000000_rework_intelligence.sql`): later job, same customer + `service_type`, earlier job completed ≤ 45 days ago or still in warranty.
Not "same problem": no equipment/site condition; customer matching can merge a landlord's properties; no link beyond ~45 days without warranty; no human confirmation path found. `callback_root_cause_analyses` (`20261127000000…`, unique `callback_job_id`, `original_job_id`) is a classified link but only for analysed callbacks.
**Decision taken:** do not alter the trigger; define the primary outcome inside the feature with positive evidence (confirmation > equipment_id > site_id), W ≤ 45, trigger-only links as secondary `repeat_visit_other`. See METHOD.md.
## Censoring
Correct in `callbackWithin()`; the new classifier adds `censored` / `not_evaluable` states and a DB constraint that forbids an event on them.
## Propensity under fallbacks
Verified for the paths read in `exploration.ts` (exploit rows deterministic, enrolled draw `1−q+q/k` for the top item); **NOT VERIFIED** for `rulesAssign.ts` DB-refusal fallback. The experiment engine does not depend on dispatch propensities.
## Not inspected (NOT VERIFIED)
Job form templates/dynamic checklists, technician mobile job flow and offline patterns, equipment/home passport events, warranty claims, `scripts/compliance/cross-tenant-consent*` internals beyond `xtl_contributes()` and `cross_tenant_flows`, route/nav/permission registration, i18n locale list, edge function policy/matrix (`security:matrix`).
## Tooling
No `node_modules`, no network, no git, no Postgres/Docker in the authoring environment.
