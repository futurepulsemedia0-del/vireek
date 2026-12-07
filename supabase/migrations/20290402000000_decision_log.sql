/*
# Decision log (staff-only, append-only, versioned)

## Why
docs/adr/ holds the architecture decision records (the reasoning, in git). This table is the searchable index
of ALL decisions Vireek staff want on record (product, pricing, vendor, process), including ones that never
get an ADR file. An entry can point at its ADR by repository path (adr_path); the database does not check that
the file exists (see the Vitest/CI note in docs/governance/decision-log.md).

## What this adds (purely additive)
- decision_log_entries   one row per VERSION of a decision. decision_id groups the versions; version is assigned
                         by the database (1, 2, 3 ...), never by the client.
- decision_log_current   view: the latest version of each decision (security_invoker, so RLS applies).

## Append-only
- Editing a decision = inserting a new row with the same decision_id. UPDATE, DELETE and TRUNCATE are blocked by
  triggers for EVERY role, including service_role (same pattern as staff_audit_log).
- A table owner / superuser can still disable triggers; that is outside this model.
- Consequence: a mistake can only be corrected by a new version. Do not write personal data into these fields;
  it cannot be erased with normal tooling [COUNSEL: if erasure of personal data in free text is ever required].

## Security model
- Vireek-internal data, NOT tenant data: no account_owner_id; no customer account may read it.
- RLS ON. SELECT and INSERT policies require is_vireek_staff((select auth.uid())). No UPDATE/DELETE policy.
- anon has no privileges. created_by / created_at / version are set by the trigger, whatever the client sends.
- created_by has no foreign key on purpose: ON DELETE SET NULL would UPDATE the row and the append-only trigger
  would block deleting an auth user.

## Requires
is_vireek_staff(uuid), profiles.

## Rollback (manual, destructive; export the rows first)
DROP VIEW IF EXISTS public.decision_log_current;
DROP TABLE IF EXISTS public.decision_log_entries;
DROP FUNCTION IF EXISTS public.decision_log_before_insert();
DROP FUNCTION IF EXISTS public.decision_log_immutable();
*/

DO $$
BEGIN
  IF to_regprocedure('public.is_vireek_staff(uuid)') IS NULL OR to_regclass('public.profiles') IS NULL THEN
    RAISE EXCEPTION 'decision_log: prerequisites missing (is_vireek_staff, profiles)';
  END IF;
END $$;

-- 1. Table ----------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.decision_log_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  decision_id uuid NOT NULL DEFAULT gen_random_uuid(),
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 200),
  context text NOT NULL CHECK (char_length(btrim(context)) BETWEEN 1 AND 8000),
  decision text NOT NULL CHECK (char_length(btrim(decision)) BETWEEN 1 AND 4000),
  alternatives text CHECK (alternatives IS NULL OR char_length(alternatives) <= 8000),
  decider text NOT NULL CHECK (char_length(btrim(decider)) BETWEEN 1 AND 200),
  decided_on date NOT NULL CHECK (decided_on >= DATE '2020-01-01'),
  status text NOT NULL CHECK (status IN ('proposed', 'accepted', 'rejected', 'superseded', 'deprecated', 'reversed')),
  -- Planned or actual date the decision is revisited / reversed. Required once status is 'reversed'.
  reversal_date date CHECK (reversal_date IS NULL OR reversal_date >= DATE '2020-01-01'),
  -- Repository path of the ADR file, e.g. docs/adr/0003-decision-log-requires-evidence-links.md (flat folder, .md only).
  adr_path text CHECK (adr_path IS NULL OR (char_length(adr_path) <= 200 AND adr_path ~ '^docs/adr/[A-Za-z0-9][A-Za-z0-9._-]*[.]md$')),
  change_note text CHECK (change_note IS NULL OR char_length(change_note) <= 1000),
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT decision_log_entries_version_unique UNIQUE (decision_id, version),
  CONSTRAINT decision_log_reversed_needs_date CHECK (status <> 'reversed' OR reversal_date IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_decision_log_entries_created ON public.decision_log_entries (created_at DESC);

COMMENT ON TABLE public.decision_log_entries IS 'Vireek-internal decision log. Staff only (RLS). Append-only: edits are new versions. Not tenant data.';

-- 2. Server-side versioning ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.decision_log_before_insert()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_prev integer;
BEGIN
  NEW.title := btrim(NEW.title);
  NEW.context := btrim(NEW.context);
  NEW.decision := btrim(NEW.decision);
  NEW.decider := btrim(NEW.decider);
  NEW.alternatives := nullif(btrim(coalesce(NEW.alternatives, '')), '');
  NEW.adr_path := nullif(btrim(coalesce(NEW.adr_path, '')), '');
  NEW.change_note := nullif(btrim(coalesce(NEW.change_note, '')), '');

  -- Serialise concurrent new versions of the same decision; the unique (decision_id, version) is the backstop.
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.decision_id::text, 0));
  SELECT max(e.version) INTO v_prev FROM public.decision_log_entries e WHERE e.decision_id = NEW.decision_id;
  NEW.version := coalesce(v_prev, 0) + 1;

  NEW.created_by := auth.uid();
  NEW.created_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_decision_log_before_insert ON public.decision_log_entries;
CREATE TRIGGER trg_decision_log_before_insert
  BEFORE INSERT ON public.decision_log_entries
  FOR EACH ROW EXECUTE FUNCTION public.decision_log_before_insert();

-- 3. Append-only -----------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.decision_log_immutable()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'decision_log_entries is append-only: add a new version instead' USING ERRCODE = 'insufficient_privilege';
END;
$$;

DROP TRIGGER IF EXISTS trg_decision_log_no_update_delete ON public.decision_log_entries;
CREATE TRIGGER trg_decision_log_no_update_delete
  BEFORE UPDATE OR DELETE ON public.decision_log_entries
  FOR EACH ROW EXECUTE FUNCTION public.decision_log_immutable();

DROP TRIGGER IF EXISTS trg_decision_log_no_truncate ON public.decision_log_entries;
CREATE TRIGGER trg_decision_log_no_truncate
  BEFORE TRUNCATE ON public.decision_log_entries
  FOR EACH STATEMENT EXECUTE FUNCTION public.decision_log_immutable();

-- 4. RLS: Vireek staff only (read + insert) -----------------------------------------------------------------
ALTER TABLE public.decision_log_entries ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.decision_log_entries FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON TABLE public.decision_log_entries TO authenticated;
REVOKE ALL ON FUNCTION public.decision_log_before_insert() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.decision_log_immutable() FROM PUBLIC, anon, authenticated;

DROP POLICY IF EXISTS decision_log_entries_staff_select ON public.decision_log_entries;
CREATE POLICY decision_log_entries_staff_select ON public.decision_log_entries
  FOR SELECT TO authenticated
  USING (public.is_vireek_staff((select auth.uid())));

DROP POLICY IF EXISTS decision_log_entries_staff_insert ON public.decision_log_entries;
CREATE POLICY decision_log_entries_staff_insert ON public.decision_log_entries
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_vireek_staff((select auth.uid()))
    AND created_by IS NOT DISTINCT FROM (select auth.uid())
  );

-- 5. Latest version of every decision ---------------------------------------------------------------------------
CREATE OR REPLACE VIEW public.decision_log_current
WITH (security_invoker = true) AS
SELECT
  x.id, x.decision_id, x.version, x.version_count, x.title, x.context, x.decision, x.alternatives, x.decider,
  x.decided_on, x.status, x.reversal_date, x.adr_path, x.change_note, x.created_by, x.created_at
FROM (
  SELECT
    e.*,
    (count(*) OVER (PARTITION BY e.decision_id))::int AS version_count,
    max(e.version) OVER (PARTITION BY e.decision_id) AS latest_version
  FROM public.decision_log_entries e
) x
WHERE x.version = x.latest_version;

REVOKE ALL ON public.decision_log_current FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.decision_log_current TO authenticated;

COMMENT ON VIEW public.decision_log_current IS 'Latest version of each logged decision. security_invoker: staff only through the table RLS.';
