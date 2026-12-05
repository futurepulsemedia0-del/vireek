# Pre-registration template (fill BEFORE any real data is touched)

The database refuses to start an experiment without these values and supplies no defaults. Every `<<FILL>>` is yours to decide; this template deliberately chooses none.

| Item | Value |
|---|---|
| Hypothesis (one directional sentence) | <<FILL>> |
| Arms (registry id + version, control first) and probabilities (each in [0.05, 0.95], sum 1) | <<FILL>> |
| Eligible service types (non-empty) | <<FILL>> |
| Randomization unit (job / technician-week) and stratification | <<FILL>> |
| Primary outcome | `repeat_visit_same_problem` (fixed in v1) |
| Outcome window W days (1–45) | <<FILL>> |
| Baseline event rate (from the tenant's own history) | <<FILL>> |
| Minimum detectable absolute effect | <<FILL>> |
| Alpha (two-sided) / power | <<FILL>> / <<FILL>> |
| Look fractions (increasing, last = 1) | <<FILL>> |
| `thresholds.futility_conditional_power` | <<FILL>> |
| `thresholds.min_clusters` (technicians) | <<FILL>> |
| `thresholds.min_per_arm_at_look` | <<FILL>> |
| `thresholds.callback_rate_ceiling` (auto-pause) | <<FILL>> |
| `thresholds.min_shadow_jobs_before_running` | <<FILL>> |
| Share of jobs assumed non-analysable (censoring/dropout) | <<FILL>> |
| Planned total jobs and weeks (power panel) | <<FILL>> |
| Stop rules in words | as METHOD.md; any deviation <<FILL>> |
| Secondary outcomes (exploratory only) | <<FILL>> |
| Equipoise attestation text version | <<FILL>> |
| Who reviewed each registry procedure, and when | <<FILL>> |

Amendments after start are post-hoc plan versions, shown as such; they never change the running configuration.
