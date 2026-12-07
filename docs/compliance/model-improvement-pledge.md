# Training-data pledge — register, enforcement and open decisions (item 126)

> **Status: DRAFT for counsel and product review. Not legal advice.** Built from a static read of this snapshot. No SQL was executed
> against a database; DB behaviour is covered by `supabase/tests/database/model_improvement_pledge.test.sql` which still has to be run.
> Companion files: `supabase/migrations/20290312000100_model_improvement_pledge.sql`, `src/lib/dataPromise/registry.ts` (single source),
> `supabase/functions/_shared/model-improvement/guard.ts`, `scripts/compliance/model-improvement-pledge.test.mjs`, page `/data-promise`
> (draft, not in sitemap or footer), owner switch in Data governance.

## Setting
`model_improvement_settings.allow_model_improvement` per **account owner**, default **OFF**, no row = OFF, any error = OFF (fail closed).
Owner-only RPC `set_allow_model_improvement`; every real change is appended to `model_improvement_events` (append-only).
SQL predicate `model_improvement_allowed(uuid)` (service role only); edge helper `isModelImprovementAllowed()`.

## Definition used (TODO(counsel): approve or change)
"Model improvement" = using an account's calls, transcripts, recordings or outcomes so that they influence something that serves **other
accounts** or Vireek's **own** models, priors, prompts, benchmarks or datasets. Using an account's own data to serve **that same account**
is not model improvement and is not gated. The switch is a **necessary** condition on top of each pipeline's existing consent.

## Register (every pipeline found that learns from calls/outcomes)
| Key | Scope | Enforcement | After turn-off | Verified |
|---|---|---|---|---|
| benchmark_cohorts | cross_account_learning | SQL: `xtl_contributors('benchmark_cohorts')` in `refresh_benchmark_cohorts` (gate in the central function) | excluded_next_build | code |
| regional_demand | cross_account_learning | SQL: `xtl_contributors('regional_demand')` in `compute_regional_demand` (gate in the central function) | excluded_next_build | code |
| platform_benchmarks | cross_account_learning | SQL: `xtl_contributors('platform_benchmarks')` in `compute_platform_benchmarks` (gate in the central function) | excluded_next_build | code |
| outcome_benchmarks | cross_account_learning | SQL: `xtl_contributors('outcome_benchmarks')` in `refresh_outcome_benchmarks` (gate in the central function) | excluded_next_build | code |
| service_loop_priors | cross_account_learning | SQL: `xtl_contributors('service_loop_priors')` in `refresh_service_loop_global_priors` (gate in the central function) | excluded_next_build | code |
| fie_patterns | cross_account_learning | SQL: `xtl_contributors('fie_patterns')` in `fie_refresh_global_patterns` (gate in the central function) | excluded_next_build | code |
| failure_genome | cross_account_learning | SQL: `xtl_contributors('failure_genome')` in `refresh_failure_patterns` (gate in the central function) | excluded_next_build | code |
| vertical_intelligence | cross_account_learning | SQL: `xtl_contributors('vertical_intelligence')` in `mine_vertical_intelligence` (gate in the central function) | excluded_next_build | code |
| causal_cohorts | cross_account_learning | SQL: `xtl_contributors('causal_cohorts')` in `compute_causal_cohort_insights` (gate in the central function) | excluded_next_build | code |
| rebate_realization | cross_account_learning | SQL: `xtl_contributors('rebate_realization')` in `rebate_network_realization` (gate in the central function) | excluded_next_build | code |
| service_data_exchange | cross_account_learning | SQL: `sde_refresh_exchange` patched by `20290312000100_model_improvement_pledge.sql` | excluded_next_build | code |
| outcome_aggregates | cross_account_learning | SQL: `build_outcome_aggregates` | earlier_aggregates_persist | code |
| outcome_dataset | cross_account_learning | SQL view `outcome_dataset_v1` | excluded_immediately | code |
| voice_pooled_priors | cross_account_learning | SQL: `get_voice_pooled_prior`<br>Edge: `supabase/functions/voice-autopilot-run/index.ts` (`isModelImprovementAllowed`) | excluded_immediately | code |
| own_policy_learning | own_account_only | none: outcome-reconciler, learning-policy-monitor steps 1-4 and auto_apply_learning_suggestions act per account; own opt-ins (outcome_learning_settings) apply | not_applicable | header |
| own_voice_experiments | own_account_only | none: voice-autopilot-run / voice-experiment evaluate per account; only the pooled-prior contribution is cross-account (gated above) | not_applicable | code |
| own_knowledge_capture | own_account_only | none: kce-extract, mine-organizational-memory, flywheel-engine, sarah-learn-* are per account (headers read; confirm per-account scoping in code) | not_applicable | header |
| own_call_review | own_account_only | none: call-quality-review, csr-call-qa, conversation-intel-analyze run as or for the account owner and write only that account's rows | not_applicable | header |
| own_business_science | own_account_only | none: business-scientist-cycle and field-scientist-hypothesize run as the caller under RLS | not_applicable | header |
| failure_atlas | separate_program | none: separate opt-in (failure_atlas_consent, default off). TODO(counsel): decide whether the pledge switch must also be required | not_applicable | code |
| evidence_marketplace | separate_program | none: separate opt-in (evidence_sharing_consent, default off). TODO(counsel): decide whether the pledge switch must also be required | not_applicable | code |
| state_of_calls | separate_program | none: separate opt-in (report_contribution_settings, default off). TODO(counsel): decide whether the pledge switch must also be required | not_applicable | code |

`verified = header` means only the file header was read: TODO(owner) confirm per-account scoping in the code before relying on "not gated".
The test fails if a function that reads a cross-account consent flag is neither registered here nor listed in `CONSENT_PLUMBING`, if a guarded
object is redefined without its predicate, or if an edge function writes a cross-account table without the guard.

## Behaviour change to expect on deploy
With the default OFF every account leaves all cross-account cohorts, priors and datasets: at the next build for benchmarks/patterns/SDE/aggregates,
immediately for voice priors and the outcome dataset. k-anonymity then suppresses output until enough accounts opt in (5; voice 10).
Previously published outcome aggregates are not recalculated (they persist). Existing pgTAP fixtures were updated to opt in
(`cross_tenant_consent.test.sql`, `outcome_learning_chain.sql`).

## What I cannot verify or enforce
- **Third-party AI / telephony providers.** Several functions send call content to model providers (e.g. Gemini in `conversation-intel-analyze`, the shared AI router).
  Whether a provider may train on that content is a contract and settings question. TODO(counsel)/TODO(owner): record the zero-retention / no-training terms per provider; the public page makes no claim about it.
- **Staff access** to tenant data and **human review** are out of scope (see `docs/security/`).
- Any pipeline added after this snapshot. Also searched for training/pooling/consent markers: `worker/`, `services/`, `api/`, `packages/`, `functions/`, `upabase/`, `ocs/` (only SDK type definitions matched; no pipeline found). Not searched: anything outside this ZIP (external schedulers, dashboards, notebooks, vendor consoles). TODO(owner): confirm none learns from calls.

## What I need from you
- [ ] TODO(counsel): approve the definition above, the pledge wording on `/data-promise`, the `PLEDGE_VERSION` value, and the sentence about providers/subprocessors.
- [ ] TODO(counsel): the three separate programs (Failure Atlas, Evidence Marketplace, State of Calls). Require the switch too, or leave them on their own opt-in?
- [ ] TODO(counsel): are plain k-anonymous statistics (peer benchmarks, regional demand) "model improvement"? If not, exempt per flow without a deploy:
      `UPDATE public.cross_tenant_flows SET requires_model_improvement = false WHERE flow_key = '...';`
- [ ] TODO(owner): customer communication about the default-OFF change; decide whether existing contributors get a one-time prompt.
- [ ] TODO(owner): to publish `/data-promise`: set `PLEDGE_STATUS = 'approved'`, move `/data-promise` from `PRIVATE_EXACT` to `STATIC_PUBLIC_PATHS` (+ `ENDORSEMENT_EXACT_PATHS`), add a footer link, regenerate knowledge (`npm run knowledge:build`).

## Verify
`npm run test:scripts:model-improvement` · `supabase test db` (runs the three DB files named above) · manual: turn the switch on and off in Settings > Data governance and confirm the event rows.
