# Field experiments — delivery report (2026-11-24)

Scope delivered: backend foundation (migration, assignment engine, estimators, sequential rule, power calculator, outcome classifier, simulation, docs). **NOT built: edge function I/O wrapper + matrix registration, admin UI, technician UI, i18n keys, nav/route/permission registration, auto-pause job, outcome-computation job.** The feature is therefore not production-ready and not wired to anything.

## Commands (every number below came from a command run in this environment)
| Check | Result | Evidence |
|---|---|---|
| `tsc`, `eslint`, full `vitest`, baseline before/after | **BLOCKED** | no `node_modules`, no network. Baseline of pre-existing failures NOT captured. |
| Test files executed with a minimal vitest-compatible shim under Node (`--experimental-strip-types`) | **PASSED** | stats 18, design 8, outcomes 12, analysis 20, assign 36 (94 tests, 0 failed). The shim is not vitest; re-run with real vitest. |
| Simulation, null, 1000 seeds | **PASSED** | any-look false positives 5.6% (effect 2.5%, harm 3.1%), coverage 94.5%, ITT bias +0.0011, naive per-protocol −0.0355 (spurious), 94.4% inconclusive |
| Simulation, alternative, 1000 seeds | **PASSED** | power 78.3% (plan 80%), coverage 94.9%, ITT −0.0491 vs truth −0.0500, naive −0.1007, CACE −0.0637 vs −0.0650 |
| Censoring | **PASSED** | control rate with censored dropped 0.1985 (truth 0.20); counted as success 0.1905 |
| Futility scenario (400 seeds, not 1000) | **PASSED** | futility stops runs; type-I < 8% |
| Hard-exclusion property test (4,000 random configs) | **PASSED** | no config enrolls an excluded job |
| Flag-off identity test | **PASSED** | JSON byte-identical and same references |
| `checkMigrationSql` on the migration | **PASSED** | 0 issues. `npm run lint:migrations` itself NOT RUN (only the safety function) |
| Migration SQL executed / pgTAP (24 assertions) | **NOT RUN** | no Postgres. Static review only. |
| `claims:check` | **PASSED** | 12 claims, 2228 files |
| `lint:flags` | **FAILED (pre-existing + warning)** | error: `full_navigation` unregistered (not mine); warning: `field_experiments` has no usage yet (expected until the edge/UI code exists) |
| `i18n:keys`, `security:matrix` | **NOT RUN** | nothing added yet |

## Findings (not hidden)
1. First null run with CR1 + normal: **7.2%** false positives, 93.3% coverage → fixed with jackknife + t(G−1); re-measured above.
2. The design effect `1+(m−1)ρ` is wrong for job-level randomization (98% power vs 80%): applied only to cluster randomization now.
3. `is_rework` is a heuristic link; the feature defines its own stricter outcome. Residual misclassification remains.
4. Three of my own test expectations were wrong at first (arithmetic / degenerate fixtures); fixed in the tests, code changes were only items 1–2.

## Residual risks
Unrun SQL (syntax/permission errors possible, esp. `experiments_guard` SECURITY DEFINER paths and `pg_trigger_depth()` cascade behaviour); simulation covers one scenario; hazard-text net is English only; `time_off_can_manage()` reused as the manager gate; pooled output exposes anonymous per-tenant effects (counsel); technician interference.

## Public claims you must NOT make yet
"Evidence-based procedures", "randomized field experiments show/prove…", "proven to reduce repeat visits/callbacks", "best procedure/technician". Registered as `not_held` in `claims.ts`.

## Manual verification checklist
Apply the migration on a branch DB and run `supabase test db`; run `npx vitest run src/lib/experiments supabase/functions/_shared/experiments`; run real `tsc`/eslint; mark registry rows reviewed only after your review; fill the pre-registration template; build the wrapper/UI before any shadow run.
