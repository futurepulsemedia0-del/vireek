/*
  # DLP: per-tenant outbound-content policy

  ## Why
  The outbound-content scanner (supabase/functions/_shared/dlp/scanner.ts) checks exports, reports and AI replies for
  card numbers, SSN/ID numbers and secrets, and masks, blocks or just audits them. What happens is a per-tenant choice,
  stored here. A tenant with no row gets the code defaults (protective: cards/secrets blocked in exports, everything
  masked in reports and AI), so "no row" never means "no protection".

  ## Security model
  - One row per ACCOUNT OWNER (user_id = owner). Only the owner can read or change it; team members cannot weaken it.
  - Clients have NO direct write access. set_dlp_policy() validates the shape strictly (known keys, known values,
    size limits), stores the normalised document, and writes an audit_log event with the previous and new actions,
    so a weakened policy is always traceable.
  - Edge functions read it with the service role; a failed read falls back to the defaults, never to "off".
  - Detections themselves are audited by the edge functions as dlp_blocked / dlp_masked / dlp_detected (counts by
    type only, never the matched value).

  ## Rollback
  DROP FUNCTION public.set_dlp_policy(jsonb), public.get_dlp_policy(); DROP TABLE public.dlp_policies;

  Idempotent. Requires audit_log (with metadata) and get_account_owner_id().
*/

-- rollback: DROP FUNCTION public.set_dlp_policy(jsonb), public.get_dlp_policy(), public._dlp_normalize_policy(jsonb); DROP TABLE public.dlp_policies;
CREATE TABLE IF NOT EXISTS public.dlp_policies (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,   -- ACCOUNT OWNER id
  policy jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT dlp_policies_policy_is_object CHECK (jsonb_typeof(policy) = 'object'),
  CONSTRAINT dlp_policies_policy_size CHECK (pg_column_size(policy) <= 8192)
);

ALTER TABLE public.dlp_policies ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.dlp_policies FROM anon, authenticated;
GRANT SELECT ON public.dlp_policies TO authenticated;

DROP POLICY IF EXISTS "dlp_policies_select_owner" ON public.dlp_policies;
CREATE POLICY "dlp_policies_select_owner" ON public.dlp_policies
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) AND user_id = (SELECT public.get_account_owner_id()));
-- No INSERT / UPDATE / DELETE policies and no grants: writes go through set_dlp_policy().

-- ---------------------------------------------------------------------------------------------
-- Validation + normalisation. Raises 22023 (invalid_parameter_value) with a plain message.
-- ---------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._dlp_normalize_policy(p jsonb)
RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
  surfaces constant text[] := ARRAY['export', 'report', 'ai'];
  categories constant text[] := ARRAY['card', 'ssn', 'id', 'secret'];
  actions constant text[] := ARRAY['off', 'audit', 'mask', 'block'];
  top_keys constant text[] := ARRAY['enabled', 'actions', 'exemptColumns', 'maskStyle'];
  k text; s text; c text; v jsonb;
  out_actions jsonb := '{}'::jsonb;
  out_styles jsonb := '{}'::jsonb;
  out_cols jsonb := '[]'::jsonb;
  col text;
  enabled boolean := true;
BEGIN
  IF p IS NULL OR jsonb_typeof(p) <> 'object' THEN
    RAISE EXCEPTION 'Policy must be a JSON object' USING ERRCODE = '22023';
  END IF;
  FOR k IN SELECT jsonb_object_keys(p) LOOP
    IF NOT (k = ANY (top_keys)) THEN RAISE EXCEPTION 'Unknown policy field: %', left(k, 40) USING ERRCODE = '22023'; END IF;
  END LOOP;

  IF p ? 'enabled' THEN
    IF jsonb_typeof(p->'enabled') <> 'boolean' THEN RAISE EXCEPTION 'enabled must be true or false' USING ERRCODE = '22023'; END IF;
    enabled := (p->>'enabled')::boolean;
  END IF;

  IF p ? 'actions' THEN
    IF jsonb_typeof(p->'actions') <> 'object' THEN RAISE EXCEPTION 'actions must be an object' USING ERRCODE = '22023'; END IF;
    FOR s IN SELECT jsonb_object_keys(p->'actions') LOOP
      IF NOT (s = ANY (surfaces)) THEN RAISE EXCEPTION 'Unknown surface: %', left(s, 40) USING ERRCODE = '22023'; END IF;
      IF jsonb_typeof(p->'actions'->s) <> 'object' THEN RAISE EXCEPTION 'actions.% must be an object', s USING ERRCODE = '22023'; END IF;
      FOR c IN SELECT jsonb_object_keys(p->'actions'->s) LOOP
        IF NOT (c = ANY (categories)) THEN RAISE EXCEPTION 'Unknown category: %', left(c, 40) USING ERRCODE = '22023'; END IF;
        v := p->'actions'->s->c;
        IF jsonb_typeof(v) <> 'string' OR NOT ((v #>> '{}') = ANY (actions)) THEN
          RAISE EXCEPTION 'Action for %.% must be one of off, audit, mask, block', s, c USING ERRCODE = '22023';
        END IF;
        out_actions := jsonb_set(out_actions, ARRAY[s], COALESCE(out_actions->s, '{}'::jsonb) || jsonb_build_object(c, v), true);
      END LOOP;
    END LOOP;
  END IF;

  IF p ? 'maskStyle' THEN
    IF jsonb_typeof(p->'maskStyle') <> 'object' THEN RAISE EXCEPTION 'maskStyle must be an object' USING ERRCODE = '22023'; END IF;
    FOR s IN SELECT jsonb_object_keys(p->'maskStyle') LOOP
      IF NOT (s = ANY (surfaces)) THEN RAISE EXCEPTION 'Unknown surface: %', left(s, 40) USING ERRCODE = '22023'; END IF;
      v := p->'maskStyle'->s;
      IF jsonb_typeof(v) <> 'string' OR (v #>> '{}') NOT IN ('last4', 'full') THEN
        RAISE EXCEPTION 'maskStyle.% must be last4 or full', s USING ERRCODE = '22023';
      END IF;
      out_styles := out_styles || jsonb_build_object(s, v);
    END LOOP;
  END IF;

  IF p ? 'exemptColumns' THEN
    IF jsonb_typeof(p->'exemptColumns') <> 'array' OR jsonb_array_length(p->'exemptColumns') > 50 THEN
      RAISE EXCEPTION 'exemptColumns must be a list of at most 50 column names' USING ERRCODE = '22023';
    END IF;
    FOR v IN SELECT * FROM jsonb_array_elements(p->'exemptColumns') LOOP
      IF jsonb_typeof(v) <> 'string' THEN RAISE EXCEPTION 'Column names must be text' USING ERRCODE = '22023'; END IF;
      col := lower(btrim(v #>> '{}'));
      IF col !~ '^[a-z0-9_ .-]{1,64}$' THEN RAISE EXCEPTION 'Invalid column name: %', left(col, 40) USING ERRCODE = '22023'; END IF;
      IF NOT (out_cols @> to_jsonb(col)) THEN out_cols := out_cols || to_jsonb(col); END IF;
    END LOOP;
  END IF;

  RETURN jsonb_build_object('enabled', enabled, 'actions', out_actions, 'maskStyle', out_styles, 'exemptColumns', out_cols);
END $$;
REVOKE ALL ON FUNCTION public._dlp_normalize_policy(jsonb) FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- Owner-only API
-- ---------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_dlp_policy()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_owner uuid := public.get_account_owner_id();
BEGIN
  IF auth.uid() IS NULL OR v_owner IS NULL OR auth.uid() <> v_owner THEN
    RAISE EXCEPTION 'Only the account owner can view the data-protection policy' USING ERRCODE = '42501';
  END IF;
  RETURN COALESCE((SELECT policy FROM public.dlp_policies WHERE user_id = v_owner), '{}'::jsonb);
END $$;

CREATE OR REPLACE FUNCTION public.set_dlp_policy(p_policy jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner uuid := public.get_account_owner_id();
  v_new jsonb;
  v_old jsonb;
BEGIN
  IF auth.uid() IS NULL OR v_owner IS NULL OR auth.uid() <> v_owner THEN
    RAISE EXCEPTION 'Only the account owner can change the data-protection policy' USING ERRCODE = '42501';
  END IF;
  v_new := public._dlp_normalize_policy(p_policy);

  SELECT policy INTO v_old FROM public.dlp_policies WHERE user_id = v_owner FOR UPDATE;

  INSERT INTO public.dlp_policies (user_id, policy, updated_by, updated_at)
  VALUES (v_owner, v_new, auth.uid(), now())
  ON CONFLICT (user_id) DO UPDATE SET policy = EXCLUDED.policy, updated_by = EXCLUDED.updated_by, updated_at = now();

  INSERT INTO public.audit_log (user_id, actor_id, actor_email, action, target_table, target_id, metadata)
  SELECT v_owner, auth.uid(), u.email, 'dlp_policy_updated', 'dlp_policies', v_owner::text,
         jsonb_build_object('previous', COALESCE(v_old, '{}'::jsonb), 'current', v_new)
    FROM auth.users u WHERE u.id = auth.uid();

  RETURN v_new;
END $$;

REVOKE ALL ON FUNCTION public.get_dlp_policy(), public.set_dlp_policy(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_dlp_policy(), public.set_dlp_policy(jsonb) TO authenticated;
