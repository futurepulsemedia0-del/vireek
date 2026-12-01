-- Telemarketing registration & bond tracker (staff only).
--
-- One GLOBAL row per US state / DC (Vireek-level compliance record, not tenant data, so there is no
-- account scoping: access is Vireek staff only via public.is_vireek_staff()).
--
-- This table records what staff / counsel ENTER. Every seeded row says 'unknown' / 'not_assessed':
-- no row claims that any state requires, or does not require, a registration or a bond.
-- TODO(counsel): fill requirement, legal_basis and counsel_reviewed_on per state.
--
-- Idempotent: safe to run more than once. Rollback: see the comment at the bottom of this file.

CREATE TABLE IF NOT EXISTS public.telemarketing_registrations (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  state_code          text NOT NULL CHECK (state_code ~ '^[A-Z]{2}$'),
  requirement         text NOT NULL DEFAULT 'unknown'
    CHECK (requirement IN ('unknown', 'none', 'registration', 'bond', 'registration_and_bond')),
  responsible_party   text NOT NULL DEFAULT 'undetermined'
    CHECK (responsible_party IN ('undetermined', 'vireek', 'customer', 'shared')),
  status              text NOT NULL DEFAULT 'not_assessed'
    CHECK (status IN ('not_assessed', 'not_required', 'required_not_started', 'in_progress', 'active', 'lapsed')),
  registration_number text CHECK (registration_number IS NULL OR char_length(registration_number) BETWEEN 1 AND 80),
  effective_on        date,
  expires_on          date,
  bond_amount_cents   integer CHECK (bond_amount_cents IS NULL OR bond_amount_cents >= 0),
  bond_expires_on     date,
  reminder_days       integer NOT NULL DEFAULT 60 CHECK (reminder_days BETWEEN 1 AND 365),
  owner               text CHECK (owner IS NULL OR char_length(owner) BETWEEN 1 AND 120),
  legal_basis         text CHECK (legal_basis IS NULL OR char_length(legal_basis) <= 500),
  counsel_reviewed_on date,
  notes               text CHECK (notes IS NULL OR char_length(notes) <= 2000),
  updated_by          uuid,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT telemarketing_registrations_state_uniq UNIQUE (state_code),
  CONSTRAINT telemarketing_registrations_dates_ok
    CHECK (expires_on IS NULL OR effective_on IS NULL OR expires_on >= effective_on),
  -- A status that says "this applies" must come with a requirement that says so, and vice versa.
  CONSTRAINT telemarketing_registrations_status_requirement_ok CHECK (
    status = 'not_assessed'
    OR (status = 'not_required' AND requirement = 'none')
    OR (status IN ('required_not_started', 'in_progress', 'active', 'lapsed')
        AND requirement IN ('registration', 'bond', 'registration_and_bond'))
  )
);

-- Stamps who/when on every write and keeps the state code immutable. Runs as the caller (no SECURITY DEFINER).
CREATE OR REPLACE FUNCTION public.telemarketing_registrations_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.state_code IS DISTINCT FROM OLD.state_code THEN
    RAISE EXCEPTION 'state_code is immutable' USING ERRCODE = '23514';
  END IF;
  NEW.registration_number := NULLIF(btrim(NEW.registration_number), '');
  NEW.owner := NULLIF(btrim(NEW.owner), '');
  NEW.legal_basis := NULLIF(btrim(NEW.legal_basis), '');
  NEW.notes := NULLIF(btrim(NEW.notes), '');
  NEW.updated_at := now();
  NEW.updated_by := auth.uid();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS telemarketing_registrations_guard ON public.telemarketing_registrations;
CREATE TRIGGER telemarketing_registrations_guard
  BEFORE INSERT OR UPDATE ON public.telemarketing_registrations
  FOR EACH ROW EXECUTE FUNCTION public.telemarketing_registrations_guard();

ALTER TABLE public.telemarketing_registrations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "staff_manage_telemarketing_registrations" ON public.telemarketing_registrations;
CREATE POLICY "staff_manage_telemarketing_registrations" ON public.telemarketing_registrations
  FOR ALL TO authenticated
  USING (public.is_vireek_staff(auth.uid()))
  WITH CHECK (public.is_vireek_staff(auth.uid()));

-- Defence in depth on top of RLS: no anonymous access, and no DELETE for anyone through the API
-- (a state row is never removed; mark it 'not_required' instead).
REVOKE ALL ON public.telemarketing_registrations FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.telemarketing_registrations TO authenticated;

-- One neutral row per US state + DC. No legal claim: everything stays 'unknown' / 'not_assessed'.
INSERT INTO public.telemarketing_registrations (state_code)
SELECT s
FROM unnest(string_to_array(
  'AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY',
  ' ')) AS s
ON CONFLICT (state_code) DO NOTHING;

-- Rows that need a reminder (mirrors the dated rules in src/lib/telemarketingRegistrations.ts: lapsed, no expiry
-- on an active row, overdue, due within reminder_days). Runs as the caller, so RLS still applies:
-- staff see rows, everyone else gets nothing. Usable from a scheduled job running as the service role.
CREATE OR REPLACE FUNCTION public.telemarketing_registrations_due(
  p_today date DEFAULT ((now() AT TIME ZONE 'utc')::date)
)
RETURNS TABLE (state_code text, reason text, due_on date, days_left integer)
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT r.state_code,
         CASE WHEN r.status = 'lapsed' THEN 'lapsed'
              WHEN d.due IS NULL THEN 'needs_expiry'
              WHEN d.due < p_today THEN 'overdue'
              ELSE 'due_soon' END,
         d.due,
         CASE WHEN d.due IS NULL THEN NULL ELSE (d.due - p_today) END
  FROM public.telemarketing_registrations r
  CROSS JOIN LATERAL (SELECT LEAST(r.expires_on, r.bond_expires_on) AS due) d
  WHERE r.status = 'lapsed'
     OR (r.status = 'active' AND (d.due IS NULL OR d.due <= p_today + r.reminder_days))
  ORDER BY d.due NULLS FIRST, r.state_code;
$$;

REVOKE ALL ON FUNCTION public.telemarketing_registrations_due(date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.telemarketing_registrations_due(date) TO authenticated, service_role;

-- ROLLBACK (manual, only if nothing depends on it):
--   DROP FUNCTION IF EXISTS public.telemarketing_registrations_due(date);
--   DROP TABLE IF EXISTS public.telemarketing_registrations;
--   DROP FUNCTION IF EXISTS public.telemarketing_registrations_guard();
