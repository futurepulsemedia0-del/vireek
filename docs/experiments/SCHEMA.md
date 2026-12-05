# Field experiments — schema (migration `20290312000000_field_experiments.sql`)

Tenant tables carry `user_id = get_account_owner_id()` with RLS. No customer name/phone/email/address/price anywhere. Technicians appear only as `technician_pid` (`t_` + 16 hex of sha-256(per-account salt : team_member_id)); the salt table has no client access.

| Table | Purpose | Client writes |
|---|---|---|
| `procedure_registry` | Global versioned procedures (safety_class, required_by_regulation, requires_instrument, owner_review_status). Seed rows are NEEDS_OWNER_REVIEW placeholders. | none |
| `experiment_settings` | Per-account `enabled` (default false) and `kill_switch`. | owner/manager (`time_off_can_manage()`) |
| `experiment_pseudonym_keys` | Per-account salt. | none (not even read) |
| `experiments` | Definition, plan, equipoise attestation, owner-supplied thresholds, pre-registration hash, kill switch. Guard trigger enforces gates + freeze. | owner/manager |
| `experiment_plan_versions` | v1 = pre-registration; later rows `post_hoc = true`. | post-hoc amendments only |
| `experiment_assignments` | Append-only: `randomized`, `shadow`, `excluded`, `gate_fallback`, `override`. | **overrides only** (reason code required) |
| `experiment_outcomes` | Append-only; view `experiment_outcomes_latest`. Censored rows cannot carry an event. | none |
| `experiment_results_snapshots` | Immutable versioned analysis (estimator version, cutoff, n per arm, estimates, decision state, `is_decision`). | none |
| `experiment_audit_log` | Status changes and kill switches (trigger/service role). | none |

Functions: `experiments_validate_arms`, `experiments_guard()` (SECURITY DEFINER), `experiments_append_only()`, `experiment_tech_pid_for` (service role only), `experiment_pooled_effects` (consent-gated, suppressed below `v_min_tenants`).
Append-only: UPDATE always refused; DELETE refused unless it is a parent-delete cascade (`pg_trigger_depth() > 1`), so account/job erasure still works.
Idempotency: unique `(experiment_id, job_id) WHERE decision_source <> 'override'`; retries use `ON CONFLICT DO NOTHING`.
State machine: draft → shadow → running ⇄ paused → stopped/completed; never draft → running; shadow → running needs `min_shadow_jobs_before_running` shadow decisions.
Rollback: see the migration header (new objects only).
