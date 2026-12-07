/**
 * Training-data pledge — register of every pipeline that learns from calls / outcomes (item 126).
 * SINGLE SOURCE for (a) the public /data-promise page text and (b) the enforcement test
 * (scripts/compliance/model-improvement-pledge.test.mjs), which fails when an entry loses its guard, when a registered SQL
 * object is redefined without the gate, or when a new cross-account consent-reading function appears that is not classified here.
 * No imports on purpose (loaded by plain Node in tests and by the Vite page alike).
 */

/** TODO(counsel): version string shown to the owner and stored with each change. Bump when the promise text changes materially. */
export const PLEDGE_VERSION = 'draft-1';
/** Stays 'draft_pending_counsel' until counsel approves the wording; the page shows a visible notice while it is. */
export const PLEDGE_STATUS: 'draft_pending_counsel' | 'approved' = 'draft_pending_counsel';

export type PipelineScope = 'cross_account_learning' | 'own_account_only' | 'separate_program';
/** What happens to data the account already contributed once the switch goes OFF. */
export type AfterTurnOff = 'excluded_immediately' | 'excluded_next_build' | 'earlier_aggregates_persist' | 'not_applicable';

export type Enforcement =
  | { kind: 'central_flow_gate'; flow: string; fn: string }
  | { kind: 'sql_function'; fn: string }
  | { kind: 'sql_view'; view: string }
  | { kind: 'sql_patch'; fn: string; migration: string }
  | { kind: 'edge_guard'; file: string }
  | { kind: 'none'; reason: string };

export interface PipelineEntry {
  key: string;
  /** Plain-language name shown to customers. */
  label: string;
  /** What the pipeline reads, in plain language. */
  reads: string;
  /** What it produces and who sees it. */
  produces: string;
  scope: PipelineScope;
  enforcement: Enforcement[];
  afterTurnOff: AfterTurnOff;
  /** 'code' = function body read in full; 'header' = only the file header was read (owner must verify, see doc). */
  verified?: 'code' | 'header';
}

export const PIPELINES: PipelineEntry[] = [
  // ---- cross-account learning: gated by the switch ------------------------------------------------------------
  { key: 'benchmark_cohorts', label: 'Peer benchmarks', reads: 'Per-account lead, quote, call and job metrics', produces: 'Industry and size-tier statistics that other accounts compare themselves against', scope: 'cross_account_learning', enforcement: [{ kind: 'central_flow_gate', flow: 'benchmark_cohorts', fn: 'refresh_benchmark_cohorts' }], afterTurnOff: 'excluded_next_build', verified: 'code' },
  { key: 'regional_demand', label: 'Regional demand trends', reads: 'Call and lead counts by service area', produces: 'Demand trends by industry and area shown to other accounts', scope: 'cross_account_learning', enforcement: [{ kind: 'central_flow_gate', flow: 'regional_demand', fn: 'compute_regional_demand' }], afterTurnOff: 'excluded_next_build', verified: 'code' },
  { key: 'platform_benchmarks', label: 'Legacy platform benchmarks', reads: 'Lead, job, call and payment-request metrics', produces: 'Median and quartile benchmark snapshots', scope: 'cross_account_learning', enforcement: [{ kind: 'central_flow_gate', flow: 'platform_benchmarks', fn: 'compute_platform_benchmarks' }], afterTurnOff: 'excluded_next_build', verified: 'code' },
  { key: 'outcome_benchmarks', label: 'Outcome benchmarks', reads: 'Job outcome metrics', produces: 'Trade and state outcome ranges shown to other accounts', scope: 'cross_account_learning', enforcement: [{ kind: 'central_flow_gate', flow: 'outcome_benchmarks', fn: 'refresh_outcome_benchmarks' }], afterTurnOff: 'excluded_next_build', verified: 'code' },
  { key: 'service_loop_priors', label: 'Diagnosis priors', reads: 'Job outcomes (cause and fix rates)', produces: 'Shared priors used by the diagnosis assistant for other accounts', scope: 'cross_account_learning', enforcement: [{ kind: 'central_flow_gate', flow: 'service_loop_priors', fn: 'refresh_service_loop_global_priors' }], afterTurnOff: 'excluded_next_build', verified: 'code' },
  { key: 'fie_patterns', label: 'Field intelligence patterns', reads: 'Field actions and observations', produces: 'Success rates by equipment and diagnosis shown to other accounts', scope: 'cross_account_learning', enforcement: [{ kind: 'central_flow_gate', flow: 'fie_patterns', fn: 'fie_refresh_global_patterns' }], afterTurnOff: 'excluded_next_build', verified: 'code' },
  { key: 'failure_genome', label: 'Failure genome', reads: 'Equipment failure events', produces: 'Failure-pattern rates by model, age and climate', scope: 'cross_account_learning', enforcement: [{ kind: 'central_flow_gate', flow: 'failure_genome', fn: 'refresh_failure_patterns' }], afterTurnOff: 'excluded_next_build', verified: 'code' },
  { key: 'vertical_intelligence', label: 'Vertical intelligence signals', reads: 'AI-extracted objections, intents and upsell moments from calls', produces: 'Counts and rates by industry and phrase', scope: 'cross_account_learning', enforcement: [{ kind: 'central_flow_gate', flow: 'vertical_intelligence', fn: 'mine_vertical_intelligence' }], afterTurnOff: 'excluded_next_build', verified: 'code' },
  { key: 'causal_cohorts', label: 'Decision-impact cohorts', reads: 'Measured revenue impact of decisions', produces: 'Impact ranges by decision category', scope: 'cross_account_learning', enforcement: [{ kind: 'central_flow_gate', flow: 'causal_cohorts', fn: 'compute_causal_cohort_insights' }], afterTurnOff: 'excluded_next_build', verified: 'code' },
  { key: 'rebate_realization', label: 'Rebate approval rates', reads: 'Rebate application decisions', produces: 'Approval rates per program', scope: 'cross_account_learning', enforcement: [{ kind: 'central_flow_gate', flow: 'rebate_realization', fn: 'rebate_network_realization' }], afterTurnOff: 'excluded_next_build', verified: 'code' },
  { key: 'service_data_exchange', label: 'Service Data Exchange', reads: 'Failure, equipment, pricing, labor, parts and outcome records for the domains the account joined', produces: 'Noised, k-anonymous cohort intelligence cells', scope: 'cross_account_learning', enforcement: [{ kind: 'sql_patch', fn: 'sde_refresh_exchange', migration: '20290312000100_model_improvement_pledge.sql' }], afterTurnOff: 'excluded_next_build', verified: 'code' },
  { key: 'outcome_aggregates', label: 'Outcome-learning aggregates', reads: 'Attributed outcomes of AI agent actions', produces: 'Success rates per action across at least five accounts', scope: 'cross_account_learning', enforcement: [{ kind: 'sql_function', fn: 'build_outcome_aggregates' }], afterTurnOff: 'earlier_aggregates_persist', verified: 'code' },
  { key: 'outcome_dataset', label: 'Outcome dataset (versioned)', reads: 'Attributed outcomes of AI agent actions', produces: 'A pseudonymised dataset readable only by Vireek services', scope: 'cross_account_learning', enforcement: [{ kind: 'sql_view', view: 'outcome_dataset_v1' }], afterTurnOff: 'excluded_immediately', verified: 'code' },
  { key: 'voice_pooled_priors', label: 'Voice experiment priors', reads: 'Control-arm counts of finished voice experiments', produces: 'Pooled priors (at least ten accounts) offered to other accounts', scope: 'cross_account_learning', enforcement: [{ kind: 'sql_function', fn: 'get_voice_pooled_prior' }, { kind: 'edge_guard', file: 'supabase/functions/voice-autopilot-run/index.ts' }], afterTurnOff: 'excluded_immediately', verified: 'code' },

  // ---- own-account only: not model improvement, not gated -------------------------------------------------------
  { key: 'own_policy_learning', label: 'Your own outcome learning', reads: 'Your account\'s outcomes', produces: 'Suggestions and settings that apply to your account only', scope: 'own_account_only', enforcement: [{ kind: 'none', reason: 'outcome-reconciler, learning-policy-monitor steps 1-4 and auto_apply_learning_suggestions act per account; own opt-ins (outcome_learning_settings) apply' }], afterTurnOff: 'not_applicable', verified: 'header' },
  { key: 'own_voice_experiments', label: 'Your own voice experiments', reads: 'Your calls', produces: 'A/B results and promotions for your own scripts', scope: 'own_account_only', enforcement: [{ kind: 'none', reason: 'voice-autopilot-run / voice-experiment evaluate per account; only the pooled-prior contribution is cross-account (gated above)' }], afterTurnOff: 'not_applicable', verified: 'code' },
  { key: 'own_knowledge_capture', label: 'Your own knowledge capture and memory', reads: 'Your calls, job notes and corrections', produces: 'Candidate rules a person reviews, and lessons for your account', scope: 'own_account_only', enforcement: [{ kind: 'none', reason: 'kce-extract, mine-organizational-memory, flywheel-engine, sarah-learn-* are per account (headers read; confirm per-account scoping in code)' }], afterTurnOff: 'not_applicable', verified: 'header' },
  { key: 'own_call_review', label: 'Your own call review and coaching', reads: 'Your call transcripts', produces: 'Scores, flags and coaching for your team', scope: 'own_account_only', enforcement: [{ kind: 'none', reason: 'call-quality-review, csr-call-qa, conversation-intel-analyze run as or for the account owner and write only that account\'s rows' }], afterTurnOff: 'not_applicable', verified: 'header' },
  { key: 'own_business_science', label: 'Your own business and field analysis', reads: 'Your decisions, leads, jobs and calls', produces: 'Hypotheses and studies for your account', scope: 'own_account_only', enforcement: [{ kind: 'none', reason: 'business-scientist-cycle and field-scientist-hypothesize run as the caller under RLS' }], afterTurnOff: 'not_applicable', verified: 'header' },

  // ---- separate, explicitly opted-in programs: own consent, not model training --------------------------------
  { key: 'failure_atlas', label: 'Failure Atlas and OEM model reliability', reads: 'Equipment failure events', produces: 'Aggregates for participating partners', scope: 'separate_program', enforcement: [{ kind: 'none', reason: 'separate opt-in (failure_atlas_consent, default off). TODO(counsel): decide whether the pledge switch must also be required' }], afterTurnOff: 'not_applicable', verified: 'code' },
  { key: 'evidence_marketplace', label: 'Evidence Marketplace', reads: 'Evidence the account chooses to share', produces: 'Content-hashed aggregate releases for external partners', scope: 'separate_program', enforcement: [{ kind: 'none', reason: 'separate opt-in (evidence_sharing_consent, default off). TODO(counsel): decide whether the pledge switch must also be required' }], afterTurnOff: 'not_applicable', verified: 'code' },
  { key: 'state_of_calls', label: 'State of Home Service Calls report', reads: 'Call statistics from contributing accounts', produces: 'A published industry report', scope: 'separate_program', enforcement: [{ kind: 'none', reason: 'separate opt-in (report_contribution_settings, default off). TODO(counsel): decide whether the pledge switch must also be required' }], afterTurnOff: 'not_applicable', verified: 'code' },
];

/** Functions that read a cross-account consent flag but are consent plumbing, read-side helpers or inherit a gate. Anything new
 *  that touches such a flag and is in neither PIPELINES nor this list fails the test, forcing a classification decision. */
export const CONSENT_PLUMBING: string[] = [
  'call_script_versions_lock_check', 'evidence_sharing_active', 'failure_atlas_participation_guard', 'fie_tag_symptoms',
  'get_evidence_contribution', 'get_failure_pattern_exposure', 'get_my_atlas_exposure', 'get_outcome_benchmark',
  'get_report_contribution', 'ixg_regional_segment_shares', 'ob_clamp', 'ob_is_participating', 'prevent_evidence_mutation',
  'refresh_evidence_release', 'refresh_failure_atlas', 'refresh_oem_model_reliability', 'report_eligible_orgs',
  'report_my_comparison', 'save_outcome_advice', 'sde_clamp', 'sde_get_intelligence', 'sde_get_overview', 'sde_set_consent',
  'set_evidence_sharing', 'set_failure_atlas_consent', 'set_outcome_benchmark_participation', 'set_outcome_learning_flags',
  'set_report_contribution', 'sil_get_priors', 'sil_job_outcomes_guard_verification', 'sil_loop_metrics', 'xtl_contributes', 'xtl_contributors',
];

export const SCOPE_TITLES: Record<PipelineScope, string> = {
  cross_account_learning: 'Blocked unless you switch it on',
  own_account_only: 'Not affected: uses your data only for your own account',
  separate_program: 'Separate programs with their own opt-in',
};

export const AFTER_TURN_OFF_TEXT: Record<AfterTurnOff, string> = {
  excluded_immediately: 'Your data stops counting immediately.',
  excluded_next_build: 'Your data is left out of the next scheduled rebuild.',
  earlier_aggregates_persist: 'Left out of the next build. Aggregates already built cannot be taken apart.',
  not_applicable: '',
};
