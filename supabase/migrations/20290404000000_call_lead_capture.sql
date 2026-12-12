-- Call lead capture: one idempotent, tenant-scoped path from a phone call to a lead.
-- Additive only. Rollback:
--   DROP FUNCTION IF EXISTS public.capture_call_lead(uuid,text,text,text,text,text,text);
--   DROP INDEX IF EXISTS public.uq_leads_ai_call, public.idx_calls_lead_id;
--   (the new columns can stay; nothing else depends on them)

ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS address text;
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS ai_captured boolean NOT NULL DEFAULT false;
-- md5 of each value the AI wrote (never the value itself). A field a person edited no longer matches and is left alone.
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS ai_field_hashes jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.calls ADD COLUMN IF NOT EXISTS lead_id uuid REFERENCES public.leads(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_calls_lead_id ON public.calls (lead_id) WHERE lead_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_leads_ai_call ON public.leads (user_id, call_id) WHERE ai_captured AND call_id IS NOT NULL;

-- SECURITY INVOKER on purpose: only service_role may execute it, so no privilege is borrowed.
CREATE OR REPLACE FUNCTION public.capture_call_lead(
  p_user_id uuid,
  p_vapi_call_id text,
  p_source text,
  p_name text DEFAULT NULL,
  p_phone text DEFAULT NULL,
  p_address text DEFAULT NULL,
  p_problem text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_call record;
  v_lead public.leads%ROWTYPE;
  v_job record;
  v_name text := left(nullif(btrim(p_name), ''), 120);
  v_spoken text := left(nullif(btrim(p_phone), ''), 32);
  v_address text := left(nullif(btrim(p_address), ''), 300);
  v_problem text := left(nullif(btrim(p_problem), ''), 500);
  v_caller text;
  v_phone text;
  v_own boolean;
  v_live boolean;
  v_hashes jsonb;
  v_tag text;
  v_status text;
BEGIN
  IF p_source IS NULL OR p_source NOT IN ('live', 'post_call') THEN
    RAISE EXCEPTION 'capture_call_lead: invalid source';
  END IF;
  v_live := p_source = 'live';

  SELECT id, status, caller_phone, caller_name, lead_id INTO v_call
    FROM calls WHERE user_id = p_user_id AND vapi_call_id = p_vapi_call_id
    FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('status', 'skipped', 'reason', 'call_not_found'); END IF;
  IF v_call.status = 'spam' THEN RETURN jsonb_build_object('status', 'skipped', 'reason', 'spam'); END IF;

  v_caller := normalize_phone_e164(v_call.caller_phone);
  IF v_spoken IS NOT NULL AND length(regexp_replace(v_spoken, '\D', '', 'g')) NOT BETWEEN 7 AND 15 THEN
    v_spoken := NULL;
  END IF;
  v_phone := coalesce(normalize_phone_e164(v_spoken), v_spoken, v_caller, nullif(btrim(v_call.caller_phone), ''));
  v_tag := '[call ' || left(v_call.id::text, 8) || ']';

  -- What was actually booked on this call is better evidence than anything extracted from speech.
  SELECT address, service_type, customer_name INTO v_job
    FROM jobs WHERE user_id = p_user_id AND call_id = v_call.id ORDER BY created_at DESC LIMIT 1;
  IF FOUND THEN
    v_name := coalesce(v_name, left(nullif(btrim(v_job.customer_name), ''), 120));
    v_address := coalesce(v_address, left(nullif(btrim(v_job.address), ''), 300));
    v_problem := coalesce(v_problem, left(nullif(btrim(v_job.service_type), ''), 500));
  END IF;

  -- Serialises concurrent captures for the same caller (live tool vs end-of-call, or two calls back to back).
  PERFORM pg_advisory_xact_lock(hashtextextended(p_user_id::text || ':' || coalesce(v_caller, p_vapi_call_id), 0));

  IF v_call.lead_id IS NOT NULL THEN
    SELECT * INTO v_lead FROM leads WHERE id = v_call.lead_id AND user_id = p_user_id AND deleted_at IS NULL FOR UPDATE;
  END IF;
  IF v_lead.id IS NULL THEN
    SELECT * INTO v_lead FROM leads
      WHERE user_id = p_user_id AND call_id = v_call.id AND deleted_at IS NULL
      ORDER BY created_at LIMIT 1 FOR UPDATE;
  END IF;
  -- Repeat caller: matched on caller ID only, never on a number the caller dictated.
  IF v_lead.id IS NULL AND v_caller IS NOT NULL THEN
    SELECT * INTO v_lead FROM leads
      WHERE user_id = p_user_id AND deleted_at IS NULL AND stage NOT IN ('won', 'lost')
        AND created_at > now() - interval '30 days'
        AND normalize_phone_e164(phone) = v_caller
      ORDER BY created_at DESC LIMIT 1 FOR UPDATE;
  END IF;

  IF v_lead.id IS NULL THEN
    -- A lead nobody can contact is noise.
    IF v_phone IS NULL AND (v_name IS NULL OR v_address IS NULL) THEN
      RETURN jsonb_build_object('status', 'skipped', 'reason', 'no_contact');
    END IF;
    -- A soft-deleted AI lead for this call means a person removed it: do not bring it back.
    IF EXISTS (SELECT 1 FROM leads WHERE user_id = p_user_id AND call_id = v_call.id AND deleted_at IS NOT NULL) THEN
      RETURN jsonb_build_object('status', 'skipped', 'reason', 'deleted_by_user');
    END IF;
    v_hashes := jsonb_strip_nulls(jsonb_build_object(
      'name', md5(v_name), 'phone', md5(v_phone), 'address', md5(v_address),
      'service_interested', md5(left(v_problem, 120)), 'notes', md5(v_problem)));
    INSERT INTO leads (user_id, call_id, name, phone, address, service_interested, notes, stage, source, ai_captured, ai_field_hashes)
    VALUES (p_user_id, v_call.id, coalesce(v_name, 'Unknown caller'), v_phone, v_address, left(v_problem, 120), v_problem,
            'new', 'phone_call', true, v_hashes)
    RETURNING * INTO v_lead;
    v_status := 'created';
  ELSE
    v_own := v_lead.ai_captured AND v_lead.call_id = v_call.id;
    v_hashes := v_lead.ai_field_hashes;

    -- Fill blanks. Only a live correction may replace a value, and only one the AI itself wrote and nobody edited.
    IF v_name IS NOT NULL AND (coalesce(v_lead.name, '') IN ('', 'Unknown', 'Unknown caller')
        OR (v_live AND v_own AND md5(v_lead.name) = v_hashes->>'name')) THEN
      v_lead.name := v_name; v_hashes := v_hashes || jsonb_build_object('name', md5(v_name));
    END IF;
    IF v_phone IS NOT NULL AND (coalesce(v_lead.phone, '') = ''
        OR (v_live AND v_own AND v_spoken IS NOT NULL AND md5(v_lead.phone) = v_hashes->>'phone')) THEN
      v_lead.phone := v_phone; v_hashes := v_hashes || jsonb_build_object('phone', md5(v_phone));
    END IF;
    IF v_address IS NOT NULL AND (coalesce(v_lead.address, '') = ''
        OR (v_live AND v_own AND md5(v_lead.address) = v_hashes->>'address')) THEN
      v_lead.address := v_address; v_hashes := v_hashes || jsonb_build_object('address', md5(v_address));
    END IF;
    IF v_problem IS NOT NULL AND (coalesce(v_lead.service_interested, '') = ''
        OR (v_live AND v_own AND md5(v_lead.service_interested) = v_hashes->>'service_interested')) THEN
      v_lead.service_interested := left(v_problem, 120);
      v_hashes := v_hashes || jsonb_build_object('service_interested', md5(v_lead.service_interested));
    END IF;
    IF v_problem IS NOT NULL AND (coalesce(v_lead.notes, '') = ''
        OR (v_live AND v_own AND md5(v_lead.notes) = v_hashes->>'notes')) THEN
      v_lead.notes := v_problem; v_hashes := v_hashes || jsonb_build_object('notes', md5(v_problem));
    ELSIF v_lead.call_id IS DISTINCT FROM v_call.id AND v_problem IS NOT NULL AND position(v_tag IN v_lead.notes) = 0 THEN
      v_lead.notes := left(v_lead.notes || E'\n' || v_tag || ' ' || v_problem
        || coalesce(' | ' || v_address, '') || coalesce(' | ' || v_phone, ''), 4000);
    END IF;

    UPDATE leads SET name = v_lead.name, phone = v_lead.phone, address = v_lead.address,
      service_interested = v_lead.service_interested, notes = v_lead.notes, ai_field_hashes = v_hashes
      WHERE id = v_lead.id AND user_id = p_user_id;
    v_status := 'updated';
  END IF;

  IF EXISTS (SELECT 1 FROM jobs WHERE user_id = p_user_id AND call_id = v_call.id) THEN
    UPDATE jobs SET lead_id = v_lead.id WHERE user_id = p_user_id AND call_id = v_call.id AND lead_id IS NULL;
    UPDATE leads SET stage = 'won' WHERE id = v_lead.id AND user_id = p_user_id AND stage IN ('new', 'contacted', 'quoted');
  END IF;

  UPDATE calls SET lead_id = v_lead.id,
    caller_name = coalesce(nullif(btrim(caller_name), ''), v_name, nullif(v_lead.name, 'Unknown caller'))
    WHERE id = v_call.id AND user_id = p_user_id;

  RETURN jsonb_build_object('status', v_status, 'lead_id', v_lead.id,
    'missing', to_jsonb(array_remove(ARRAY[
      CASE WHEN coalesce(v_lead.name, '') IN ('', 'Unknown', 'Unknown caller') THEN 'name' END,
      CASE WHEN coalesce(v_lead.phone, '') = '' THEN 'phone' END,
      CASE WHEN coalesce(v_lead.service_interested, '') = '' THEN 'problem' END,
      CASE WHEN coalesce(v_lead.address, '') = '' THEN 'address' END], NULL)));
END;
$$;

REVOKE ALL ON FUNCTION public.capture_call_lead(uuid,text,text,text,text,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.capture_call_lead(uuid,text,text,text,text,text,text) TO service_role;
