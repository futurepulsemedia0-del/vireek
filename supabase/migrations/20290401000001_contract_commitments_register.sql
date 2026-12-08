-- Contract-commitments register (staff only): one row per customer contract with the commitments Vireek has made
-- (SLA, DPA version, data-residency region) and the dates that matter (renewal date, notice period).
--
-- NOT the `commitments` table: that one tracks promises detected in calls / texts / quotes for a single tenant.
-- This is a GLOBAL Vireek-level record, not tenant data. Access is Vireek staff only via public.is_vireek_staff().
-- It stores only what staff type or import. Nothing is seeded and nothing is inferred.
--
-- TODO(owner): which SLA tiers, DPA version labels and residency regions exist is business data; the columns are free
--   text on purpose (see docs/registers/commitments.schema.json). Do not add a closed list here without the real list.
-- TODO(owner): confirm that 90 / 60 / 30 days BEFORE THE RENEWAL DATE is the alert rule you want (it is what was asked for).
--
-- Contents: table + guard trigger, RLS, alerts table, staff-checked CSV import RPC, renewal alert job.
-- Idempotent: safe to run twice. Rollback: see the comment at the bottom.

-- ---------------------------------------------------------------------------
-- 1. Register
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.contract_commitments (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_name      text NOT NULL CHECK (char_length(btrim(customer_name)) BETWEEN 2 AND 160),
  contract_ref       text CHECK (contract_ref IS NULL OR char_length(contract_ref) BETWEEN 1 AND 200),
  sla_summary        text CHECK (sla_summary IS NULL OR char_length(sla_summary) BETWEEN 1 AND 500),
  dpa_version        text CHECK (dpa_version IS NULL OR char_length(dpa_version) BETWEEN 1 AND 80),
  residency_region   text CHECK (residency_region IS NULL OR char_length(residency_region) BETWEEN 1 AND 60),
  renewal_date       date,
  notice_period_days integer CHECK (notice_period_days IS NULL OR notice_period_days BETWEEN 0 AND 730),
  auto_renews        boolean NOT NULL DEFAULT false,
  status             text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'expired', 'terminated')),
  notes              text CHECK (notes IS NULL OR char_length(notes) BETWEEN 1 AND 2000),
  created_by         uuid,
  updated_by         uuid,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now()
);

-- One row per (customer, contract reference). Lets a CSV be re-imported without creating duplicates.
CREATE UNIQUE INDEX IF NOT EXISTS contract_commitments_customer_contract_uniq
  ON public.contract_commitments (lower(btrim(customer_name)), lower(COALESCE(contract_ref, '')));

CREATE INDEX IF NOT EXISTS contract_commitments_active_renewal_idx
  ON public.contract_commitments (renewal_date)
  WHERE status = 'active' AND renewal_date IS NOT NULL;

COMMENT ON TABLE public.contract_commitments IS
  'Staff-only register of per-customer contract commitments (SLA, DPA version, residency region, renewal date, notice period). Not the call-promise table public.commitments.';

CREATE OR REPLACE FUNCTION public.contract_commitments_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.customer_name    := btrim(NEW.customer_name);
  NEW.contract_ref     := NULLIF(btrim(NEW.contract_ref), '');
  NEW.sla_summary      := NULLIF(btrim(NEW.sla_summary), '');
  NEW.dpa_version      := NULLIF(btrim(NEW.dpa_version), '');
  NEW.residency_region := NULLIF(btrim(NEW.residency_region), '');
  NEW.notes            := NULLIF(btrim(NEW.notes), '');
  NEW.updated_at := now();
  NEW.updated_by := auth.uid();
  IF TG_OP = 'INSERT' THEN
    NEW.created_by := auth.uid();
  ELSE
    -- created_* never change after insert.
    NEW.created_by := OLD.created_by;
    NEW.created_at := OLD.created_at;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS contract_commitments_guard ON public.contract_commitments;
CREATE TRIGGER contract_commitments_guard
  BEFORE INSERT OR UPDATE ON public.contract_commitments
  FOR EACH ROW EXECUTE FUNCTION public.contract_commitments_guard();

-- ---------------------------------------------------------------------------
-- 2. RLS: staff only. No anonymous access, and no DELETE grant (set status = 'terminated' instead).
-- ---------------------------------------------------------------------------
ALTER TABLE public.contract_commitments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "staff_manage_contract_commitments" ON public.contract_commitments;
CREATE POLICY "staff_manage_contract_commitments" ON public.contract_commitments
  FOR ALL TO authenticated
  USING (public.is_vireek_staff(auth.uid()))
  WITH CHECK (public.is_vireek_staff(auth.uid()));

REVOKE ALL ON public.contract_commitments FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.contract_commitments TO authenticated;

-- ---------------------------------------------------------------------------
-- 3. CSV import (staff only, all-or-nothing, re-runnable)
--    p_rows: JSON array (max 500) of objects with the register's column names. An existing
--    (customer_name, contract_ref) pair is UPDATED, a new one is INSERTED. Any bad row aborts the whole import and the
--    error names the row: "import_row_<n>: <reason>". Returns {"inserted": n, "updated": n}.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.contract_commitments_import(p_rows jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r jsonb;
  i integer := 0;
  v_was_insert boolean;
  v_inserted integer := 0;
  v_updated integer := 0;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_vireek_staff(auth.uid()) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  IF p_rows IS NULL OR jsonb_typeof(p_rows) <> 'array' THEN
    RAISE EXCEPTION 'import_rows_must_be_an_array' USING ERRCODE = '22023';
  END IF;
  IF jsonb_array_length(p_rows) = 0 OR jsonb_array_length(p_rows) > 500 THEN
    RAISE EXCEPTION 'import_row_count_must_be_1_to_500' USING ERRCODE = '22023';
  END IF;

  FOR r IN SELECT value FROM jsonb_array_elements(p_rows) LOOP
    i := i + 1;
    BEGIN
      IF jsonb_typeof(r) <> 'object' THEN
        RAISE EXCEPTION 'row_must_be_an_object' USING ERRCODE = '22023';
      END IF;
      -- Strict formats, so the result never depends on the session DateStyle.
      IF NULLIF(btrim(r->>'renewal_date'), '') IS NOT NULL AND btrim(r->>'renewal_date') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN
        RAISE EXCEPTION 'renewal_date_must_be_YYYY-MM-DD' USING ERRCODE = '22007';
      END IF;
      IF NULLIF(btrim(r->>'notice_period_days'), '') IS NOT NULL AND btrim(r->>'notice_period_days') !~ '^[0-9]{1,3}$' THEN
        RAISE EXCEPTION 'notice_period_days_must_be_a_whole_number' USING ERRCODE = '22023';
      END IF;

      INSERT INTO public.contract_commitments AS c (
        customer_name, contract_ref, sla_summary, dpa_version, residency_region,
        renewal_date, notice_period_days, auto_renews, status, notes
      ) VALUES (
        btrim(r->>'customer_name'),
        NULLIF(btrim(r->>'contract_ref'), ''),
        NULLIF(btrim(r->>'sla_summary'), ''),
        NULLIF(btrim(r->>'dpa_version'), ''),
        NULLIF(btrim(r->>'residency_region'), ''),
        NULLIF(btrim(r->>'renewal_date'), '')::date,
        NULLIF(btrim(r->>'notice_period_days'), '')::integer,
        COALESCE(NULLIF(btrim(r->>'auto_renews'), '')::boolean, false),
        COALESCE(NULLIF(btrim(r->>'status'), ''), 'active'),
        NULLIF(btrim(r->>'notes'), '')
      )
      ON CONFLICT (lower(btrim(customer_name)), lower(COALESCE(contract_ref, ''))) DO UPDATE SET
        sla_summary        = EXCLUDED.sla_summary,
        dpa_version        = EXCLUDED.dpa_version,
        residency_region   = EXCLUDED.residency_region,
        renewal_date       = EXCLUDED.renewal_date,
        notice_period_days = EXCLUDED.notice_period_days,
        auto_renews        = EXCLUDED.auto_renews,
        status             = EXCLUDED.status,
        notes              = EXCLUDED.notes
      RETURNING (xmax = 0) INTO v_was_insert;

      IF v_was_insert THEN v_inserted := v_inserted + 1; ELSE v_updated := v_updated + 1; END IF;
    EXCEPTION WHEN OTHERS THEN
      -- Re-raise with the row number; the whole function (and so the whole import) rolls back.
      RAISE EXCEPTION 'import_row_%: %', i, SQLERRM USING ERRCODE = SQLSTATE;
    END;
  END LOOP;

  RETURN jsonb_build_object('inserted', v_inserted, 'updated', v_updated);
END;
$$;
REVOKE ALL ON FUNCTION public.contract_commitments_import(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.contract_commitments_import(jsonb) TO authenticated;

-- ---------------------------------------------------------------------------
-- 4. Renewal alerts: 90 / 60 / 30 days before renewal_date, once per (contract, renewal date, threshold).
--    A changed renewal_date starts a fresh set of alerts. A contract first seen at 25 days left gets only the 30-day alert.
--    Past-due renewals are not re-alerted; the staff page shows them as "renewal date passed".
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.contract_commitment_alerts (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  commitment_id  uuid NOT NULL REFERENCES public.contract_commitments (id) ON DELETE CASCADE,
  renewal_date   date NOT NULL,
  threshold_days smallint NOT NULL CHECK (threshold_days IN (90, 60, 30)),
  days_left      integer NOT NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (commitment_id, renewal_date, threshold_days)
);
ALTER TABLE public.contract_commitment_alerts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.contract_commitment_alerts FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.contract_commitments_check_renewals(p_today date DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_today date := COALESCE(p_today, (now() AT TIME ZONE 'UTC')::date);
  r record;
  v_rows bigint;
  v_alerts integer := 0;
  v_deadline text;
BEGIN
  FOR r IN
    SELECT c.id, c.customer_name, c.renewal_date, c.notice_period_days,
           (c.renewal_date - v_today) AS days_left,
           CASE WHEN (c.renewal_date - v_today) <= 30 THEN 30
                WHEN (c.renewal_date - v_today) <= 60 THEN 60
                ELSE 90 END AS threshold_days
    FROM public.contract_commitments c
    WHERE c.status = 'active'
      AND c.renewal_date IS NOT NULL
      AND c.renewal_date >= v_today
      AND (c.renewal_date - v_today) <= 90
  LOOP
    INSERT INTO public.contract_commitment_alerts (commitment_id, renewal_date, threshold_days, days_left)
    VALUES (r.id, r.renewal_date, r.threshold_days, r.days_left)
    ON CONFLICT (commitment_id, renewal_date, threshold_days) DO NOTHING;
    GET DIAGNOSTICS v_rows = ROW_COUNT;

    IF v_rows > 0 THEN
      v_deadline := CASE
        WHEN r.notice_period_days IS NULL THEN 'Notice period: not recorded.'
        WHEN (r.renewal_date - r.notice_period_days) < v_today
          THEN format('Notice deadline was %s (already passed).', to_char(r.renewal_date - r.notice_period_days, 'YYYY-MM-DD'))
        ELSE format('Notice deadline: %s.', to_char(r.renewal_date - r.notice_period_days, 'YYYY-MM-DD'))
      END;

      INSERT INTO public.notifications (user_id, type, title, message, action_url)
      SELECT pr.id, 'system',
             format('Contract renews in %s days', r.threshold_days),
             format('%s renews on %s (%s days left). %s', r.customer_name, to_char(r.renewal_date, 'YYYY-MM-DD'), r.days_left, v_deadline),
             '/staff/contract-commitments'
      FROM public.profiles pr
      WHERE pr.is_staff;
      v_alerts := v_alerts + 1;
    END IF;
  END LOOP;

  RETURN jsonb_build_object('alerts', v_alerts, 'as_of', v_today);
END;
$$;
REVOKE ALL ON FUNCTION public.contract_commitments_check_renewals(date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.contract_commitments_check_renewals(date) TO service_role;

/*
  OPTIONAL (run separately after the migration): daily alert evaluation. Pure SQL, no HTTP needed.
    select cron.schedule('contract-commitment-renewals', '20 6 * * *', $cron$ select public.contract_commitments_check_renewals(); $cron$);
  Unschedule: select cron.unschedule('contract-commitment-renewals');

  ROLLBACK (manual, in this order; this deletes the register data):
    DROP FUNCTION IF EXISTS public.contract_commitments_check_renewals(date);
    DROP TABLE    IF EXISTS public.contract_commitment_alerts;
    DROP FUNCTION IF EXISTS public.contract_commitments_import(jsonb);
    DROP TABLE    IF EXISTS public.contract_commitments;
    DROP FUNCTION IF EXISTS public.contract_commitments_guard();
*/
