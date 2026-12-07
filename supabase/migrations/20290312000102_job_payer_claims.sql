/*
  # Home-warranty payers on jobs (manual entry + CSV import)

  ## Why
  Some jobs are paid by a third party (a home-warranty company) instead of the
  homeowner. Owners need to record WHO the payer is, the authorization number,
  the approved amount and where the claim stands. No payer API is involved:
  data is typed in or imported from a CSV the owner exports themselves.

  NOT the same thing as warranty_claims (manufacturer parts-warranty
  reimbursement, 20280101000000_warranty_claim_to_cash.sql). Nothing there is touched.

  ## Objects
  - payers                 : account-defined payer names (the owner types them; none are seeded).
  - job_payer_claims       : at most ONE per job (payer, authorization number, approved amount, status).
  - jobs.payer_type        : 'customer' (default) | 'home_warranty'. Maintained ONLY by a trigger
                             on job_payer_claims, so it can never disagree with the claim row.
  - can_manage_payer_claims(): owner, or a team member whose role grants can_view_billing.
  - RPCs: save_payer, upsert_job_payer_claim, remove_job_payer_claim, import_job_payer_claims.

  ## Access model
  Amounts are billing data. SELECT and every write require can_manage_payer_claims() AND
  the row's account = get_account_owner_id(). There are NO direct write policies; writes go
  through SECURITY DEFINER functions that derive the account from auth.uid().

  ## CSV import semantics (no guessing)
  A row updates an existing claim ONLY when (payer, authorization_number) matches exactly.
  Otherwise it may create a claim ONLY when it carries a job_id that belongs to the account and
  that job has no claim yet. Anything else is returned as rejected with a reason. Re-importing
  the same file is a no-op ("unchanged"). p_dry_run = true validates and counts without writing.

  ## Depends on
  20260821101135_create_data_tables.sql (jobs), get_account_owner_id(), custom_roles/team_members.

  ## Rollback
  DROP TRIGGER/FUNCTIONs below, DROP TABLE job_payer_claims, payers;
  ALTER TABLE jobs DROP COLUMN IF EXISTS payer_type;
*/

-- =============================================================
-- 1. PERMISSION HELPER
-- =============================================================
CREATE OR REPLACE FUNCTION public.can_manage_payer_claims()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role = 'owner')
    OR EXISTS (
      SELECT 1
      FROM public.team_members tm
      LEFT JOIN public.custom_roles cr ON cr.id = tm.custom_role_id
      WHERE (
          tm.user_id = auth.uid()
          OR tm.member_email = (SELECT u.email FROM auth.users u WHERE u.id = auth.uid())
        )
        AND tm.invite_status = 'active'
        AND (
          COALESCE(tm.permissions ->> 'can_view_billing', 'false') = 'true'
          OR COALESCE(cr.permissions ->> 'can_view_billing', 'false') = 'true'
        )
    );
$$;

REVOKE ALL ON FUNCTION public.can_manage_payer_claims() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_manage_payer_claims() TO authenticated;

-- =============================================================
-- 2. jobs.payer_type  (additive, default keeps every existing row unchanged)
-- =============================================================
ALTER TABLE public.jobs ADD COLUMN IF NOT EXISTS payer_type text NOT NULL DEFAULT 'customer';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'jobs_payer_type_check') THEN
    ALTER TABLE public.jobs
      ADD CONSTRAINT jobs_payer_type_check CHECK (payer_type IN ('customer', 'home_warranty'));
  END IF;
END $$;

-- =============================================================
-- 3. PAYERS
-- =============================================================
CREATE TABLE IF NOT EXISTS public.payers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 120),
  payer_type text NOT NULL DEFAULT 'home_warranty' CHECK (payer_type IN ('home_warranty')),
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_payers_name ON public.payers (user_id, lower(btrim(name)));

ALTER TABLE public.payers ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "select_account_payers" ON public.payers;
CREATE POLICY "select_account_payers" ON public.payers FOR SELECT TO authenticated
  USING (user_id = (SELECT public.get_account_owner_id()) AND (SELECT public.can_manage_payer_claims()));

-- =============================================================
-- 4. JOB PAYER CLAIMS
-- =============================================================
CREATE TABLE IF NOT EXISTS public.job_payer_claims (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  job_id uuid NOT NULL UNIQUE REFERENCES public.jobs(id) ON DELETE CASCADE,
  payer_id uuid NOT NULL REFERENCES public.payers(id) ON DELETE RESTRICT,
  authorization_number text CHECK (authorization_number IS NULL OR char_length(authorization_number) BETWEEN 1 AND 60),
  approved_amount_cents bigint CHECK (approved_amount_cents IS NULL OR approved_amount_cents BETWEEN 0 AND 100000000000),
  claim_status text NOT NULL DEFAULT 'pending'
    CHECK (claim_status IN ('pending', 'authorized', 'invoiced', 'paid', 'denied', 'closed')),
  notes text CHECK (notes IS NULL OR char_length(notes) <= 1000),
  source text NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'csv')),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  -- A claim cannot claim to be authorized/paid without the data that proves it.
  CONSTRAINT job_payer_claims_authorized_needs_number
    CHECK (claim_status NOT IN ('authorized', 'invoiced', 'paid') OR authorization_number IS NOT NULL),
  CONSTRAINT job_payer_claims_paid_needs_amount
    CHECK (claim_status <> 'paid' OR approved_amount_cents IS NOT NULL)
);

-- Same authorization number under the same payer can exist once (makes CSV re-import idempotent).
CREATE UNIQUE INDEX IF NOT EXISTS uq_job_payer_claims_auth
  ON public.job_payer_claims (user_id, payer_id, authorization_number) WHERE authorization_number IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_job_payer_claims_user_status
  ON public.job_payer_claims (user_id, claim_status, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_job_payer_claims_payer ON public.job_payer_claims (payer_id);

ALTER TABLE public.job_payer_claims ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "select_account_job_payer_claims" ON public.job_payer_claims;
CREATE POLICY "select_account_job_payer_claims" ON public.job_payer_claims FOR SELECT TO authenticated
  USING (user_id = (SELECT public.get_account_owner_id()) AND (SELECT public.can_manage_payer_claims()));

-- =============================================================
-- 5. KEEP jobs.payer_type IN STEP (trigger is the only writer)
-- =============================================================
CREATE OR REPLACE FUNCTION public.sync_job_payer_type()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    UPDATE public.jobs SET payer_type = 'customer' WHERE id = OLD.job_id AND payer_type <> 'customer';
    RETURN OLD;
  END IF;
  UPDATE public.jobs SET payer_type = 'home_warranty' WHERE id = NEW.job_id AND payer_type <> 'home_warranty';
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_job_payer_type ON public.job_payer_claims;
CREATE TRIGGER trg_sync_job_payer_type
  AFTER INSERT OR DELETE ON public.job_payer_claims
  FOR EACH ROW EXECUTE FUNCTION public.sync_job_payer_type();

-- =============================================================
-- 6. SAVE PAYER
-- =============================================================
CREATE OR REPLACE FUNCTION public.save_payer(p_id uuid, p_name text, p_is_active boolean DEFAULT true)
RETURNS public.payers
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner uuid := public.get_account_owner_id();
  v_name text := btrim(COALESCE(p_name, ''));
  v_row public.payers;
BEGIN
  IF auth.uid() IS NULL OR v_owner IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '28000';
  END IF;
  IF NOT public.can_manage_payer_claims() THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  IF char_length(v_name) NOT BETWEEN 1 AND 120 THEN
    RAISE EXCEPTION 'invalid: name must be 1-120 characters' USING ERRCODE = '22023';
  END IF;

  IF p_id IS NULL THEN
    INSERT INTO public.payers (user_id, name, is_active, created_by)
    VALUES (v_owner, v_name, COALESCE(p_is_active, true), auth.uid())
    RETURNING * INTO v_row;
  ELSE
    UPDATE public.payers SET name = v_name, is_active = COALESCE(p_is_active, is_active), updated_at = now()
     WHERE id = p_id AND user_id = v_owner
    RETURNING * INTO v_row;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
    END IF;
  END IF;
  RETURN v_row;
EXCEPTION
  WHEN unique_violation THEN
    RAISE EXCEPTION 'duplicate_name' USING ERRCODE = '23505';
END;
$$;

-- =============================================================
-- 7. UPSERT / REMOVE THE CLAIM ON ONE JOB
-- =============================================================
CREATE OR REPLACE FUNCTION public.upsert_job_payer_claim(
  p_job_id uuid,
  p_payer_id uuid,
  p_authorization_number text,
  p_approved_amount_cents bigint,
  p_claim_status text,
  p_notes text
)
RETURNS public.job_payer_claims
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner uuid := public.get_account_owner_id();
  v_auth text := NULLIF(btrim(regexp_replace(COALESCE(p_authorization_number, ''), '\s+', ' ', 'g')), '');
  v_notes text := NULLIF(btrim(regexp_replace(COALESCE(p_notes, ''), '[\x01-\x08\x0b\x0c\x0e-\x1f\x7f]', '', 'g')), '');
  v_status text := COALESCE(NULLIF(p_claim_status, ''), 'pending');
  v_row public.job_payer_claims;
BEGIN
  IF auth.uid() IS NULL OR v_owner IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '28000';
  END IF;
  IF NOT public.can_manage_payer_claims() THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.jobs j WHERE j.id = p_job_id AND j.user_id = v_owner) THEN
    RAISE EXCEPTION 'not_found: job' USING ERRCODE = 'P0002';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.payers p WHERE p.id = p_payer_id AND p.user_id = v_owner) THEN
    RAISE EXCEPTION 'not_found: payer' USING ERRCODE = 'P0002';
  END IF;
  IF v_status NOT IN ('pending', 'authorized', 'invoiced', 'paid', 'denied', 'closed') THEN
    RAISE EXCEPTION 'invalid: claim status' USING ERRCODE = '22023';
  END IF;
  IF v_auth IS NOT NULL AND char_length(v_auth) > 60 THEN
    RAISE EXCEPTION 'invalid: authorization number is too long' USING ERRCODE = '22023';
  END IF;
  IF p_approved_amount_cents IS NOT NULL AND (p_approved_amount_cents < 0 OR p_approved_amount_cents > 100000000000) THEN
    RAISE EXCEPTION 'invalid: approved amount' USING ERRCODE = '22023';
  END IF;
  IF v_notes IS NOT NULL AND char_length(v_notes) > 1000 THEN
    RAISE EXCEPTION 'invalid: notes are too long' USING ERRCODE = '22023';
  END IF;
  IF v_status IN ('authorized', 'invoiced', 'paid') AND v_auth IS NULL THEN
    RAISE EXCEPTION 'invalid: an authorization number is required for this status' USING ERRCODE = '22023';
  END IF;
  IF v_status = 'paid' AND p_approved_amount_cents IS NULL THEN
    RAISE EXCEPTION 'invalid: an approved amount is required to mark a claim paid' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.job_payer_claims
    (user_id, job_id, payer_id, authorization_number, approved_amount_cents, claim_status, notes, source, created_by)
  VALUES
    (v_owner, p_job_id, p_payer_id, v_auth, p_approved_amount_cents, v_status, v_notes, 'manual', auth.uid())
  ON CONFLICT (job_id) DO UPDATE
    SET payer_id = EXCLUDED.payer_id,
        authorization_number = EXCLUDED.authorization_number,
        approved_amount_cents = EXCLUDED.approved_amount_cents,
        claim_status = EXCLUDED.claim_status,
        notes = EXCLUDED.notes,
        updated_at = now()
  RETURNING * INTO v_row;
  RETURN v_row;
EXCEPTION
  WHEN unique_violation THEN
    RAISE EXCEPTION 'duplicate_authorization' USING ERRCODE = '23505';
END;
$$;

CREATE OR REPLACE FUNCTION public.remove_job_payer_claim(p_job_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner uuid := public.get_account_owner_id();
BEGIN
  IF auth.uid() IS NULL OR v_owner IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '28000';
  END IF;
  IF NOT public.can_manage_payer_claims() THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  DELETE FROM public.job_payer_claims WHERE job_id = p_job_id AND user_id = v_owner;
  RETURN FOUND;
END;
$$;

-- =============================================================
-- 8. CSV IMPORT  (rows are pre-parsed by the client; the server re-validates everything)
--    p_rows = [{ "row": 2, "job_id": uuid|null, "authorization_number": text,
--                "approved_amount_cents": int|null, "claim_status": text|null, "notes": text|null }]
--    Returns { created, updated, unchanged, rejected: [{row, reason}], dry_run }
-- =============================================================
CREATE OR REPLACE FUNCTION public.import_job_payer_claims(p_payer_id uuid, p_rows jsonb, p_dry_run boolean DEFAULT false)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner uuid := public.get_account_owner_id();
  v_r jsonb;
  v_row_no integer;
  v_auth text;
  v_amount bigint;
  v_status text;
  v_notes text;
  v_job uuid;
  v_job_text text;
  v_existing public.job_payer_claims;
  v_created integer := 0;
  v_updated integer := 0;
  v_unchanged integer := 0;
  v_rejected jsonb := '[]'::jsonb;
  v_new_status text;
  v_new_amount bigint;
  v_new_notes text;
  v_seen text[] := ARRAY[]::text[];
BEGIN
  IF auth.uid() IS NULL OR v_owner IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '28000';
  END IF;
  IF NOT public.can_manage_payer_claims() THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.payers p WHERE p.id = p_payer_id AND p.user_id = v_owner) THEN
    RAISE EXCEPTION 'not_found: payer' USING ERRCODE = 'P0002';
  END IF;
  IF p_rows IS NULL OR jsonb_typeof(p_rows) <> 'array' THEN
    RAISE EXCEPTION 'invalid: rows must be an array' USING ERRCODE = '22023';
  END IF;
  IF jsonb_array_length(p_rows) > 500 THEN
    RAISE EXCEPTION 'invalid: at most 500 rows per import' USING ERRCODE = '22023';
  END IF;

  FOR v_r IN SELECT value FROM jsonb_array_elements(p_rows) LOOP
    v_row_no := CASE WHEN (v_r ->> 'row') ~ '^\d{1,9}$' THEN (v_r ->> 'row')::int ELSE 0 END;
    v_auth := NULLIF(btrim(regexp_replace(COALESCE(v_r ->> 'authorization_number', ''), '\s+', ' ', 'g')), '');
    v_status := NULLIF(btrim(COALESCE(v_r ->> 'claim_status', '')), '');
    v_notes := NULLIF(btrim(regexp_replace(COALESCE(v_r ->> 'notes', ''), '[\x01-\x08\x0b\x0c\x0e-\x1f\x7f]', '', 'g')), '');
    v_job_text := NULLIF(btrim(COALESCE(v_r ->> 'job_id', '')), '');
    v_amount := NULL;
    v_job := NULL;

    IF v_auth IS NULL OR char_length(v_auth) > 60 THEN
      v_rejected := v_rejected || jsonb_build_object('row', v_row_no, 'reason', 'missing_or_invalid_authorization_number');
      CONTINUE;
    END IF;
    IF v_auth = ANY (v_seen) THEN
      v_rejected := v_rejected || jsonb_build_object('row', v_row_no, 'reason', 'duplicate_authorization_in_file');
      CONTINUE;
    END IF;
    v_seen := v_seen || v_auth;

    IF v_r ? 'approved_amount_cents' AND jsonb_typeof(v_r -> 'approved_amount_cents') <> 'null' THEN
      IF (v_r ->> 'approved_amount_cents') !~ '^\d{1,12}$' THEN
        v_rejected := v_rejected || jsonb_build_object('row', v_row_no, 'reason', 'invalid_amount');
        CONTINUE;
      END IF;
      v_amount := (v_r ->> 'approved_amount_cents')::bigint;
      IF v_amount > 100000000000 THEN
        v_rejected := v_rejected || jsonb_build_object('row', v_row_no, 'reason', 'invalid_amount');
        CONTINUE;
      END IF;
    END IF;
    IF v_status IS NOT NULL AND v_status NOT IN ('pending', 'authorized', 'invoiced', 'paid', 'denied', 'closed') THEN
      v_rejected := v_rejected || jsonb_build_object('row', v_row_no, 'reason', 'invalid_status');
      CONTINUE;
    END IF;
    IF v_notes IS NOT NULL AND char_length(v_notes) > 1000 THEN
      v_rejected := v_rejected || jsonb_build_object('row', v_row_no, 'reason', 'notes_too_long');
      CONTINUE;
    END IF;
    IF v_job_text IS NOT NULL THEN
      IF v_job_text !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
        v_rejected := v_rejected || jsonb_build_object('row', v_row_no, 'reason', 'invalid_job_id');
        CONTINUE;
      END IF;
      v_job := v_job_text::uuid;
    END IF;

    SELECT * INTO v_existing FROM public.job_payer_claims
     WHERE user_id = v_owner AND payer_id = p_payer_id AND authorization_number = v_auth
     FOR UPDATE;

    IF FOUND THEN
      -- Exact (payer, authorization number) match: update only fields the file provides.
      v_new_status := COALESCE(v_status, v_existing.claim_status);
      v_new_amount := COALESCE(v_amount, v_existing.approved_amount_cents);
      v_new_notes := COALESCE(v_notes, v_existing.notes);
      IF v_new_status = 'paid' AND v_new_amount IS NULL THEN
        v_rejected := v_rejected || jsonb_build_object('row', v_row_no, 'reason', 'paid_requires_amount');
        CONTINUE;
      END IF;
      IF v_new_status = v_existing.claim_status
         AND v_new_amount IS NOT DISTINCT FROM v_existing.approved_amount_cents
         AND v_new_notes IS NOT DISTINCT FROM v_existing.notes THEN
        v_unchanged := v_unchanged + 1;
        CONTINUE;
      END IF;
      IF NOT p_dry_run THEN
        UPDATE public.job_payer_claims
           SET claim_status = v_new_status, approved_amount_cents = v_new_amount, notes = v_new_notes, updated_at = now()
         WHERE id = v_existing.id;
      END IF;
      v_updated := v_updated + 1;
    ELSE
      IF v_job IS NULL THEN
        v_rejected := v_rejected || jsonb_build_object('row', v_row_no, 'reason', 'no_matching_claim_and_no_job_id');
        CONTINUE;
      END IF;
      IF NOT EXISTS (SELECT 1 FROM public.jobs j WHERE j.id = v_job AND j.user_id = v_owner) THEN
        v_rejected := v_rejected || jsonb_build_object('row', v_row_no, 'reason', 'job_not_found');
        CONTINUE;
      END IF;
      IF EXISTS (SELECT 1 FROM public.job_payer_claims c WHERE c.job_id = v_job) THEN
        v_rejected := v_rejected || jsonb_build_object('row', v_row_no, 'reason', 'job_already_has_a_claim');
        CONTINUE;
      END IF;
      v_new_status := COALESCE(v_status, 'authorized');
      IF v_new_status = 'paid' AND v_amount IS NULL THEN
        v_rejected := v_rejected || jsonb_build_object('row', v_row_no, 'reason', 'paid_requires_amount');
        CONTINUE;
      END IF;
      IF NOT p_dry_run THEN
        INSERT INTO public.job_payer_claims
          (user_id, job_id, payer_id, authorization_number, approved_amount_cents, claim_status, notes, source, created_by)
        VALUES (v_owner, v_job, p_payer_id, v_auth, v_amount, v_new_status, v_notes, 'csv', auth.uid());
      END IF;
      v_created := v_created + 1;
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'created', v_created, 'updated', v_updated, 'unchanged', v_unchanged,
    'rejected', v_rejected, 'dry_run', COALESCE(p_dry_run, false)
  );
END;
$$;

-- =============================================================
-- 9. GRANTS
-- =============================================================
REVOKE ALL ON FUNCTION public.save_payer(uuid, text, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.upsert_job_payer_claim(uuid, uuid, text, bigint, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.remove_job_payer_claim(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.import_job_payer_claims(uuid, jsonb, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.sync_job_payer_type() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.save_payer(uuid, text, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.upsert_job_payer_claim(uuid, uuid, text, bigint, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.remove_job_payer_claim(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.import_job_payer_claims(uuid, jsonb, boolean) TO authenticated;
