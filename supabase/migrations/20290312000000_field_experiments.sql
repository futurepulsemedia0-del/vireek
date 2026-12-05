/*
  # Field experiments for service procedures (v1: shadow-first, fixed allocation)

  ## Why
  Produce trustworthy causal evidence about which ALREADY-ACCEPTED field procedures reduce repeat visits. Jobs are
  randomized to an arm with the true assignment probability logged; outcomes are attached with explicit censoring;
  results are immutable snapshots. It can end "inconclusive" and never manufactures a win.

  ## Safety is outside the statistics
  The edge assignment engine (supabase/functions/_shared/experiments/assign.ts) applies the hard exclusions (gas, CO,
  electrical, fire/smoke, flooding, sewage, structural, vulnerable extreme-temperature, emergency, VIP, contracted SLA,
  failed/unavailable safety screen) BEFORE anything else and fails closed. This migration adds the data-side gates:
    * arms must come from the versioned procedure_registry; experimental arms only from safety_class 'randomizable';
      'never_randomize' and required_by_regulation procedures are refused; every registry row used must be REVIEWED by
      the owner (all seed rows are NEEDS_OWNER_REVIEW placeholders => nothing can start until a human reviews them);
    * an experiment can only leave 'draft' with the equipoise attestation made BY THE ACCOUNT OWNER (who, when, text version);
    * status moves draft -> shadow -> running (never draft -> running); running needs shadow history;
    * the plan is frozen at start and hashed (pre-registration); later amendments are recorded as post_hoc plan versions;
    * ALL decision thresholds are supplied by the owner in `thresholds` — the database has no defaults for them.

  ## Tables (all tenant-scoped by user_id = get_account_owner_id(); RLS on all)
    procedure_registry            global reference data (no tenant rows); read-only for clients
    experiment_settings           per-account switch (default OFF) + per-account kill switch
    experiment_pseudonym_keys     per-account salt for stable pseudonymous technician ids (no client access at all)
    experiments                   definition, plan, attestation, pre-registration hash, per-experiment kill switch
    experiment_plan_versions      append-only plan history (v1 = pre-registration; later = post_hoc)
    experiment_assignments        append-only; clients may only INSERT overrides (reason code required)
    experiment_outcomes           append-only (recomputations are new rows); view experiment_outcomes_latest
    experiment_results_snapshots  append-only analysis outputs
    experiment_audit_log          append-only audit trail
  No PII: no customer names/phones/emails/addresses/prices. Technicians appear only as `technician_pid` (salted hash).

  ## Append-only
  UPDATE is always refused; DELETE is refused except when it is the cascade of deleting the parent (account/profile or
  job removal, e.g. erasure requests) — detected with pg_trigger_depth() > 1.

  ## Pooled, consent-gated cross-tenant view
  experiment_pooled_effects() reads only tenants for which xtl_contributes(tenant,'field_experiments_pooled') is true. The
  flow is registered with sde_domain NULL, i.e. it contributes NOTHING until counsel maps it to an SDE domain whose consent
  wording covers it (see docs/NEEDS_HUMAN.md). Rows are anonymous; output is suppressed below v_min_tenants.
  v_min_tenants (5, copied from the existing benchmark convention) and v_min_arm_n (50) are PLACEHOLDERS FOR HUMAN SIGN-OFF.

  ## Order
  Run after 20290311000000. Needs: get_account_owner_id(), time_off_can_manage(), xtl_contributes(), cross_tenant_flows,
  profiles, jobs, team_members. Idempotent (IF NOT EXISTS / DROP POLICY IF EXISTS / CREATE OR REPLACE).

  ## Rollback (everything here is new; no existing table is altered)
  Safe only while no experiment data must be kept. Drop in this order:
    DROP VIEW IF EXISTS public.experiment_outcomes_latest;
    DROP FUNCTION IF EXISTS public.experiment_pooled_effects(text, integer, text, integer, integer);
    DROP FUNCTION IF EXISTS public.experiment_tech_pid_for(uuid, uuid);
    DROP TABLE IF EXISTS experiment_audit_log, experiment_results_snapshots, experiment_outcomes,
                         experiment_assignments, experiment_plan_versions, experiments,
                         experiment_pseudonym_keys, experiment_settings, procedure_registry;
    DROP FUNCTION IF EXISTS public.experiments_guard(), public.experiments_append_only(),
                            public.experiments_validate_arms(jsonb, boolean);
    DELETE FROM cross_tenant_flows WHERE flow_key = 'field_experiments_pooled';
*/
-- rollback: see the "Rollback" section in the header comment above (new objects only; drop in the listed order)

-- =============================================================
-- 1. Procedure registry (global reference data, versioned)
-- =============================================================
CREATE TABLE IF NOT EXISTS public.procedure_registry (
  id                     text    NOT NULL CHECK (id ~ '^[a-z0-9_]{2,64}$'),
  version                integer NOT NULL CHECK (version >= 1),
  trade                  text    NOT NULL CHECK (char_length(trade) BETWEEN 2 AND 40),
  name                   text    NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  description            text    NOT NULL CHECK (char_length(description) BETWEEN 1 AND 1000),
  safety_class           text    NOT NULL CHECK (safety_class IN ('randomizable', 'observe_only', 'never_randomize')),
  required_by_regulation boolean NOT NULL DEFAULT false,
  requires_instrument    boolean NOT NULL DEFAULT false,
  active                 boolean NOT NULL DEFAULT true,
  owner_review_status    text    NOT NULL DEFAULT 'NEEDS_OWNER_REVIEW' CHECK (owner_review_status IN ('NEEDS_OWNER_REVIEW', 'reviewed')),
  created_at             timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (id, version)
);
ALTER TABLE public.procedure_registry ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "procedure_registry_select" ON public.procedure_registry;
CREATE POLICY "procedure_registry_select" ON public.procedure_registry FOR SELECT TO authenticated USING (active);
-- No write policy: the registry changes only through reviewed migrations / service role.

-- Neutral, conservative placeholders. NO regulatory claims are made; every row needs owner review before use.
INSERT INTO public.procedure_registry (id, version, trade, name, description, safety_class, required_by_regulation, requires_instrument) VALUES
  ('placeholder_checklist_order_a', 1, 'general', 'Standard checklist order (current practice)',
   'NEEDS_OWNER_REVIEW: the checklist steps in the order the company uses today. Placeholder only.', 'randomizable', false, false),
  ('placeholder_checklist_order_b', 1, 'general', 'Alternative checklist order (same steps)',
   'NEEDS_OWNER_REVIEW: the SAME steps as the standard checklist in a different order; no step is removed or added. Placeholder only.', 'randomizable', false, false),
  ('placeholder_closeout_photo_step', 1, 'general', 'Close-out photo step',
   'NEEDS_OWNER_REVIEW: an additional documentation step at close-out. Placeholder only.', 'randomizable', false, false),
  ('placeholder_gas_or_combustion_work', 1, 'general', 'Gas / combustion appliance work (never randomized)',
   'NEEDS_OWNER_REVIEW: listed only so it can never be offered as an arm. Placeholder only.', 'never_randomize', false, false)
ON CONFLICT (id, version) DO NOTHING;

-- =============================================================
-- 2. Per-account settings (OFF by default) and pseudonym salt
-- =============================================================
CREATE TABLE IF NOT EXISTS public.experiment_settings (
  user_id     uuid PRIMARY KEY DEFAULT public.get_account_owner_id() REFERENCES public.profiles(id) ON DELETE CASCADE,
  enabled     boolean NOT NULL DEFAULT false,
  kill_switch boolean NOT NULL DEFAULT false,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  updated_by  uuid DEFAULT auth.uid()
);
ALTER TABLE public.experiment_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "experiment_settings_select" ON public.experiment_settings;
CREATE POLICY "experiment_settings_select" ON public.experiment_settings FOR SELECT TO authenticated
  USING (user_id = (SELECT public.get_account_owner_id()));
DROP POLICY IF EXISTS "experiment_settings_insert" ON public.experiment_settings;
CREATE POLICY "experiment_settings_insert" ON public.experiment_settings FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT public.get_account_owner_id()) AND (SELECT public.time_off_can_manage()));
DROP POLICY IF EXISTS "experiment_settings_update" ON public.experiment_settings;
CREATE POLICY "experiment_settings_update" ON public.experiment_settings FOR UPDATE TO authenticated
  USING (user_id = (SELECT public.get_account_owner_id()) AND (SELECT public.time_off_can_manage()))
  WITH CHECK (user_id = (SELECT public.get_account_owner_id()) AND (SELECT public.time_off_can_manage()));
-- No DELETE policy: switch it off instead.

CREATE TABLE IF NOT EXISTS public.experiment_pseudonym_keys (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  salt    text NOT NULL DEFAULT gen_random_uuid()::text
);
ALTER TABLE public.experiment_pseudonym_keys ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.experiment_pseudonym_keys FROM PUBLIC, anon, authenticated;
-- No policy: clients never read the salt; only the SECURITY DEFINER function below (service role) uses it.

CREATE OR REPLACE FUNCTION public.experiment_tech_pid_for(p_owner uuid, p_team_member uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_salt text;
BEGIN
  IF p_owner IS NULL OR p_team_member IS NULL THEN RETURN NULL; END IF;
  INSERT INTO experiment_pseudonym_keys (user_id) VALUES (p_owner) ON CONFLICT (user_id) DO NOTHING;
  SELECT salt INTO v_salt FROM experiment_pseudonym_keys WHERE user_id = p_owner;
  RETURN 't_' || left(encode(sha256(convert_to(v_salt || ':' || p_team_member::text, 'utf8')), 'hex'), 16);
END;
$$;
REVOKE ALL ON FUNCTION public.experiment_tech_pid_for(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.experiment_tech_pid_for(uuid, uuid) TO service_role;

-- =============================================================
-- 3. Arm validation (used by the guard trigger; also callable by the wizard)
-- =============================================================
CREATE OR REPLACE FUNCTION public.experiments_validate_arms(p_arms jsonb, p_require_reviewed boolean)
RETURNS text
LANGUAGE plpgsql
STABLE
SET search_path = public
AS $$
DECLARE
  a jsonb;
  reg procedure_registry%ROWTYPE;
  v_sum numeric := 0;
  v_controls integer := 0;
  v_ids text[] := ARRAY[]::text[];
BEGIN
  IF p_arms IS NULL OR jsonb_typeof(p_arms) <> 'array' THEN RETURN 'arms must be a JSON array'; END IF;
  IF jsonb_array_length(p_arms) < 2 OR jsonb_array_length(p_arms) > 4 THEN RETURN 'between 2 and 4 arms required'; END IF;
  FOR a IN SELECT * FROM jsonb_array_elements(p_arms) LOOP
    IF jsonb_typeof(a -> 'p') IS DISTINCT FROM 'number' OR (a ->> 'id') IS NULL OR (a ->> 'procedure_id') IS NULL
       OR jsonb_typeof(a -> 'procedure_version') IS DISTINCT FROM 'number' OR jsonb_typeof(a -> 'is_control') IS DISTINCT FROM 'boolean' THEN
      RETURN 'each arm needs id, is_control, p, procedure_id, procedure_version';
    END IF;
    IF (a ->> 'id') = ANY (v_ids) THEN RETURN 'duplicate arm ids'; END IF;
    v_ids := v_ids || (a ->> 'id');
    IF (a ->> 'p')::numeric < 0.05 OR (a ->> 'p')::numeric > 0.95 THEN RETURN 'arm probability must be within [0.05, 0.95]'; END IF;
    v_sum := v_sum + (a ->> 'p')::numeric;
    IF (a ->> 'is_control')::boolean THEN v_controls := v_controls + 1; END IF;
    SELECT * INTO reg FROM procedure_registry WHERE id = a ->> 'procedure_id' AND version = (a ->> 'procedure_version')::integer;
    IF NOT FOUND OR NOT reg.active THEN RETURN 'procedure not found or inactive in the registry: ' || (a ->> 'procedure_id'); END IF;
    IF reg.safety_class = 'never_randomize' THEN RETURN 'procedure class never_randomize cannot be an arm: ' || reg.id; END IF;
    IF reg.required_by_regulation THEN RETURN 'procedure required by regulation/manufacturer cannot be contrasted: ' || reg.id; END IF;
    IF NOT (a ->> 'is_control')::boolean AND reg.safety_class <> 'randomizable' THEN RETURN 'experimental arms need class randomizable: ' || reg.id; END IF;
    IF p_require_reviewed AND reg.owner_review_status <> 'reviewed' THEN RETURN 'registry procedure not yet reviewed by the owner: ' || reg.id; END IF;
  END LOOP;
  IF v_controls <> 1 THEN RETURN 'exactly one control arm required'; END IF;
  IF abs(v_sum - 1) > 0.000000001 THEN RETURN 'allocation must sum to 1'; END IF;
  RETURN NULL;
END;
$$;

-- =============================================================
-- 4. Experiments
-- =============================================================
CREATE TABLE IF NOT EXISTS public.experiments (
  id                       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                  uuid NOT NULL DEFAULT public.get_account_owner_id() REFERENCES public.profiles(id) ON DELETE CASCADE,
  name                     text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  hypothesis               text NOT NULL CHECK (char_length(hypothesis) BETWEEN 1 AND 2000),
  status                   text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'shadow', 'running', 'paused', 'stopped', 'completed')),
  -- [{id, is_control, p, procedure_id, procedure_version}] — probabilities are FIXED at start (no adaptive reallocation in v1:
  -- it would break the fixed-probability ITT estimator and the reproducibility of the logged propensities).
  arms                     jsonb NOT NULL,
  allocation               jsonb NOT NULL DEFAULT '{}'::jsonb,
  eligibility              jsonb NOT NULL DEFAULT '{"service_types": []}'::jsonb,
  cluster_by_technician_week boolean NOT NULL DEFAULT false,
  stratify_by_technician   boolean NOT NULL DEFAULT false,
  primary_outcome          text NOT NULL DEFAULT 'repeat_visit_same_problem' CHECK (primary_outcome = 'repeat_visit_same_problem'),
  -- Outcome window W: capped at 45 days because the job-link trigger set_job_rework_flag() only links repeat visits that fresh.
  window_days              integer NOT NULL DEFAULT 30 CHECK (window_days BETWEEN 1 AND 45),
  mde_abs                  numeric CHECK (mde_abs IS NULL OR (mde_abs > 0 AND mde_abs < 1)),
  baseline_rate            numeric CHECK (baseline_rate IS NULL OR (baseline_rate > 0 AND baseline_rate < 1)),
  alpha                    numeric CHECK (alpha IS NULL OR (alpha > 0 AND alpha < 0.5)),
  power                    numeric CHECK (power IS NULL OR (power > 0.5 AND power < 1)),
  look_fractions           jsonb NOT NULL DEFAULT '[0.25, 0.5, 0.75, 1]'::jsonb,
  -- Owner-supplied pre-registered thresholds. NO defaults. Required keys are listed in experiments_guard().
  thresholds               jsonb NOT NULL DEFAULT '{}'::jsonb,
  equipoise_attested_by    uuid,
  equipoise_attested_at    timestamptz,
  equipoise_text_version   text CHECK (equipoise_text_version IS NULL OR char_length(equipoise_text_version) BETWEEN 1 AND 40),
  preregistration_hash     text,
  kill_switch              boolean NOT NULL DEFAULT false,
  pause_reason             text CHECK (pause_reason IS NULL OR char_length(pause_reason) <= 500),
  started_at               timestamptz,
  stopped_at               timestamptz,
  created_by               uuid DEFAULT auth.uid(),
  created_at               timestamptz NOT NULL DEFAULT now(),
  updated_at               timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_experiments_user_status ON public.experiments (user_id, status);
ALTER TABLE public.experiments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "experiments_select" ON public.experiments;
CREATE POLICY "experiments_select" ON public.experiments FOR SELECT TO authenticated
  USING (user_id = (SELECT public.get_account_owner_id()));
DROP POLICY IF EXISTS "experiments_insert" ON public.experiments;
CREATE POLICY "experiments_insert" ON public.experiments FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT public.get_account_owner_id()) AND (SELECT public.time_off_can_manage()));
DROP POLICY IF EXISTS "experiments_update" ON public.experiments;
CREATE POLICY "experiments_update" ON public.experiments FOR UPDATE TO authenticated
  USING (user_id = (SELECT public.get_account_owner_id()) AND (SELECT public.time_off_can_manage()))
  WITH CHECK (user_id = (SELECT public.get_account_owner_id()) AND (SELECT public.time_off_can_manage()));
-- No DELETE policy: stop the experiment instead; the audit trail stays.

-- Plan history + audit log must exist before the guard trigger writes to them.
CREATE TABLE IF NOT EXISTS public.experiment_plan_versions (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL DEFAULT public.get_account_owner_id() REFERENCES public.profiles(id) ON DELETE CASCADE,
  experiment_id uuid NOT NULL REFERENCES public.experiments(id) ON DELETE CASCADE,
  version       integer NOT NULL CHECK (version >= 1),
  plan          jsonb NOT NULL,
  plan_hash     text NOT NULL,
  post_hoc      boolean NOT NULL DEFAULT false,
  reason        text CHECK (reason IS NULL OR char_length(reason) <= 1000),
  created_by    uuid DEFAULT auth.uid(),
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (experiment_id, version),
  CHECK (post_hoc OR version = 1)
);
CREATE TABLE IF NOT EXISTS public.experiment_audit_log (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  experiment_id uuid NOT NULL REFERENCES public.experiments(id) ON DELETE CASCADE,
  event         text NOT NULL CHECK (char_length(event) BETWEEN 1 AND 60),
  actor         text NOT NULL DEFAULT 'system' CHECK (actor IN ('owner', 'admin', 'technician', 'dispatcher', 'system')),
  detail        jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_experiment_audit_exp ON public.experiment_audit_log (experiment_id, created_at);

CREATE OR REPLACE FUNCTION public.experiments_plan_json(e public.experiments)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'hypothesis', e.hypothesis, 'arms', e.arms, 'allocation', e.allocation, 'eligibility', e.eligibility,
    'cluster_by_technician_week', e.cluster_by_technician_week, 'stratify_by_technician', e.stratify_by_technician,
    'primary_outcome', e.primary_outcome, 'window_days', e.window_days, 'mde_abs', e.mde_abs, 'baseline_rate', e.baseline_rate,
    'alpha', e.alpha, 'power', e.power, 'look_fractions', e.look_fractions, 'thresholds', e.thresholds,
    'equipoise_text_version', e.equipoise_text_version)
$$;

CREATE OR REPLACE FUNCTION public.experiments_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_err text;
  v_key text;
  v_ok boolean;
  v_shadow_jobs integer;
  v_min_shadow numeric;
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.status := 'draft';
    NEW.started_at := NULL; NEW.stopped_at := NULL; NEW.preregistration_hash := NULL;
    NEW.allocation := COALESCE((SELECT jsonb_object_agg(x ->> 'id', (x ->> 'p')::numeric) FROM jsonb_array_elements(NEW.arms) x), '{}'::jsonb);
    RETURN NEW;
  END IF;

  NEW.updated_at := now();
  -- Terminal states never move again.
  IF OLD.status IN ('stopped', 'completed') AND NEW.status <> OLD.status THEN
    RAISE EXCEPTION 'experiment is % and cannot change status', OLD.status USING ERRCODE = '42501';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    v_ok := (OLD.status = 'draft'   AND NEW.status = 'shadow')
         OR (OLD.status = 'shadow'  AND NEW.status IN ('running', 'paused', 'stopped'))
         OR (OLD.status = 'running' AND NEW.status IN ('paused', 'stopped', 'completed'))
         OR (OLD.status = 'paused'  AND NEW.status IN ('shadow', 'running', 'stopped'));
    IF NOT v_ok THEN RAISE EXCEPTION 'illegal status change % -> % (shadow mode always comes first)', OLD.status, NEW.status USING ERRCODE = '42501'; END IF;
    IF NEW.status IN ('stopped', 'completed') THEN NEW.stopped_at := COALESCE(NEW.stopped_at, now()); END IF;
  END IF;

  -- Plan is frozen once the experiment has left draft (pre-registration). Amend via experiment_plan_versions (post_hoc).
  IF OLD.status <> 'draft' THEN
    IF (public.experiments_plan_json(NEW) IS DISTINCT FROM public.experiments_plan_json(OLD))
       OR NEW.equipoise_attested_by IS DISTINCT FROM OLD.equipoise_attested_by
       OR NEW.equipoise_attested_at IS DISTINCT FROM OLD.equipoise_attested_at
       OR NEW.preregistration_hash IS DISTINCT FROM OLD.preregistration_hash
       OR NEW.started_at IS DISTINCT FROM OLD.started_at THEN
      RAISE EXCEPTION 'the plan of a started experiment is frozen; record an amendment as a post-hoc plan version' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF OLD.status = 'draft' THEN
    NEW.allocation := COALESCE((SELECT jsonb_object_agg(x ->> 'id', (x ->> 'p')::numeric) FROM jsonb_array_elements(NEW.arms) x), '{}'::jsonb);
  END IF;

  -- draft -> shadow : equipoise gate + registry gate + owner-supplied thresholds + pre-registration hash.
  IF OLD.status = 'draft' AND NEW.status = 'shadow' THEN
    IF NEW.equipoise_attested_by IS NULL OR NEW.equipoise_attested_at IS NULL OR NEW.equipoise_text_version IS NULL THEN
      RAISE EXCEPTION 'equipoise attestation required (who, when, text version)' USING ERRCODE = '23514';
    END IF;
    IF NEW.equipoise_attested_by <> NEW.user_id OR (auth.uid() IS NOT NULL AND auth.uid() <> NEW.user_id) THEN
      RAISE EXCEPTION 'only the account owner can attest equipoise' USING ERRCODE = '42501';
    END IF;
    v_err := public.experiments_validate_arms(NEW.arms, true);
    IF v_err IS NOT NULL THEN RAISE EXCEPTION 'invalid arms: %', v_err USING ERRCODE = '23514'; END IF;
    IF jsonb_typeof(NEW.eligibility -> 'service_types') IS DISTINCT FROM 'array' OR jsonb_array_length(NEW.eligibility -> 'service_types') = 0 THEN
      RAISE EXCEPTION 'eligibility.service_types must be a non-empty array (no catch-all experiments)' USING ERRCODE = '23514';
    END IF;
    IF NEW.mde_abs IS NULL OR NEW.baseline_rate IS NULL OR NEW.alpha IS NULL OR NEW.power IS NULL THEN
      RAISE EXCEPTION 'mde_abs, baseline_rate, alpha and power must be set before starting' USING ERRCODE = '23514';
    END IF;
    FOREACH v_key IN ARRAY ARRAY['futility_conditional_power', 'min_clusters', 'min_per_arm_at_look', 'callback_rate_ceiling', 'min_shadow_jobs_before_running'] LOOP
      IF jsonb_typeof(NEW.thresholds -> v_key) IS DISTINCT FROM 'number' THEN
        RAISE EXCEPTION 'pre-registration threshold "%" must be supplied by the owner (see docs/experiments/PREREGISTRATION_TEMPLATE.md)', v_key USING ERRCODE = '23514';
      END IF;
    END LOOP;
    NEW.started_at := now();
    NEW.preregistration_hash := encode(sha256(convert_to(public.experiments_plan_json(NEW)::text, 'utf8')), 'hex');
    INSERT INTO experiment_plan_versions (user_id, experiment_id, version, plan, plan_hash, post_hoc, created_by)
    VALUES (NEW.user_id, NEW.id, 1, public.experiments_plan_json(NEW), NEW.preregistration_hash, false, auth.uid());
  END IF;

  -- shadow -> running : needs real shadow history (threshold supplied by the owner).
  IF OLD.status = 'shadow' AND NEW.status = 'running' THEN
    v_min_shadow := (NEW.thresholds ->> 'min_shadow_jobs_before_running')::numeric;
    SELECT count(*) INTO v_shadow_jobs FROM experiment_assignments WHERE experiment_id = NEW.id AND decision_source = 'shadow';
    IF v_shadow_jobs < v_min_shadow THEN
      RAISE EXCEPTION 'only % shadow decisions logged; the pre-registered minimum is %', v_shadow_jobs, v_min_shadow USING ERRCODE = '23514';
    END IF;
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status OR NEW.kill_switch IS DISTINCT FROM OLD.kill_switch THEN
    INSERT INTO experiment_audit_log (user_id, experiment_id, event, actor, detail)
    VALUES (NEW.user_id, NEW.id, CASE WHEN NEW.kill_switch AND NOT OLD.kill_switch THEN 'kill_switch_on' ELSE 'status_' || NEW.status END,
            CASE WHEN auth.uid() IS NULL THEN 'system' ELSE 'owner' END,
            jsonb_build_object('from', OLD.status, 'to', NEW.status, 'pause_reason', NEW.pause_reason));
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_experiments_guard ON public.experiments;
CREATE TRIGGER trg_experiments_guard BEFORE INSERT OR UPDATE ON public.experiments
  FOR EACH ROW EXECUTE FUNCTION public.experiments_guard();

-- =============================================================
-- 5. Append-only guard (UPDATE always refused; DELETE refused unless it is a parent-delete cascade)
-- =============================================================
CREATE OR REPLACE FUNCTION public.experiments_append_only()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION '% is append-only', TG_TABLE_NAME USING ERRCODE = '42501';
  END IF;
  IF TG_OP = 'DELETE' AND pg_trigger_depth() <= 1 THEN
    RAISE EXCEPTION '% is append-only', TG_TABLE_NAME USING ERRCODE = '42501';
  END IF;
  RETURN OLD;
END;
$$;

-- Plan versions: clients may only add POST-HOC amendments.
ALTER TABLE public.experiment_plan_versions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "experiment_plan_versions_select" ON public.experiment_plan_versions;
CREATE POLICY "experiment_plan_versions_select" ON public.experiment_plan_versions FOR SELECT TO authenticated
  USING (user_id = (SELECT public.get_account_owner_id()));
DROP POLICY IF EXISTS "experiment_plan_versions_insert" ON public.experiment_plan_versions;
CREATE POLICY "experiment_plan_versions_insert" ON public.experiment_plan_versions FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT public.get_account_owner_id()) AND (SELECT public.time_off_can_manage()) AND post_hoc = true AND version > 1);
DROP TRIGGER IF EXISTS trg_experiment_plan_versions_append_only ON public.experiment_plan_versions;
CREATE TRIGGER trg_experiment_plan_versions_append_only BEFORE UPDATE OR DELETE ON public.experiment_plan_versions
  FOR EACH ROW EXECUTE FUNCTION public.experiments_append_only();

ALTER TABLE public.experiment_audit_log ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "experiment_audit_log_select" ON public.experiment_audit_log;
CREATE POLICY "experiment_audit_log_select" ON public.experiment_audit_log FOR SELECT TO authenticated
  USING (user_id = (SELECT public.get_account_owner_id()));
-- No client INSERT policy: rows come from triggers and the service role.
DROP TRIGGER IF EXISTS trg_experiment_audit_log_append_only ON public.experiment_audit_log;
CREATE TRIGGER trg_experiment_audit_log_append_only BEFORE UPDATE OR DELETE ON public.experiment_audit_log
  FOR EACH ROW EXECUTE FUNCTION public.experiments_append_only();

-- =============================================================
-- 6. Assignments (append-only; clients may only record OVERRIDES)
-- =============================================================
CREATE TABLE IF NOT EXISTS public.experiment_assignments (
  id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                 uuid NOT NULL DEFAULT public.get_account_owner_id() REFERENCES public.profiles(id) ON DELETE CASCADE,
  experiment_id           uuid NOT NULL REFERENCES public.experiments(id) ON DELETE CASCADE,
  job_id                  uuid NOT NULL REFERENCES public.jobs(id) ON DELETE CASCADE,
  arm_id                  text,
  propensity              numeric CHECK (propensity IS NULL OR (propensity > 0 AND propensity <= 1)),
  stratum                 text CHECK (stratum IS NULL OR char_length(stratum) <= 200),
  seed                    text CHECK (seed IS NULL OR char_length(seed) <= 400),
  decision_source         text NOT NULL CHECK (decision_source IN ('randomized', 'excluded', 'override', 'gate_fallback', 'shadow')),
  exclusion_reason        text CHECK (exclusion_reason IS NULL OR char_length(exclusion_reason) <= 60),
  override_reason         text CHECK (override_reason IS NULL OR override_reason IN
                            ('customer_request', 'equipment_condition', 'missing_parts_or_tools', 'safety_concern', 'time_constraint', 'technician_judgment', 'other')),
  overrides_assignment_id uuid REFERENCES public.experiment_assignments(id) ON DELETE CASCADE,
  actor_role              text NOT NULL DEFAULT 'system' CHECK (actor_role IN ('system', 'technician', 'dispatcher')),
  technician_pid          text CHECK (technician_pid IS NULL OR technician_pid ~ '^t_[0-9a-f]{16}$'),
  policy_version          text NOT NULL CHECK (char_length(policy_version) BETWEEN 1 AND 20),
  created_at              timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT experiment_assignments_shape CHECK (
    (decision_source IN ('randomized', 'shadow') AND arm_id IS NOT NULL AND propensity IS NOT NULL AND seed IS NOT NULL AND exclusion_reason IS NULL)
    OR (decision_source IN ('excluded', 'gate_fallback') AND arm_id IS NULL AND propensity IS NULL AND exclusion_reason IS NOT NULL)
    OR (decision_source = 'override' AND override_reason IS NOT NULL AND overrides_assignment_id IS NOT NULL AND arm_id IS NOT NULL AND actor_role <> 'system')
  )
);
-- One decision per (experiment, job): retries are idempotent via ON CONFLICT DO NOTHING. Overrides are history and may repeat.
CREATE UNIQUE INDEX IF NOT EXISTS uq_experiment_assignments_decision
  ON public.experiment_assignments (experiment_id, job_id) WHERE decision_source <> 'override';
CREATE INDEX IF NOT EXISTS idx_experiment_assignments_exp ON public.experiment_assignments (experiment_id, created_at);
CREATE INDEX IF NOT EXISTS idx_experiment_assignments_job ON public.experiment_assignments (job_id);

ALTER TABLE public.experiment_assignments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "experiment_assignments_select" ON public.experiment_assignments;
CREATE POLICY "experiment_assignments_select" ON public.experiment_assignments FOR SELECT TO authenticated
  USING (user_id = (SELECT public.get_account_owner_id()));
DROP POLICY IF EXISTS "experiment_assignments_insert_override" ON public.experiment_assignments;
CREATE POLICY "experiment_assignments_insert_override" ON public.experiment_assignments FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT public.get_account_owner_id()) AND decision_source = 'override' AND actor_role IN ('technician', 'dispatcher'));
-- Randomized / shadow / excluded / gate_fallback rows are written only by the edge function (service role).
DROP TRIGGER IF EXISTS trg_experiment_assignments_append_only ON public.experiment_assignments;
CREATE TRIGGER trg_experiment_assignments_append_only BEFORE UPDATE OR DELETE ON public.experiment_assignments
  FOR EACH ROW EXECUTE FUNCTION public.experiments_append_only();

-- =============================================================
-- 7. Outcomes (append-only; recomputation adds a row) + latest view
-- =============================================================
CREATE TABLE IF NOT EXISTS public.experiment_outcomes (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                uuid NOT NULL DEFAULT public.get_account_owner_id() REFERENCES public.profiles(id) ON DELETE CASCADE,
  assignment_id          uuid NOT NULL REFERENCES public.experiment_assignments(id) ON DELETE CASCADE,
  window_days            integer NOT NULL CHECK (window_days BETWEEN 1 AND 45),
  status                 text NOT NULL CHECK (status IN ('observed', 'censored', 'not_evaluable')),
  event                  text CHECK (event IS NULL OR event IN ('repeat_visit_same_problem', 'repeat_visit_other', 'none_observed')),
  censored               boolean NOT NULL,
  not_evaluable_reason   text CHECK (not_evaluable_reason IS NULL OR char_length(not_evaluable_reason) <= 60),
  observed_until         timestamptz,
  -- Secondary outcomes: always exploratory.
  duration_residual_min  numeric,
  customer_rating        smallint CHECK (customer_rating IS NULL OR customer_rating BETWEEN 1 AND 5),
  later_energy_delta_pct numeric,
  estimator_version      text NOT NULL CHECK (char_length(estimator_version) BETWEEN 1 AND 20),
  computed_at            timestamptz NOT NULL DEFAULT now(),
  -- A censored / not-evaluable job can NEVER carry an event (so it can never be read as a success).
  CONSTRAINT experiment_outcomes_shape CHECK (
    (status = 'observed' AND event IS NOT NULL AND censored = false)
    OR (status = 'censored' AND event IS NULL AND censored = true)
    OR (status = 'not_evaluable' AND event IS NULL AND censored = false AND not_evaluable_reason IS NOT NULL)
  )
);
CREATE INDEX IF NOT EXISTS idx_experiment_outcomes_assignment ON public.experiment_outcomes (assignment_id, window_days, computed_at DESC);
ALTER TABLE public.experiment_outcomes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "experiment_outcomes_select" ON public.experiment_outcomes;
CREATE POLICY "experiment_outcomes_select" ON public.experiment_outcomes FOR SELECT TO authenticated
  USING (user_id = (SELECT public.get_account_owner_id()));
DROP TRIGGER IF EXISTS trg_experiment_outcomes_append_only ON public.experiment_outcomes;
CREATE TRIGGER trg_experiment_outcomes_append_only BEFORE UPDATE OR DELETE ON public.experiment_outcomes
  FOR EACH ROW EXECUTE FUNCTION public.experiments_append_only();

CREATE OR REPLACE VIEW public.experiment_outcomes_latest WITH (security_invoker = true) AS
  SELECT DISTINCT ON (assignment_id, window_days) *
  FROM public.experiment_outcomes
  ORDER BY assignment_id, window_days, computed_at DESC, id DESC;

-- =============================================================
-- 8. Results snapshots (immutable, versioned)
-- =============================================================
CREATE TABLE IF NOT EXISTS public.experiment_results_snapshots (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           uuid NOT NULL DEFAULT public.get_account_owner_id() REFERENCES public.profiles(id) ON DELETE CASCADE,
  experiment_id     uuid NOT NULL REFERENCES public.experiments(id) ON DELETE CASCADE,
  version           integer NOT NULL CHECK (version >= 1),
  estimator_version text NOT NULL CHECK (char_length(estimator_version) BETWEEN 1 AND 20),
  plan_version      integer NOT NULL DEFAULT 1,
  data_cutoff       timestamptz NOT NULL,
  look_index        integer,
  info_fraction     numeric CHECK (info_fraction IS NULL OR (info_fraction >= 0 AND info_fraction <= 1)),
  n_per_arm         jsonb NOT NULL,
  estimates         jsonb NOT NULL,
  decision_state    text NOT NULL CHECK (decision_state IN ('continue', 'stop_futility', 'stop_harm', 'stop_effect', 'inconclusive_planned_end')),
  -- false => the UI must say "interim, not a decision".
  is_decision       boolean NOT NULL,
  created_at        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (experiment_id, version)
);
ALTER TABLE public.experiment_results_snapshots ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "experiment_results_snapshots_select" ON public.experiment_results_snapshots;
CREATE POLICY "experiment_results_snapshots_select" ON public.experiment_results_snapshots FOR SELECT TO authenticated
  USING (user_id = (SELECT public.get_account_owner_id()));
DROP TRIGGER IF EXISTS trg_experiment_results_snapshots_append_only ON public.experiment_results_snapshots;
CREATE TRIGGER trg_experiment_results_snapshots_append_only BEFORE UPDATE OR DELETE ON public.experiment_results_snapshots
  FOR EACH ROW EXECUTE FUNCTION public.experiments_append_only();

-- =============================================================
-- 9. Consent-gated pooled aggregate (anonymous per-tenant ITT effects, minimum-group-size suppression)
-- =============================================================
INSERT INTO public.cross_tenant_flows (flow_key, sde_domain, description, wording_fit) VALUES
  ('field_experiments_pooled', NULL, 'experiment_pooled_effects(): per-tenant ITT effects of identical procedure versions', 'none')
ON CONFLICT (flow_key) DO NOTHING;

CREATE OR REPLACE FUNCTION public.experiment_pooled_effects(
  p_control_procedure text, p_control_version integer, p_treat_procedure text, p_treat_version integer, p_window_days integer)
RETURNS TABLE (effect numeric, se numeric, n_control integer, n_treat integer)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_min_tenants CONSTANT integer := 5;   -- PLACEHOLDER FOR HUMAN SIGN-OFF (same value as the existing benchmark cohorts)
  v_min_arm_n   CONSTANT integer := 50;  -- PLACEHOLDER FOR HUMAN SIGN-OFF
  v_owner uuid := public.get_account_owner_id();
BEGIN
  -- The caller must itself contribute (give-to-get) and consent must be live for every contributor.
  IF v_owner IS NULL OR NOT public.xtl_contributes(v_owner, 'field_experiments_pooled') THEN RETURN; END IF;

  -- Anonymous rows in a stable pseudo-random order (no tenant id, no ordering by size or date); suppressed below v_min_tenants.
  RETURN QUERY
  WITH latest AS (
    SELECT DISTINCT ON (e.id) e.user_id AS tenant,
           (s.estimates -> 'itt' ->> 'effect')::numeric AS eff, (s.estimates -> 'itt' ->> 'se')::numeric AS sd,
           (s.n_per_arm ->> 'control')::integer AS nc, (s.n_per_arm ->> 'treat')::integer AS nt
    FROM experiments e
    JOIN experiment_results_snapshots s ON s.experiment_id = e.id
    WHERE e.status IN ('completed', 'stopped')
      AND e.window_days = p_window_days
      AND jsonb_array_length(e.arms) = 2
      AND EXISTS (SELECT 1 FROM jsonb_array_elements(e.arms) a WHERE (a ->> 'is_control')::boolean AND a ->> 'procedure_id' = p_control_procedure AND (a ->> 'procedure_version')::integer = p_control_version)
      AND EXISTS (SELECT 1 FROM jsonb_array_elements(e.arms) a WHERE NOT (a ->> 'is_control')::boolean AND a ->> 'procedure_id' = p_treat_procedure AND (a ->> 'procedure_version')::integer = p_treat_version)
      AND public.xtl_contributes(e.user_id, 'field_experiments_pooled')
      AND s.estimates -> 'itt' ->> 'effect' IS NOT NULL AND s.estimates -> 'itt' ->> 'se' IS NOT NULL
      AND (s.n_per_arm ->> 'control')::integer >= v_min_arm_n AND (s.n_per_arm ->> 'treat')::integer >= v_min_arm_n
    ORDER BY e.id, s.version DESC
  ), gate AS (SELECT count(DISTINCT tenant) AS tenants FROM latest)
  SELECT l.eff, l.sd, l.nc, l.nt FROM latest l, gate g
  WHERE g.tenants >= v_min_tenants
  ORDER BY md5(l.eff::text || l.sd::text);
$$;
REVOKE ALL ON FUNCTION public.experiment_pooled_effects(text, integer, text, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.experiment_pooled_effects(text, integer, text, integer, integer) TO authenticated;
