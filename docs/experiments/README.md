# Field experiments (shadow-first)

Randomized, safety-gated comparison of already-accepted service procedures with honest uncertainty. Default OFF: flag `field_experiments`, per-account `experiment_settings.enabled`, global and per-experiment kill switches.

* Method: METHOD.md · Schema: SCHEMA.md · Ethics: ETHICS_AND_LIABILITY.md · Pre-registration: PREREGISTRATION_TEMPLATE.md
* Code: `src/lib/experiments/{stats,design,outcomes,analysis}.ts`, `supabase/functions/_shared/experiments/assign.ts`, `scripts/experiments/simulate.ts`, migration `20290312000000_field_experiments.sql`.
* Tests: `src/lib/experiments/*.test.ts`, `supabase/functions/_shared/experiments/assign.test.ts`, `supabase/tests/database/field_experiments.test.sql`.
* Simulation: `node --experimental-strip-types scripts/experiments/simulate.ts 1000 [null|alt|both]` (about 3.5 min null, 2 min alt).
  Vitest: `EXPERIMENT_SIM_PART=null|alt|futility npx vitest run src/lib/experiments/simulation.test.ts`.
* Status: backend foundation only; see `docs/_audit/experiments-report.md` for what is and is not built and verified.
