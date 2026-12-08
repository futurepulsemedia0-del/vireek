/*
# Vireek <-> customer contract lifecycle (staff only)

## Why
Vireek signs MSAs, DPAs and Order Forms with its customers. This is the internal record of those agreements:
the signed PDF (private bucket), the metadata (type, parties, dates, auto-renew, notice period), the version
history, the commitments each agreement creates, and renewal reminders. It does NOT sign anything: there is no
e-signature here. Staff upload the already-signed PDF.

## What this adds (purely additive, idempotent)
- vireek_contracts                 one row per agreement (MSA / DPA / Order Form). A DPA or Order Form may point at its MSA.
- vireek_contract_versions         immutable version history. One row per signed PDF. Written only by the RPC below.
- vireek_contract_commitment_links link from an agreement to a commitment in the commitments register (soft link, see below).
- vireek_contract_reminder_log     which reminders were already e-mailed (dedupe for the daily job).
- vireek_contract_state() / vireek_contract_deadline()  single definition of "where is this agreement in its term".
- vireek_contract_overview_v       list view (security_invoker): contract + latest version + state + deadline.
- vireek_contracts_due()           rows that need a reminder (runs as the caller, so RLS applies).
- vireek_contract_add_version()    RPC: locks the contract, verifies the uploaded object, assigns version_no, idempotent on sha256.
- vireek_contract_claim_reminders() / vireek_contract_release_reminders()  atomic claim for the e-mail job (service role only).
- Storage bucket `vireek-contracts` (private, PDF only) + staff-only policies on storage.objects.

## Security model
- Vireek-internal data, NOT tenant data. No customer role can read any of it. Every policy needs
  public.is_vireek_staff(auth.uid()). anon has no privileges.
- NO DELETE privilege on contracts or versions, and no UPDATE/DELETE on stored PDFs: a signed document is evidence.
  (Only an UNREFERENCED upload, e.g. one whose RPC call failed, can be deleted.) Retention is a counsel decision. [COUNSEL]
- Contract text is never copied into the database. The database holds metadata and a storage path. Do not put
  contract text, personal data or secrets in the notes fields.
- The database cannot read the PDF. sha256 and size are supplied by the uploading client; the RPC checks that the
  object exists and that its size matches, nothing more. The PDF header check happens in the browser. [VERIFY]

## Commitments link (prompt 34)
The commitments register is not in this repository snapshot (docs/governance/decision-pack.md D-10 says
docs/registers/commitments.json is missing). The existing public.commitments table is the per-tenant Commitment
Graph (promises a tenant makes to ITS customers) and is a different thing. So the link stores a free-text
commitment_ref plus a label: no foreign key to a table that may not exist. When the register exists, add the FK in a
follow-up migration. [VERIFY]

## Values that are proposals, not decisions
- reminder_lead_days defaults to 30. Management decides per agreement.
- 25 MiB upload limit. Raise it only with a reason.

## Requires
is_vireek_staff(uuid), staff_audit_log, auth.users, storage.buckets, storage.objects. pg_cron is optional.

## Rollback (manual, destructive; do NOT run without the compliance owner's sign-off, the files may be evidence)
DROP FUNCTION public.vireek_contract_release_reminders(uuid[]), public.vireek_contract_claim_reminders(date),
  public.vireek_contract_add_version(uuid, text, text, bigint, text, date, text, text),
  public.vireek_contracts_due(date);
DROP VIEW public.vireek_contract_overview_v;
DROP TABLE public.vireek_contract_reminder_log, public.vireek_contract_commitment_links,
  public.vireek_contract_versions, public.vireek_contracts;
DROP FUNCTION public.vireek_contracts_audit(), public.vireek_contract_versions_audit(), public.vireek_contract_links_audit(),
  public.vireek_contracts_guard(), public.vireek_contract_versions_immutable(),
  public.vireek_contract_state(text, boolean, date, integer, integer, date),
  public.vireek_contract_deadline(text, boolean, date, integer);
DROP POLICY "staff_read_vireek_contract_files" ON storage.objects;   -- and the other three vireek_contract_files_* policies
-- Remove the bucket only after emptying it from the Storage API: DELETE FROM storage.buckets WHERE id = 'vireek-contracts';
*/

DO $$
BEGIN
  IF to_regprocedure('public.is_vireek_staff(uuid)') IS NULL
     OR to_regclass('public.staff_audit_log') IS NULL
     OR to_regclass('storage.buckets') IS NULL
     OR to_regclass('storage.objects') IS NULL THEN
    RAISE EXCEPTION 'vireek_contracts: prerequisites missing (is_vireek_staff, staff_audit_log, storage)';
  END IF;
END $$;

-- 1. Term logic: one definition, mirrored in src/lib/vireekContracts.ts (a test keeps them in step) ----------------
-- Date by which staff must act: the non-renewal notice date for an auto-renewing agreement, otherwise the end of term.
CREATE OR REPLACE FUNCTION public.vireek_contract_deadline(
  p_status text, p_auto_renew boolean, p_term_end date, p_notice_days integer
)
RETURNS date
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT CASE
    WHEN p_status IS DISTINCT FROM 'active' OR p_term_end IS NULL THEN NULL
    WHEN p_auto_renew THEN CASE WHEN p_notice_days IS NULL THEN NULL ELSE p_term_end - p_notice_days END
    ELSE p_term_end
  END;
$$;

CREATE OR REPLACE FUNCTION public.vireek_contract_state(
  p_status text, p_auto_renew boolean, p_term_end date, p_notice_days integer, p_lead_days integer, p_today date
)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT CASE
    WHEN p_status IS DISTINCT FROM 'active' THEN 'inactive'
    WHEN p_term_end IS NULL THEN 'no_term_end'
    WHEN p_auto_renew AND p_notice_days IS NULL THEN 'needs_notice'
    WHEN public.vireek_contract_deadline(p_status, p_auto_renew, p_term_end, p_notice_days) < p_today THEN
      CASE WHEN p_auto_renew THEN (CASE WHEN p_term_end >= p_today THEN 'notice_passed' ELSE 'term_stale' END)
           ELSE 'expired' END
    WHEN public.vireek_contract_deadline(p_status, p_auto_renew, p_term_end, p_notice_days)
           <= p_today + greatest(coalesce(p_lead_days, 0), 0) THEN
      CASE WHEN p_auto_renew THEN 'notice_soon' ELSE 'expiring_soon' END
    ELSE 'ok'
  END;
$$;

-- 2. Agreements ------------------------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.vireek_contracts (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contract_type         text NOT NULL CHECK (contract_type IN ('msa', 'dpa', 'order_form')),
  title                 text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
  -- The customer party exactly as the signed document names it. Staff type it; nothing is guessed.
  customer_name         text NOT NULL CHECK (char_length(customer_name) BETWEEN 1 AND 200),
  -- The Vireek workspace (account owner id) this agreement belongs to, when there is one.
  customer_account_id   uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  -- The Vireek contracting entity as the document names it. TODO(owner): supply the legal entity name(s).
  vireek_party          text CHECK (vireek_party IS NULL OR char_length(vireek_party) BETWEEN 1 AND 200),
  parent_contract_id    uuid REFERENCES public.vireek_contracts(id) ON DELETE RESTRICT,
  status                text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'active', 'terminated')),
  effective_on          date CHECK (effective_on IS NULL OR effective_on >= DATE '2000-01-01'),
  term_end_on           date,
  auto_renew            boolean NOT NULL DEFAULT false,
  renewal_term_months   integer CHECK (renewal_term_months IS NULL OR renewal_term_months BETWEEN 1 AND 120),
  -- Days BEFORE term_end_on by which notice of non-renewal must be given. Taken from the signed document.
  notice_days           integer CHECK (notice_days IS NULL OR notice_days BETWEEN 0 AND 365),
  reminder_lead_days    integer NOT NULL DEFAULT 30 CHECK (reminder_lead_days BETWEEN 1 AND 365),
  terminated_on         date,
  owner                 text CHECK (owner IS NULL OR char_length(owner) BETWEEN 1 AND 120),
  notes                 text CHECK (notes IS NULL OR char_length(notes) <= 2000),
  created_by            uuid DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by            uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT vireek_contracts_not_own_parent CHECK (parent_contract_id IS NULL OR parent_contract_id <> id),
  CONSTRAINT vireek_contracts_parent_type CHECK (parent_contract_id IS NULL OR contract_type IN ('dpa', 'order_form')),
  CONSTRAINT vireek_contracts_term_after_start CHECK (term_end_on IS NULL OR effective_on IS NULL OR term_end_on >= effective_on),
  CONSTRAINT vireek_contracts_active_has_start CHECK (status <> 'active' OR effective_on IS NOT NULL),
  CONSTRAINT vireek_contracts_auto_renew_has_term CHECK (NOT auto_renew OR renewal_term_months IS NOT NULL),
  CONSTRAINT vireek_contracts_terminated_matches CHECK (
    (status = 'terminated' AND terminated_on IS NOT NULL) OR (status <> 'terminated' AND terminated_on IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_vireek_contracts_status_term ON public.vireek_contracts (status, term_end_on);
CREATE INDEX IF NOT EXISTS idx_vireek_contracts_parent ON public.vireek_contracts (parent_contract_id) WHERE parent_contract_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_vireek_contracts_account ON public.vireek_contracts (customer_account_id) WHERE customer_account_id IS NOT NULL;

-- 3. Versions (immutable) ----------------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.vireek_contract_versions (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contract_id    uuid NOT NULL REFERENCES public.vireek_contracts(id) ON DELETE RESTRICT,
  version_no     integer NOT NULL CHECK (version_no >= 1),
  version_label  text CHECK (version_label IS NULL OR char_length(version_label) BETWEEN 1 AND 80),
  change_note    text CHECK (change_note IS NULL OR char_length(change_note) <= 500),
  signed_on      date NOT NULL CHECK (signed_on >= DATE '2000-01-01'),
  -- <contract_id>/<random uuid>.pdf inside the private bucket. The prefix must be this row's contract.
  storage_path   text NOT NULL UNIQUE
    CHECK (storage_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.pdf$'),
  file_name      text NOT NULL CHECK (char_length(file_name) BETWEEN 1 AND 200),
  size_bytes     bigint NOT NULL CHECK (size_bytes BETWEEN 1 AND 26214400),
  sha256         text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  uploaded_by    uuid DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT vireek_contract_versions_no_uniq UNIQUE (contract_id, version_no),
  CONSTRAINT vireek_contract_versions_sha_uniq UNIQUE (contract_id, sha256),
  CONSTRAINT vireek_contract_versions_path_prefix CHECK (storage_path LIKE contract_id::text || '/%')
);

CREATE OR REPLACE FUNCTION public.vireek_contract_versions_immutable()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'vireek_contract_versions rows are immutable; add a new version instead' USING ERRCODE = '42501';
END;
$$;

DROP TRIGGER IF EXISTS trg_vireek_contract_versions_immutable ON public.vireek_contract_versions;
CREATE TRIGGER trg_vireek_contract_versions_immutable
  BEFORE UPDATE OR DELETE ON public.vireek_contract_versions
  FOR EACH ROW EXECUTE FUNCTION public.vireek_contract_versions_immutable();

-- 4. Guard on agreements: trim, stamp, immutability, parent rules, "active needs a signed PDF" -------------------------
CREATE OR REPLACE FUNCTION public.vireek_contracts_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_parent_type text;
BEGIN
  NEW.title := btrim(NEW.title);
  NEW.customer_name := btrim(NEW.customer_name);
  NEW.vireek_party := NULLIF(btrim(NEW.vireek_party), '');
  NEW.owner := NULLIF(btrim(NEW.owner), '');
  NEW.notes := NULLIF(btrim(NEW.notes), '');

  IF TG_OP = 'UPDATE' THEN
    IF NEW.contract_type IS DISTINCT FROM OLD.contract_type THEN
      RAISE EXCEPTION 'contract_type is immutable' USING ERRCODE = '23514';
    END IF;
    IF NEW.created_by IS DISTINCT FROM OLD.created_by OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
      RAISE EXCEPTION 'created_by and created_at are immutable' USING ERRCODE = '23514';
    END IF;
    -- A terminated agreement stays terminated; sign a new one instead of reopening history.
    IF OLD.status = 'terminated' AND NEW.status <> 'terminated' THEN
      RAISE EXCEPTION 'a terminated contract cannot be reopened' USING ERRCODE = '23514';
    END IF;
  END IF;

  IF NEW.parent_contract_id IS NOT NULL THEN
    SELECT contract_type INTO v_parent_type FROM public.vireek_contracts WHERE id = NEW.parent_contract_id;
    IF v_parent_type IS DISTINCT FROM 'msa' THEN
      RAISE EXCEPTION 'parent_contract_id must reference an MSA' USING ERRCODE = '23514';
    END IF;
  END IF;

  -- The register may not claim an agreement is in force without the signed document behind it.
  IF NEW.status = 'active' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'active') THEN
    IF TG_OP = 'INSERT' OR NOT EXISTS (SELECT 1 FROM public.vireek_contract_versions v WHERE v.contract_id = NEW.id) THEN
      RAISE EXCEPTION 'upload the signed PDF before marking a contract active' USING ERRCODE = '23514';
    END IF;
  END IF;

  NEW.updated_at := now();
  NEW.updated_by := auth.uid();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_vireek_contracts_guard ON public.vireek_contracts;
CREATE TRIGGER trg_vireek_contracts_guard
  BEFORE INSERT OR UPDATE ON public.vireek_contracts
  FOR EACH ROW EXECUTE FUNCTION public.vireek_contracts_guard();

-- 5. Commitment links ----------------------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.vireek_contract_commitment_links (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contract_id      uuid NOT NULL REFERENCES public.vireek_contracts(id) ON DELETE RESTRICT,
  -- Identifier of the commitment in the commitments register (prompt 34). Soft link on purpose, see the header. [VERIFY]
  commitment_ref   text NOT NULL CHECK (char_length(commitment_ref) BETWEEN 1 AND 120),
  commitment_label text NOT NULL CHECK (char_length(commitment_label) BETWEEN 1 AND 200),
  obligation_kind  text NOT NULL DEFAULT 'other'
    CHECK (obligation_kind IN ('sla', 'security', 'data_protection', 'residency', 'renewal', 'other')),
  -- Where in the signed document the commitment comes from, e.g. a clause or section number staff read off the PDF.
  source_clause    text CHECK (source_clause IS NULL OR char_length(source_clause) BETWEEN 1 AND 200),
  notes            text CHECK (notes IS NULL OR char_length(notes) <= 1000),
  created_by       uuid DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT vireek_contract_links_uniq UNIQUE (contract_id, commitment_ref)
);
CREATE INDEX IF NOT EXISTS idx_vireek_contract_links_ref ON public.vireek_contract_commitment_links (commitment_ref);

CREATE OR REPLACE FUNCTION public.vireek_contract_links_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.commitment_ref := btrim(NEW.commitment_ref);
  NEW.commitment_label := btrim(NEW.commitment_label);
  NEW.source_clause := NULLIF(btrim(NEW.source_clause), '');
  NEW.notes := NULLIF(btrim(NEW.notes), '');
  IF TG_OP = 'UPDATE' AND NEW.contract_id IS DISTINCT FROM OLD.contract_id THEN
    RAISE EXCEPTION 'contract_id is immutable' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_vireek_contract_links_guard ON public.vireek_contract_commitment_links;
CREATE TRIGGER trg_vireek_contract_links_guard
  BEFORE INSERT OR UPDATE ON public.vireek_contract_commitment_links
  FOR EACH ROW EXECUTE FUNCTION public.vireek_contract_links_guard();

-- 6. Reminder log (dedupe for the e-mail job; written only by the service-role functions below) ----------------------
CREATE TABLE IF NOT EXISTS public.vireek_contract_reminder_log (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contract_id uuid NOT NULL REFERENCES public.vireek_contracts(id) ON DELETE CASCADE,
  kind        text NOT NULL CHECK (kind IN ('notice_soon', 'notice_passed', 'expiring_soon', 'expired')),
  deadline_on date NOT NULL,
  claimed_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT vireek_contract_reminder_log_uniq UNIQUE (contract_id, kind, deadline_on)
);

-- 7. Audit: staff_audit_log rows (ids and enums only, never notes, names or file names) --------------------------------
CREATE OR REPLACE FUNCTION public.vireek_contracts_audit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_email text;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NULL;
  END IF;
  SELECT u.email INTO v_email FROM auth.users u WHERE u.id = auth.uid();
  INSERT INTO public.staff_audit_log (staff_id, staff_email, action, metadata)
  VALUES (auth.uid(), v_email, 'explorer_list',
          jsonb_build_object('view', 'vireek_contract_change', 'op', TG_OP, 'contract_id', NEW.id,
                             'contract_type', NEW.contract_type, 'status', NEW.status));
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_vireek_contracts_audit ON public.vireek_contracts;
CREATE TRIGGER trg_vireek_contracts_audit
  AFTER INSERT OR UPDATE ON public.vireek_contracts
  FOR EACH ROW EXECUTE FUNCTION public.vireek_contracts_audit();

CREATE OR REPLACE FUNCTION public.vireek_contract_versions_audit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_email text;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NULL;
  END IF;
  SELECT u.email INTO v_email FROM auth.users u WHERE u.id = auth.uid();
  INSERT INTO public.staff_audit_log (staff_id, staff_email, action, metadata)
  VALUES (auth.uid(), v_email, 'explorer_list',
          jsonb_build_object('view', 'vireek_contract_version_added', 'contract_id', NEW.contract_id,
                             'version_id', NEW.id, 'version_no', NEW.version_no, 'sha256', NEW.sha256));
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_vireek_contract_versions_audit ON public.vireek_contract_versions;
CREATE TRIGGER trg_vireek_contract_versions_audit
  AFTER INSERT ON public.vireek_contract_versions
  FOR EACH ROW EXECUTE FUNCTION public.vireek_contract_versions_audit();

CREATE OR REPLACE FUNCTION public.vireek_contract_links_audit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_email text;
  v_row public.vireek_contract_commitment_links;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NULL;
  END IF;
  v_row := CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  SELECT u.email INTO v_email FROM auth.users u WHERE u.id = auth.uid();
  INSERT INTO public.staff_audit_log (staff_id, staff_email, action, metadata)
  VALUES (auth.uid(), v_email, 'explorer_list',
          jsonb_build_object('view', 'vireek_contract_link_change', 'op', TG_OP, 'contract_id', v_row.contract_id,
                             'link_id', v_row.id));
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_vireek_contract_links_audit ON public.vireek_contract_commitment_links;
CREATE TRIGGER trg_vireek_contract_links_audit
  AFTER INSERT OR UPDATE OR DELETE ON public.vireek_contract_commitment_links
  FOR EACH ROW EXECUTE FUNCTION public.vireek_contract_links_audit();

-- 8. RLS and grants ------------------------------------------------------------------------------------------------------
ALTER TABLE public.vireek_contracts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vireek_contract_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vireek_contract_commitment_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vireek_contract_reminder_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "staff_manage_vireek_contracts" ON public.vireek_contracts;
CREATE POLICY "staff_manage_vireek_contracts" ON public.vireek_contracts
  FOR ALL TO authenticated
  USING (public.is_vireek_staff((SELECT auth.uid())))
  WITH CHECK (public.is_vireek_staff((SELECT auth.uid())));

-- Versions: staff can read. Nobody inserts directly; vireek_contract_add_version() (SECURITY DEFINER) does.
DROP POLICY IF EXISTS "staff_read_vireek_contract_versions" ON public.vireek_contract_versions;
CREATE POLICY "staff_read_vireek_contract_versions" ON public.vireek_contract_versions
  FOR SELECT TO authenticated
  USING (public.is_vireek_staff((SELECT auth.uid())));

DROP POLICY IF EXISTS "staff_manage_vireek_contract_links" ON public.vireek_contract_commitment_links;
CREATE POLICY "staff_manage_vireek_contract_links" ON public.vireek_contract_commitment_links
  FOR ALL TO authenticated
  USING (public.is_vireek_staff((SELECT auth.uid())))
  WITH CHECK (public.is_vireek_staff((SELECT auth.uid())));

-- Reminder log: RLS on, no policy, no grant. Only the service-role functions below touch it.

REVOKE ALL ON public.vireek_contracts, public.vireek_contract_versions,
              public.vireek_contract_commitment_links, public.vireek_contract_reminder_log FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.vireek_contracts TO authenticated;
GRANT SELECT ON public.vireek_contract_versions TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.vireek_contract_commitment_links TO authenticated;  -- a wrong link may be removed; the audit row stays

-- 9. List view ---------------------------------------------------------------------------------------------------------
CREATE OR REPLACE VIEW public.vireek_contract_overview_v
WITH (security_invoker = true) AS
SELECT c.id, c.contract_type, c.title, c.customer_name, c.customer_account_id, c.vireek_party, c.parent_contract_id,
       c.status, c.effective_on, c.term_end_on, c.auto_renew, c.renewal_term_months, c.notice_days, c.reminder_lead_days,
       c.terminated_on, c.owner, c.notes, c.updated_at,
       lv.version_no       AS latest_version_no,
       lv.signed_on        AS latest_signed_on,
       coalesce(vc.n, 0)   AS version_count,
       coalesce(lc.n, 0)   AS link_count,
       public.vireek_contract_state(c.status, c.auto_renew, c.term_end_on, c.notice_days, c.reminder_lead_days,
                                    (now() AT TIME ZONE 'utc')::date) AS state,
       public.vireek_contract_deadline(c.status, c.auto_renew, c.term_end_on, c.notice_days) AS deadline_on
FROM public.vireek_contracts c
LEFT JOIN LATERAL (
  SELECT v.version_no, v.signed_on FROM public.vireek_contract_versions v
   WHERE v.contract_id = c.id ORDER BY v.version_no DESC LIMIT 1
) lv ON true
LEFT JOIN LATERAL (SELECT count(*)::integer AS n FROM public.vireek_contract_versions v WHERE v.contract_id = c.id) vc ON true
LEFT JOIN LATERAL (SELECT count(*)::integer AS n FROM public.vireek_contract_commitment_links l WHERE l.contract_id = c.id) lc ON true;

REVOKE ALL ON public.vireek_contract_overview_v FROM anon, authenticated;
GRANT SELECT ON public.vireek_contract_overview_v TO authenticated;

-- 10. Reminders -----------------------------------------------------------------------------------------------------------
-- Rows that need a reminder. Runs as the caller, so RLS still applies (staff see rows, everyone else nothing).
-- Data gaps (no term end, auto-renew without a notice period, stale term) are shown in the staff UI but never e-mailed.
CREATE OR REPLACE FUNCTION public.vireek_contracts_due(
  p_today date DEFAULT ((now() AT TIME ZONE 'utc')::date)
)
RETURNS TABLE (contract_id uuid, kind text, deadline_on date, days_left integer)
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT s.id,
         CASE s.state WHEN 'notice_soon' THEN 'notice_soon' WHEN 'notice_passed' THEN 'notice_passed'
                      WHEN 'expiring_soon' THEN 'expiring_soon' ELSE 'expired' END,
         s.deadline,
         (s.deadline - p_today)
  FROM (
    SELECT c.id,
           public.vireek_contract_state(c.status, c.auto_renew, c.term_end_on, c.notice_days, c.reminder_lead_days, p_today) AS state,
           public.vireek_contract_deadline(c.status, c.auto_renew, c.term_end_on, c.notice_days) AS deadline
      FROM public.vireek_contracts c
  ) s
  WHERE s.state IN ('notice_soon', 'notice_passed', 'expiring_soon', 'expired')
  ORDER BY s.deadline, s.id;
$$;

REVOKE ALL ON FUNCTION public.vireek_contracts_due(date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.vireek_contracts_due(date) TO authenticated, service_role;

-- Atomic claim: inserts one log row per (contract, kind, deadline) and returns only the NEW ones, so a retry or a
-- double trigger can never send the same reminder twice. Service role only.
CREATE OR REPLACE FUNCTION public.vireek_contract_claim_reminders(
  p_today date DEFAULT ((now() AT TIME ZONE 'utc')::date)
)
RETURNS TABLE (log_id uuid, contract_id uuid, kind text, deadline_on date, days_left integer,
               contract_type text, title text, customer_name text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  RETURN QUERY
  WITH due AS (
    SELECT d.contract_id, d.kind, d.deadline_on, d.days_left FROM public.vireek_contracts_due(p_today) d
  ), claimed AS (
    INSERT INTO public.vireek_contract_reminder_log (contract_id, kind, deadline_on)
    SELECT due.contract_id, due.kind, due.deadline_on FROM due
    ON CONFLICT ON CONSTRAINT vireek_contract_reminder_log_uniq DO NOTHING
    RETURNING id, vireek_contract_reminder_log.contract_id, vireek_contract_reminder_log.kind, vireek_contract_reminder_log.deadline_on
  )
  SELECT cl.id, cl.contract_id, cl.kind, cl.deadline_on, (cl.deadline_on - p_today),
         c.contract_type, c.title, c.customer_name
    FROM claimed cl
    JOIN public.vireek_contracts c ON c.id = cl.contract_id
   ORDER BY cl.deadline_on, cl.id;
END;
$$;

-- If nothing could be delivered, the job gives the claim back so the next run retries.
CREATE OR REPLACE FUNCTION public.vireek_contract_release_reminders(p_ids uuid[])
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_n integer;
BEGIN
  DELETE FROM public.vireek_contract_reminder_log WHERE id = ANY (p_ids);
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n;
END;
$$;

REVOKE ALL ON FUNCTION public.vireek_contract_claim_reminders(date) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.vireek_contract_release_reminders(uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.vireek_contract_claim_reminders(date) TO service_role;
GRANT EXECUTE ON FUNCTION public.vireek_contract_release_reminders(uuid[]) TO service_role;

-- 11. Private bucket + staff-only object policies -----------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('vireek-contracts', 'vireek-contracts', false, 26214400, ARRAY['application/pdf'])
ON CONFLICT (id) DO UPDATE
  SET file_size_limit = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types,
      public = false;

DROP POLICY IF EXISTS "staff_read_vireek_contract_files" ON storage.objects;
CREATE POLICY "staff_read_vireek_contract_files" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'vireek-contracts' AND public.is_vireek_staff((SELECT auth.uid())));

-- Upload only into <existing contract id>/<uuid>.pdf. No UPDATE policy: a stored file can never be overwritten.
DROP POLICY IF EXISTS "vireek_contract_files_insert" ON storage.objects;
CREATE POLICY "vireek_contract_files_insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'vireek-contracts'
    AND public.is_vireek_staff((SELECT auth.uid()))
    AND name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.pdf$'
    AND EXISTS (SELECT 1 FROM public.vireek_contracts c WHERE c.id::text = (storage.foldername(name))[1])
  );

-- Delete only an upload no version points at (cleanup after a failed registration). Registered files are permanent.
DROP POLICY IF EXISTS "vireek_contract_files_delete_unreferenced" ON storage.objects;
CREATE POLICY "vireek_contract_files_delete_unreferenced" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'vireek-contracts'
    AND public.is_vireek_staff((SELECT auth.uid()))
    AND NOT EXISTS (SELECT 1 FROM public.vireek_contract_versions v WHERE v.storage_path = name)
  );

-- 12. Registering an uploaded PDF as the next version --------------------------------------------------------------------
-- Idempotent: the same file (sha256) for the same contract returns the existing version instead of a duplicate.
-- The contract row is locked, so two concurrent uploads get distinct, gap-free version numbers.
CREATE OR REPLACE FUNCTION public.vireek_contract_add_version(
  p_contract_id  uuid,
  p_storage_path text,
  p_file_name    text,
  p_size_bytes   bigint,
  p_sha256       text,
  p_signed_on    date,
  p_label        text DEFAULT NULL,
  p_note         text DEFAULT NULL
)
RETURNS public.vireek_contract_versions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_existing public.vireek_contract_versions;
  v_row      public.vireek_contract_versions;
  v_size     bigint;
  v_found    boolean;
  v_next     integer;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_vireek_staff(auth.uid()) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  PERFORM 1 FROM public.vireek_contracts WHERE id = p_contract_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'contract not found' USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_existing FROM public.vireek_contract_versions
   WHERE contract_id = p_contract_id AND sha256 = lower(p_sha256);
  IF FOUND THEN
    RETURN v_existing;
  END IF;

  IF p_storage_path IS NULL OR p_storage_path NOT LIKE p_contract_id::text || '/%' THEN
    RAISE EXCEPTION 'storage path does not belong to this contract' USING ERRCODE = '23514';
  END IF;

  SELECT true, nullif(o.metadata ->> 'size', '')::bigint INTO v_found, v_size
    FROM storage.objects o
   WHERE o.bucket_id = 'vireek-contracts' AND o.name = p_storage_path;
  IF v_found IS NOT TRUE THEN
    RAISE EXCEPTION 'uploaded file not found in storage' USING ERRCODE = 'P0002';
  END IF;
  IF v_size IS NOT NULL AND v_size <> p_size_bytes THEN
    RAISE EXCEPTION 'size does not match the uploaded file' USING ERRCODE = '23514';
  END IF;

  SELECT coalesce(max(version_no), 0) + 1 INTO v_next FROM public.vireek_contract_versions WHERE contract_id = p_contract_id;

  INSERT INTO public.vireek_contract_versions
    (contract_id, version_no, version_label, change_note, signed_on, storage_path, file_name, size_bytes, sha256)
  VALUES
    (p_contract_id, v_next, nullif(btrim(p_label), ''), nullif(btrim(p_note), ''), p_signed_on, p_storage_path,
     btrim(p_file_name), p_size_bytes, lower(p_sha256))
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.vireek_contract_add_version(uuid, text, text, bigint, text, date, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.vireek_contract_add_version(uuid, text, text, bigint, text, date, text, text) TO authenticated;
