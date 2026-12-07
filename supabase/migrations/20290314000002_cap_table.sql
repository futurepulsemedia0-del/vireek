/*
# Cap table and equity register for Vireek's OWN company (allowlisted staff only)

## Why
Vireek needs one controlled place for who holds what: holders, equity instruments (shares, options, RSUs,
warrants), vesting schedules and the option-pool size. Dilution maths for a hypothetical round lives in
src/lib/capTable.ts (pure, tested) and uses only what is stored here plus figures typed into the calculator.

## What this adds (purely additive, idempotent)
- cap_table_access            ALLOWLIST of user ids. Empty after this migration: NOBODY can read the cap table until the
                              owner adds a row (see "Manual step" below). No client policy, no client privilege.
- cap_table_can_access()      true only for is_vireek_staff(caller) AND a row in cap_table_access. Takes no argument so it
                              cannot be used to probe other people's access.
- cap_holders                 holder register (display label, kind, status). No identifiers: see "Personal data".
- cap_instruments             one row per equity instrument, with vesting schedule fields. No DELETE.
- cap_settings                single row: option_pool_reserved (shares).
- cap_table_audit_log         APPEND-ONLY change log (who, what table/row, which COLUMNS changed; never the values).
- cap_table_log_view()        RPC the UI calls when the page opens; writes a 'view' row, or raises 42501 if not allowed.
- BEFORE triggers             trim text, stamp updated_*, keep created_* immutable, lock economic columns on instruments.
- AFTER triggers              audit every insert and effective update (including SQL-editor changes, actor NULL).

## Security model
- Vireek-internal, highly restricted data. NOT tenant data: no account_owner_id, no customer role, anon has nothing.
- RLS ON for every table. Every policy requires (select public.cap_table_can_access()). Being is_vireek_staff alone is NOT enough.
- No DELETE privilege and no DELETE policy anywhere. Corrections: cancel the instrument and issue a new one, so the
  history stays. Economic columns (holder, kind, quantity, price, dates, schedule) cannot be edited after insert.
- The audit log has no UPDATE/DELETE/TRUNCATE (trigger + no privilege). Reads by direct REST call cannot be
  audited by a trigger; the UI's cap_table_log_view() call is best-effort evidence of page views only.
- Personal data: holders are stored by DISPLAY LABEL. Text columns reject e-mail addresses, SSN-like patterns and runs
  of 9+ digits (cap_table_text_clean). Do not store tax IDs, passports, addresses or bank details here.
  Use a label such as "Founder A" if a real name should not live in this system. TODO(counsel)
- Nothing here is a legal record of title. The signed grant documents and the corporate minute book are the record;
  this register is a working copy that must be reconciled against them. TODO(counsel)

## Manual step (the owner runs this ONCE, deliberately; it is NOT part of this migration)
INSERT INTO public.cap_table_access (user_id, note)
SELECT id, 'initial owner access' FROM auth.users WHERE email = '<TODO(owner): your login e-mail>'
ON CONFLICT (user_id) DO NOTHING;
The user must also have profiles.is_staff = true. Decide who else (if anyone) gets access. TODO(owner)

## Not modelled on purpose
SAFEs, convertible notes, liquidation preferences, anti-dilution, acceleration, secondary sales, tax treatment.
They are legal terms. TODO(counsel)

## Requires
is_vireek_staff(uuid), auth.users, profiles.

## Rollback (manual, destructive; run only on purpose, in this order). The audit log may be evidence: export it first.
DROP FUNCTION public.cap_table_log_view();
DROP TABLE public.cap_instruments, public.cap_holders, public.cap_settings, public.cap_table_audit_log, public.cap_table_access;
DROP FUNCTION public.cap_table_audit_trigger(), public.cap_table_audit_immutable(), public.cap_holders_before_write(),
  public.cap_instruments_before_write(), public.cap_settings_before_write(), public.cap_table_can_access(),
  public.cap_table_text_clean(text);
*/

-- rollback: see the commented block above. Do NOT run without the owner's sign-off. [COUNSEL]

DO $$
BEGIN
  IF to_regprocedure('public.is_vireek_staff(uuid)') IS NULL
     OR to_regclass('public.profiles') IS NULL THEN
    RAISE EXCEPTION 'cap_table: prerequisites missing (is_vireek_staff, profiles)';
  END IF;
END $$;

-- 1. Access allowlist and gate ------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cap_table_access (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  note text CHECK (note IS NULL OR char_length(note) <= 200),
  granted_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.cap_table_access ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.cap_table_access FROM PUBLIC, anon, authenticated;
-- Deliberately no policy: only the database owner / service role (SQL editor) can manage the allowlist.

CREATE OR REPLACE FUNCTION public.cap_table_can_access()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT auth.uid() IS NOT NULL
     AND public.is_vireek_staff(auth.uid())
     AND EXISTS (SELECT 1 FROM public.cap_table_access a WHERE a.user_id = auth.uid());
$$;
REVOKE ALL ON FUNCTION public.cap_table_can_access() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cap_table_can_access() TO authenticated;

-- Free-text guard: no e-mail addresses, SSN-like patterns or long digit runs (ID / account numbers).
CREATE OR REPLACE FUNCTION public.cap_table_text_clean(p text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT p IS NULL OR (
    position('@' in p) = 0
    AND p !~ '[0-9]{3}-[0-9]{2}-[0-9]{4}'
    AND regexp_replace(p, '[ .-]', '', 'g') !~ '[0-9]{9,}'
  );
$$;

-- 2. Tables --------------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cap_holders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  holder_key text NOT NULL UNIQUE CHECK (holder_key ~ '^[a-z0-9][a-z0-9_-]{0,62}$'),
  display_name text NOT NULL CHECK (char_length(btrim(display_name)) BETWEEN 1 AND 120 AND public.cap_table_text_clean(display_name)),
  holder_kind text NOT NULL CHECK (holder_kind IN ('founder', 'employee', 'advisor', 'investor', 'entity', 'other')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  note text CHECK (note IS NULL OR (char_length(note) <= 500 AND public.cap_table_text_clean(note))),
  created_by uuid DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.cap_instruments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  holder_id uuid NOT NULL REFERENCES public.cap_holders(id) ON DELETE RESTRICT,
  kind text NOT NULL CHECK (kind IN ('common_shares', 'preferred_shares', 'option', 'rsu', 'warrant')),
  quantity bigint NOT NULL CHECK (quantity BETWEEN 1 AND 1000000000000),
  exercised_quantity bigint NOT NULL DEFAULT 0 CHECK (exercised_quantity >= 0),
  -- Per-share exercise price. Only options and warrants have one. Currency is stored, never assumed.
  strike_price numeric(18, 6) CHECK (strike_price IS NULL OR strike_price >= 0),
  currency text NOT NULL DEFAULT 'USD' CHECK (currency ~ '^[A-Z]{3}$'),
  issued_on date NOT NULL CHECK (issued_on >= DATE '2000-01-01'),
  vest_start_on date,
  cliff_months smallint NOT NULL DEFAULT 0 CHECK (cliff_months BETWEEN 0 AND 120),
  vest_months smallint NOT NULL DEFAULT 0 CHECK (vest_months BETWEEN 0 AND 240),
  vest_every_months smallint NOT NULL DEFAULT 1 CHECK (vest_every_months IN (1, 3, 6, 12)),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'exercised', 'cancelled', 'expired')),
  approved_on date CHECK (approved_on IS NULL OR approved_on >= DATE '2000-01-01'),
  -- A reference to the approval (minute or consent number), not the document. TODO(counsel): approval requirements.
  approval_ref text CHECK (approval_ref IS NULL OR (char_length(approval_ref) <= 120 AND public.cap_table_text_clean(approval_ref))),
  note text CHECK (note IS NULL OR (char_length(note) <= 500 AND public.cap_table_text_clean(note))),
  created_by uuid DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT cap_instruments_cliff_within_vesting CHECK (cliff_months <= vest_months),
  CONSTRAINT cap_instruments_exercised_within_quantity CHECK (exercised_quantity <= quantity),
  CONSTRAINT cap_instruments_exercise_kinds CHECK (kind IN ('option', 'warrant') OR exercised_quantity = 0),
  CONSTRAINT cap_instruments_strike_by_kind CHECK (
    (kind IN ('option', 'warrant') AND strike_price IS NOT NULL) OR (kind NOT IN ('option', 'warrant') AND strike_price IS NULL)
  ),
  CONSTRAINT cap_instruments_exercised_status CHECK (status <> 'exercised' OR exercised_quantity = quantity)
);

CREATE INDEX IF NOT EXISTS idx_cap_instruments_holder ON public.cap_instruments (holder_id);
CREATE INDEX IF NOT EXISTS idx_cap_instruments_status ON public.cap_instruments (status, kind);

CREATE TABLE IF NOT EXISTS public.cap_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  -- Shares reserved for the option/RSU plan. 0 means "not set yet". TODO(owner): enter the board-approved figure.
  option_pool_reserved bigint NOT NULL DEFAULT 0 CHECK (option_pool_reserved BETWEEN 0 AND 1000000000000),
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.cap_settings (id) VALUES (true) ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.cap_table_audit_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT now(),
  actor_id uuid,
  actor_email text,
  op text NOT NULL CHECK (op IN ('insert', 'update', 'view')),
  table_name text NOT NULL,
  row_ref text,
  -- Column NAMES only; values are never copied into the log.
  changed_columns text[] NOT NULL DEFAULT '{}'::text[]
);
CREATE INDEX IF NOT EXISTS idx_cap_audit_at ON public.cap_table_audit_log (at DESC);

COMMENT ON TABLE public.cap_table_access IS 'Allowlist for the cap table. Managed only from the SQL editor / service role.';
COMMENT ON TABLE public.cap_holders IS 'Cap table holders by display label. No identifiers. Allowlisted staff only (RLS). No delete.';
COMMENT ON TABLE public.cap_instruments IS 'Equity instruments. Economic columns are immutable; correct by cancel + re-issue. Working copy, not the legal record. TODO(counsel)';
COMMENT ON TABLE public.cap_table_audit_log IS 'Append-only. Column names only, never values.';

-- 3. Write-time rules ----------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cap_holders_before_write()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.holder_key := lower(btrim(NEW.holder_key));
  NEW.display_name := btrim(NEW.display_name);
  NEW.note := nullif(btrim(coalesce(NEW.note, '')), '');
  IF TG_OP = 'UPDATE' THEN
    IF NEW.id IS DISTINCT FROM OLD.id OR NEW.holder_key IS DISTINCT FROM OLD.holder_key THEN
      RAISE EXCEPTION 'immutable_column' USING ERRCODE = '42501';
    END IF;
    NEW.created_at := OLD.created_at;
    NEW.created_by := OLD.created_by;
    NEW.updated_by := auth.uid();
    NEW.updated_at := now();
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.cap_instruments_before_write()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.approval_ref := nullif(btrim(coalesce(NEW.approval_ref, '')), '');
  NEW.note := nullif(btrim(coalesce(NEW.note, '')), '');
  IF TG_OP = 'INSERT' THEN
    IF NEW.issued_on > current_date + 1 THEN
      RAISE EXCEPTION 'issued_on_in_future' USING ERRCODE = '22023';
    END IF;
    IF NEW.vest_start_on IS NULL THEN
      NEW.vest_start_on := NEW.issued_on;
    END IF;
    IF NEW.status <> 'active' OR NEW.exercised_quantity <> 0 THEN
      RAISE EXCEPTION 'new_instrument_must_be_active' USING ERRCODE = '22023';
    END IF;
  ELSE
    -- Economic terms are fixed once written. Correct a mistake by cancelling and issuing a new instrument.
    IF NEW.id IS DISTINCT FROM OLD.id
       OR NEW.holder_id IS DISTINCT FROM OLD.holder_id
       OR NEW.kind IS DISTINCT FROM OLD.kind
       OR NEW.quantity IS DISTINCT FROM OLD.quantity
       OR NEW.strike_price IS DISTINCT FROM OLD.strike_price
       OR NEW.currency IS DISTINCT FROM OLD.currency
       OR NEW.issued_on IS DISTINCT FROM OLD.issued_on
       OR NEW.vest_start_on IS DISTINCT FROM OLD.vest_start_on
       OR NEW.cliff_months IS DISTINCT FROM OLD.cliff_months
       OR NEW.vest_months IS DISTINCT FROM OLD.vest_months
       OR NEW.vest_every_months IS DISTINCT FROM OLD.vest_every_months THEN
      RAISE EXCEPTION 'immutable_column' USING ERRCODE = '42501';
    END IF;
    IF NEW.exercised_quantity < OLD.exercised_quantity THEN
      RAISE EXCEPTION 'exercised_quantity_cannot_decrease' USING ERRCODE = '22023';
    END IF;
    IF OLD.status IN ('cancelled', 'expired', 'exercised') AND NEW.status IS DISTINCT FROM OLD.status THEN
      RAISE EXCEPTION 'terminal_status' USING ERRCODE = '22023';
    END IF;
    NEW.created_at := OLD.created_at;
    NEW.created_by := OLD.created_by;
    NEW.updated_by := auth.uid();
    NEW.updated_at := now();
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.cap_settings_before_write()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.id := true;
  NEW.updated_by := auth.uid();
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_cap_holders_before_write ON public.cap_holders;
CREATE TRIGGER trg_cap_holders_before_write BEFORE INSERT OR UPDATE ON public.cap_holders
  FOR EACH ROW EXECUTE FUNCTION public.cap_holders_before_write();
DROP TRIGGER IF EXISTS trg_cap_instruments_before_write ON public.cap_instruments;
CREATE TRIGGER trg_cap_instruments_before_write BEFORE INSERT OR UPDATE ON public.cap_instruments
  FOR EACH ROW EXECUTE FUNCTION public.cap_instruments_before_write();
DROP TRIGGER IF EXISTS trg_cap_settings_before_write ON public.cap_settings;
CREATE TRIGGER trg_cap_settings_before_write BEFORE UPDATE ON public.cap_settings
  FOR EACH ROW EXECUTE FUNCTION public.cap_settings_before_write();

-- 4. Audit (append-only; column NAMES only) ---------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cap_table_audit_trigger()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_email text;
  v_cols text[] := '{}'::text[];
  v_new jsonb := to_jsonb(NEW);
BEGIN
  IF TG_OP = 'UPDATE' THEN
    SELECT coalesce(array_agg(n.key ORDER BY n.key), '{}'::text[])
      INTO v_cols
      FROM jsonb_each(v_new) AS n
      JOIN jsonb_each(to_jsonb(OLD)) AS o ON o.key = n.key
     WHERE n.value IS DISTINCT FROM o.value
       AND n.key NOT IN ('updated_at', 'updated_by');
    IF cardinality(v_cols) = 0 THEN
      RETURN NULL; -- nothing but timestamps changed
    END IF;
  END IF;
  IF auth.uid() IS NOT NULL THEN
    SELECT u.email INTO v_email FROM auth.users u WHERE u.id = auth.uid();
  END IF;
  INSERT INTO public.cap_table_audit_log (actor_id, actor_email, op, table_name, row_ref, changed_columns)
  VALUES (auth.uid(), v_email, lower(TG_OP), TG_TABLE_NAME, v_new ->> 'id', v_cols);
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_cap_holders_audit ON public.cap_holders;
CREATE TRIGGER trg_cap_holders_audit AFTER INSERT OR UPDATE ON public.cap_holders
  FOR EACH ROW EXECUTE FUNCTION public.cap_table_audit_trigger();
DROP TRIGGER IF EXISTS trg_cap_instruments_audit ON public.cap_instruments;
CREATE TRIGGER trg_cap_instruments_audit AFTER INSERT OR UPDATE ON public.cap_instruments
  FOR EACH ROW EXECUTE FUNCTION public.cap_table_audit_trigger();
DROP TRIGGER IF EXISTS trg_cap_settings_audit ON public.cap_settings;
CREATE TRIGGER trg_cap_settings_audit AFTER INSERT OR UPDATE ON public.cap_settings
  FOR EACH ROW EXECUTE FUNCTION public.cap_table_audit_trigger();

CREATE OR REPLACE FUNCTION public.cap_table_audit_immutable()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'cap_table_audit_log is append-only' USING ERRCODE = 'insufficient_privilege';
END;
$$;

DROP TRIGGER IF EXISTS trg_cap_audit_immutable_row ON public.cap_table_audit_log;
CREATE TRIGGER trg_cap_audit_immutable_row BEFORE UPDATE OR DELETE ON public.cap_table_audit_log
  FOR EACH ROW EXECUTE FUNCTION public.cap_table_audit_immutable();
DROP TRIGGER IF EXISTS trg_cap_audit_immutable_truncate ON public.cap_table_audit_log;
CREATE TRIGGER trg_cap_audit_immutable_truncate BEFORE TRUNCATE ON public.cap_table_audit_log
  FOR EACH STATEMENT EXECUTE FUNCTION public.cap_table_audit_immutable();

-- The page calls this first: it both proves access (42501 when not allowlisted) and records the view.
CREATE OR REPLACE FUNCTION public.cap_table_log_view()
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_email text;
BEGIN
  IF NOT public.cap_table_can_access() THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  SELECT u.email INTO v_email FROM auth.users u WHERE u.id = auth.uid();
  INSERT INTO public.cap_table_audit_log (actor_id, actor_email, op, table_name)
  VALUES (auth.uid(), v_email, 'view', 'cap_table');
  RETURN true;
END;
$$;

-- 5. RLS and privileges ----------------------------------------------------------------------------------
ALTER TABLE public.cap_holders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cap_instruments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cap_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cap_table_audit_log ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.cap_holders, public.cap_instruments, public.cap_settings, public.cap_table_audit_log
  FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.cap_holders TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.cap_instruments TO authenticated;
GRANT SELECT, UPDATE ON TABLE public.cap_settings TO authenticated;
GRANT SELECT ON TABLE public.cap_table_audit_log TO authenticated;

REVOKE ALL ON FUNCTION public.cap_holders_before_write() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.cap_instruments_before_write() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.cap_settings_before_write() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.cap_table_audit_trigger() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.cap_table_audit_immutable() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.cap_table_log_view() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cap_table_log_view() TO authenticated;

DROP POLICY IF EXISTS cap_holders_select ON public.cap_holders;
CREATE POLICY cap_holders_select ON public.cap_holders FOR SELECT TO authenticated
  USING ((select public.cap_table_can_access()));
DROP POLICY IF EXISTS cap_holders_insert ON public.cap_holders;
CREATE POLICY cap_holders_insert ON public.cap_holders FOR INSERT TO authenticated
  WITH CHECK ((select public.cap_table_can_access()) AND created_by IS NOT DISTINCT FROM (select auth.uid()));
DROP POLICY IF EXISTS cap_holders_update ON public.cap_holders;
CREATE POLICY cap_holders_update ON public.cap_holders FOR UPDATE TO authenticated
  USING ((select public.cap_table_can_access())) WITH CHECK ((select public.cap_table_can_access()));

DROP POLICY IF EXISTS cap_instruments_select ON public.cap_instruments;
CREATE POLICY cap_instruments_select ON public.cap_instruments FOR SELECT TO authenticated
  USING ((select public.cap_table_can_access()));
DROP POLICY IF EXISTS cap_instruments_insert ON public.cap_instruments;
CREATE POLICY cap_instruments_insert ON public.cap_instruments FOR INSERT TO authenticated
  WITH CHECK ((select public.cap_table_can_access()) AND created_by IS NOT DISTINCT FROM (select auth.uid()));
DROP POLICY IF EXISTS cap_instruments_update ON public.cap_instruments;
CREATE POLICY cap_instruments_update ON public.cap_instruments FOR UPDATE TO authenticated
  USING ((select public.cap_table_can_access())) WITH CHECK ((select public.cap_table_can_access()));

DROP POLICY IF EXISTS cap_settings_select ON public.cap_settings;
CREATE POLICY cap_settings_select ON public.cap_settings FOR SELECT TO authenticated
  USING ((select public.cap_table_can_access()));
DROP POLICY IF EXISTS cap_settings_update ON public.cap_settings;
CREATE POLICY cap_settings_update ON public.cap_settings FOR UPDATE TO authenticated
  USING ((select public.cap_table_can_access())) WITH CHECK ((select public.cap_table_can_access()));

DROP POLICY IF EXISTS cap_audit_select ON public.cap_table_audit_log;
CREATE POLICY cap_audit_select ON public.cap_table_audit_log FOR SELECT TO authenticated
  USING ((select public.cap_table_can_access()));

-- Deliberately NO delete policy and NO delete privilege on any table; the audit log has no write policy at all.
