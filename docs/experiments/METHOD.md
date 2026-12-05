# Field experiments — statistical method (v1)

Engine versions: assignment `exp-1`; estimators `est-1`. Code: `src/lib/experiments/*`, `supabase/functions/_shared/experiments/assign.ts`.
Claims below were checked with `scripts/experiments/simulate.ts`; the numbers are in `docs/_audit/experiments-report.md`.

## Estimand and sign convention
Event = a repeat visit for the *same problem* inside window W after completion (bad). Effect = rate(treatment) − rate(control); **negative = benefit**.
The sequential statistic `z` is benefit-positive (`z = −effect/se`, on the normal scale, see "Inference with few clusters").

## Outcome definition (stricter than `jobs.is_rework`)
`set_job_rework_flag()` flags any later job for the same customer + service type within 45 days (or in warranty); it cannot tell "same problem" from new work.
`classifyOutcome()` counts `repeat_visit_same_problem` only with positive evidence (dispatcher confirmation, else equal `equipment_id`, else equal `site_id`);
the trigger-only link is the secondary `repeat_visit_other`. W is capped at 45 days (the horizon the link can see) unless a warranty covers the window.
Right-censored jobs, non-completed jobs and reworks are **dropped** from the primary estimate and can never be a success (DB constraint `experiment_outcomes_shape`).
Residual limitation: misclassifying "same problem" is non-differential across arms (identical rule; assignment precedes outcome), so it biases toward zero, not toward a spurious win.

## Assignment
Seeded independent draw per randomization unit: `hashUnit(account|experiment|unit|policy)` against the **fixed** arm probabilities; the logged propensity is exactly `p_arm`.
Unit = job (default) or technician-week. No permuted blocks (true probability would depend on concurrent history; not reproducible under retries) and
**no adaptive reallocation in v1** (it breaks the fixed-probability ITT estimator and propensity replay). Balance comes from sample size and stratified analysis; the stratum is logged.
Hard safety exclusions run first and fail closed. Excluded / `gate_fallback` / `override` rows are never analysed as randomized.

## Primary analysis (ITT)
Difference in proportions by *assigned* arm, technician as cluster; optional regression adjustment on pre-treatment covariates.
Contamination caveat: with job-level randomization a technician works under both arms and may carry habits across arms (interference), biasing toward zero; technician-week clustering reduces this at a large cost in power.

### Inference with few clusters
CR1 + normal critical values was **anti-conservative** in simulation (30 technicians: 7.2% false positives, 93.3% coverage, 1000 seeds). Default is the **cluster jackknife (CR3-type)** variance with a
**t(G−1)** reference; the t statistic is mapped to the normal scale with equal tail probability (`normalEquivalent`) so the group-sequential boundaries stay valid. After the change: 5.6% / 94.5%.
Fewer than `min_clusters` technicians (owner threshold) can never yield an effect/harm/futility call.

## Compliance-aware secondary analysis
Just-identified IV, assignment as instrument (complier effect), CR1, t(G−1). Labelled **SECONDARY** everywhere. Assumes monotonicity and the exclusion restriction; weak first stage (< 0.1 or F < 10) sets `weakInstrument`.
Naive per-protocol comparisons are never shown as a result (confounded by who overrides; 2× biased in simulation).

## Sequential monitoring
Lan–DeMets alpha spending, O'Brien–Fleming-type `α*(t) = 2 − 2Φ(z_{α/2}/√t)`; boundaries solved by numerical integration of the canonical joint law and cross-checked by an independent Monte Carlo (type-I 0.0500 over 400k paths).
Looks are pre-registered fractions; information `t = n_min_arm / planned_per_arm`. Decisions come **only** from stored look snapshots, in order; the first stopping rule wins, so later data cannot overturn it.
Between looks the UI may show an estimate only as "interim, not a decision". Futility is **non-binding**: stop when conditional power under the planned alternative falls below the owner's floor.
Harm: crossing the same boundary in the adverse direction. Assumption: independent increments (checked empirically under clustering, overrides, censoring).
States: `continue`, `stop_futility`, `stop_harm`, `stop_effect`, `inconclusive_planned_end` (the expected state under no effect: 94% of null runs).

## Multiple comparisons
More than two arms: each treatment vs control, alpha split by Bonferroni *before* planning (`plan.alpha = α/m`); Holm-adjusted p-values for the final fixed analysis. Secondary outcomes (duration, rating, energy, "other repeat visit") are exploratory and never decision-bearing.

## Power / feasibility
Two-proportion sample size (unpooled), inflated for sequential looks (`(c_K/z_{α/2})²`), non-analysable share, and — **only for technician-week cluster randomization** — the design effect `1+(m−1)ρ`.
With job-level randomization inside each technician, between-technician variance cancels from the contrast; applying the design effect there was over-conservative in simulation (98% power instead of 80%).
Unit-test sanity check: 20% baseline, 3-point reduction, 80% power, 5% alpha ≈ 2,600 per arm. "Not enough volume to learn this reliably" is returned when the plan exceeds the horizon.

## Pooling across tenants
DerSimonian–Laird random effects over per-tenant ITT estimates; consenting tenants only (`xtl_contributes(…,'field_experiments_pooled')`), identical registry procedure *versions* only, suppressed below the minimum group size (placeholder, human sign-off). τ² and I² always shown. With small k the normal interval is optimistic: treat as descriptive.

## Known limits
Independent-increment assumption; normal-scale mapping of t; small-k random-effects interval; link quality of "same problem"; technician interference; the simulation is one scenario (30 technicians, ICC≈0.03, 20% baseline) — re-run with the tenant's own parameters before trusting a plan.
