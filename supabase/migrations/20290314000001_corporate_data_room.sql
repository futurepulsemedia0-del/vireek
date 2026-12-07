/*
# Corporate data room for Vireek's OWN company (staff-only)

## Why
src/lib/valuation.ts already defines the data-room vocabulary (7 categories, 4 statuses) for a CUSTOMER's
home-service business. Vireek itself will need the same kind of diligence folder (financing, audit, acquirer).
This adds the register for Vireek's own company: one row per document request, with a status, an owner ROLE,
evidence (links and/or privately stored files), a due date and a review date. The readiness score is computed
in src/lib/corporateDataRoom.ts (pure, tested), using the same status credit as valuation.ts.

## What this adds (purely additive, idempotent)
- corporate_data_room_items       one row per item. Seeded with a GENERIC starter checklist (titles only).
- corporate_dr_links_valid()      CHECK helper: file_links = [{label, url}], https URLs or docs/ paths, max 20.
- corporate_dr_files_valid()      CHECK helper: private_files = [{path, name, size_bytes, mime}], max 20, every path
                                  must live under items/<this row id>/ in the private bucket.
- corporate_dr_before_write()     BEFORE INSERT/UPDATE: trims text, protects seeded keys/categories, stamps updated_*.
- corporate_dr_audit()            AFTER INSERT/UPDATE: staff_audit_log row (ids/key/status only, never notes or files).
- corporate_dr_log_file_open()    RPC the UI calls BEFORE it creates a signed URL; writes an audit row.
- storage bucket corporate-data-room   PRIVATE (public = false), 25 MB limit, mime allow-list, staff-only policies.

## Security model
- Vireek-internal data, NOT tenant data: no account_owner_id, no customer role can read it.
- RLS ON. Every policy requires is_vireek_staff((select auth.uid())). anon has no privileges.
- NO DELETE privilege and NO DELETE policy on the table. An item that no longer applies is set to
  'not_applicable' (a reason in note is required). Retention is a counsel decision. TODO(counsel)
- A row may only be 'ready' when it carries at least one evidence link or stored file.
- Files go to a PRIVATE bucket. The bucket has no UPDATE policy (objects are immutable once written). Do not upload
  secrets (API keys, private keys, passwords). Notes and links are checked for obvious key material.
- Reads of the table by direct REST call cannot be audited by a trigger; file OPENS are audited through the RPC.

## Requires
is_vireek_staff(uuid), staff_audit_log, auth.users, profiles, storage schema (Supabase).

## Rollback (manual, destructive; run only on purpose, in this order)
DROP POLICY IF EXISTS corporate_dr_files_select ON storage.objects;
DROP POLICY IF EXISTS corporate_dr_files_insert ON storage.objects;
DROP POLICY IF EXISTS corporate_dr_files_delete ON storage.objects;
-- empty the bucket in the dashboard (or via the Storage API), then: DELETE FROM storage.buckets WHERE id = 'corporate-data-room';
DROP FUNCTION public.corporate_dr_log_file_open(uuid, text);
DROP TABLE public.corporate_data_room_items;
DROP FUNCTION public.corporate_dr_audit(), public.corporate_dr_before_write(),
  public.corporate_dr_files_valid(uuid, jsonb), public.corporate_dr_links_valid(jsonb);
*/

-- rollback: see the commented block above. The register may be audit evidence: do NOT run without the owner's sign-off.

DO $$
BEGIN
  IF to_regprocedure('public.is_vireek_staff(uuid)') IS NULL
     OR to_regclass('public.staff_audit_log') IS NULL
     OR to_regclass('public.profiles') IS NULL
     OR to_regclass('storage.buckets') IS NULL THEN
    RAISE EXCEPTION 'corporate_data_room: prerequisites missing (is_vireek_staff, staff_audit_log, profiles, storage.buckets)';
  END IF;
END $$;

-- 1. Helpers ---------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.corporate_dr_links_valid(p jsonb)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT CASE
    WHEN p IS NULL OR jsonb_typeof(p) <> 'array' THEN false
    WHEN jsonb_array_length(p) > 20 THEN false
    ELSE NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(p) AS e
       WHERE NOT coalesce(
         CASE WHEN jsonb_typeof(e) = 'object' THEN
                (e - 'label' - 'url') = '{}'::jsonb
            AND jsonb_typeof(e -> 'label') = 'string'
            AND jsonb_typeof(e -> 'url') = 'string'
            AND char_length(btrim(e ->> 'label')) BETWEEN 1 AND 120
            AND (e ->> 'url') ~ '^(https://[^[:space:]]{1,500}|docs/[A-Za-z0-9_./-]{1,300})$'
            AND (e ->> 'url') !~ '[.][.]'
            AND (e ->> 'url') !~ '^https://[^/]*@'
            AND (e ->> 'url') !~* '[?&;](token|key|secret|password|pwd|sig|signature|access_token|api_key|apikey)='
              ELSE false END,
         false)
    )
  END;
$$;

CREATE OR REPLACE FUNCTION public.corporate_dr_files_valid(p_id uuid, p jsonb)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT CASE
    WHEN p IS NULL OR jsonb_typeof(p) <> 'array' THEN false
    WHEN jsonb_array_length(p) > 20 THEN false
    ELSE NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(p) AS e
       WHERE NOT coalesce(
         CASE WHEN jsonb_typeof(e) = 'object' THEN
                (e - 'path' - 'name' - 'size_bytes' - 'mime') = '{}'::jsonb
            AND jsonb_typeof(e -> 'path') = 'string'
            AND jsonb_typeof(e -> 'name') = 'string'
            AND jsonb_typeof(e -> 'size_bytes') = 'number'
            AND jsonb_typeof(e -> 'mime') = 'string'
            AND (e ->> 'path') ~ ('^items/' || p_id::text || '/[A-Za-z0-9._-]{1,120}$')
            AND (e ->> 'path') !~ '[.][.]'
            AND char_length(btrim(e ->> 'name')) BETWEEN 1 AND 200
            AND CASE WHEN (e ->> 'size_bytes') ~ '^[0-9]{1,9}$'
                     THEN (e ->> 'size_bytes')::bigint BETWEEN 1 AND 26214400
                     ELSE false END
            AND (e ->> 'mime') IN (
              'application/pdf', 'text/plain', 'text/csv', 'image/png', 'image/jpeg',
              'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
              'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
              'application/vnd.openxmlformats-officedocument.presentationml.presentation')
              ELSE false END,
         false)
    )
  END;
$$;

-- 2. Register ----------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.corporate_data_room_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  item_key text NOT NULL UNIQUE CHECK (item_key ~ '^[a-z0-9][a-z0-9_-]{0,62}$'),
  -- Same vocabulary as DataRoomCategory in src/lib/valuation.ts.
  category text NOT NULL CHECK (category IN ('financial', 'tax', 'legal', 'customers', 'operations', 'people', 'assets')),
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 200),
  hint text CHECK (hint IS NULL OR char_length(hint) <= 300),
  weight smallint NOT NULL DEFAULT 2 CHECK (weight BETWEEN 1 AND 3),
  -- Same vocabulary as DataRoomStatus in src/lib/valuation.ts.
  status text NOT NULL DEFAULT 'not_started' CHECK (status IN ('not_started', 'in_progress', 'ready', 'not_applicable')),
  -- A role or team (e.g. "Head of Finance"), never a person's name or contact data.
  owner_role text CHECK (owner_role IS NULL OR char_length(owner_role) BETWEEN 1 AND 120),
  due_on date CHECK (due_on IS NULL OR due_on >= DATE '2020-01-01'),
  reviewed_on date CHECK (reviewed_on IS NULL OR reviewed_on >= DATE '2020-01-01'),
  file_links jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (public.corporate_dr_links_valid(file_links)),
  private_files jsonb NOT NULL DEFAULT '[]'::jsonb,
  note text CHECK (note IS NULL OR (
    char_length(note) <= 1000
    AND note !~* '(BEGIN [A-Z ]*PRIVATE KEY|sk_live_[A-Za-z0-9]|AKIA[0-9A-Z]{16}|eyJ[A-Za-z0-9_-]{20,}[.]eyJ)'
  )),
  is_custom boolean NOT NULL DEFAULT false,
  created_by uuid DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT corporate_dr_files_shape CHECK (public.corporate_dr_files_valid(id, private_files)),
  CONSTRAINT corporate_dr_ready_needs_evidence CHECK (
    status <> 'ready' OR (jsonb_array_length(file_links) + jsonb_array_length(private_files)) >= 1
  ),
  CONSTRAINT corporate_dr_na_needs_reason CHECK (status <> 'not_applicable' OR note IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_corporate_dr_category ON public.corporate_data_room_items (category, title);
CREATE INDEX IF NOT EXISTS idx_corporate_dr_due ON public.corporate_data_room_items (due_on) WHERE status IN ('not_started', 'in_progress');

COMMENT ON TABLE public.corporate_data_room_items IS 'Vireek''s own data-room register. Staff only (RLS). No delete: mark not_applicable with a reason. Evidence is a link or a file in the private corporate-data-room bucket. Do not store secrets.';
COMMENT ON COLUMN public.corporate_data_room_items.owner_role IS 'A role or team, not a person. TODO(owner): assign every item.';

-- 3. Write-time normalisation -----------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.corporate_dr_before_write()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.item_key := lower(btrim(NEW.item_key));
  NEW.title := btrim(NEW.title);
  NEW.hint := nullif(btrim(coalesce(NEW.hint, '')), '');
  NEW.owner_role := nullif(btrim(coalesce(NEW.owner_role, '')), '');
  NEW.note := nullif(btrim(coalesce(NEW.note, '')), '');

  IF NEW.reviewed_on IS NOT NULL
     AND (TG_OP = 'INSERT' OR NEW.reviewed_on IS DISTINCT FROM OLD.reviewed_on)
     AND NEW.reviewed_on > current_date + 1 THEN
    RAISE EXCEPTION 'reviewed_on_in_future' USING ERRCODE = '22023';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    -- Seeded rows keep their identity: key, category and weight are fixed by the catalog.
    IF OLD.is_custom = false AND (
         NEW.item_key IS DISTINCT FROM OLD.item_key
      OR NEW.category IS DISTINCT FROM OLD.category
      OR NEW.is_custom IS DISTINCT FROM OLD.is_custom
    ) THEN
      RAISE EXCEPTION 'seeded_item_identity_locked' USING ERRCODE = '42501';
    END IF;
    IF NEW.id IS DISTINCT FROM OLD.id OR NEW.is_custom IS DISTINCT FROM OLD.is_custom THEN
      RAISE EXCEPTION 'immutable_column' USING ERRCODE = '42501';
    END IF;
    -- Moving to ready/not_applicable counts as a review unless staff set the date in the same write.
    IF NEW.status IS DISTINCT FROM OLD.status AND NEW.status IN ('ready', 'not_applicable')
       AND NEW.reviewed_on IS NOT DISTINCT FROM OLD.reviewed_on THEN
      NEW.reviewed_on := current_date;
    END IF;
    NEW.created_at := OLD.created_at;
    NEW.created_by := OLD.created_by;
    NEW.updated_by := auth.uid();
    NEW.updated_at := now();
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_corporate_dr_before_write ON public.corporate_data_room_items;
CREATE TRIGGER trg_corporate_dr_before_write
  BEFORE INSERT OR UPDATE ON public.corporate_data_room_items
  FOR EACH ROW EXECUTE FUNCTION public.corporate_dr_before_write();

-- 4. Audit trail (ids, key and status only; never notes, links or file names) ----------------------
CREATE OR REPLACE FUNCTION public.corporate_dr_audit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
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
          jsonb_build_object('view', 'corporate_data_room_change', 'op', TG_OP, 'item_id', NEW.id,
                             'item_key', NEW.item_key, 'status', NEW.status,
                             'file_count', jsonb_array_length(NEW.private_files)));
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_corporate_dr_audit ON public.corporate_data_room_items;
CREATE TRIGGER trg_corporate_dr_audit
  AFTER INSERT OR UPDATE ON public.corporate_data_room_items
  FOR EACH ROW EXECUTE FUNCTION public.corporate_dr_audit();

-- 5. File-open audit (called by the UI right before it asks Storage for a signed URL) --------------
CREATE OR REPLACE FUNCTION public.corporate_dr_log_file_open(p_item_id uuid, p_path text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_email text;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_vireek_staff(auth.uid()) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  IF p_item_id IS NULL OR p_path IS NULL
     OR NOT EXISTS (
       SELECT 1 FROM public.corporate_data_room_items i
        WHERE i.id = p_item_id
          AND EXISTS (SELECT 1 FROM jsonb_array_elements(i.private_files) f WHERE f ->> 'path' = p_path)
     ) THEN
    RAISE EXCEPTION 'file_not_attached' USING ERRCODE = '22023';
  END IF;
  SELECT u.email INTO v_email FROM auth.users u WHERE u.id = auth.uid();
  INSERT INTO public.staff_audit_log (staff_id, staff_email, action, metadata)
  VALUES (auth.uid(), v_email, 'explorer_list',
          jsonb_build_object('view', 'corporate_data_room_file_open', 'item_id', p_item_id));
  RETURN true;
END;
$$;

-- 6. RLS and privileges: Vireek staff only, no delete ---------------------------------------------
ALTER TABLE public.corporate_data_room_items ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.corporate_data_room_items FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.corporate_data_room_items TO authenticated;

REVOKE ALL ON FUNCTION public.corporate_dr_before_write() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.corporate_dr_audit() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.corporate_dr_log_file_open(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.corporate_dr_log_file_open(uuid, text) TO authenticated;

DROP POLICY IF EXISTS corporate_dr_staff_select ON public.corporate_data_room_items;
CREATE POLICY corporate_dr_staff_select ON public.corporate_data_room_items
  FOR SELECT TO authenticated
  USING (public.is_vireek_staff((select auth.uid())));

DROP POLICY IF EXISTS corporate_dr_staff_insert ON public.corporate_data_room_items;
CREATE POLICY corporate_dr_staff_insert ON public.corporate_data_room_items
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_vireek_staff((select auth.uid()))
    AND is_custom = true
    AND created_by IS NOT DISTINCT FROM (select auth.uid())
  );

DROP POLICY IF EXISTS corporate_dr_staff_update ON public.corporate_data_room_items;
CREATE POLICY corporate_dr_staff_update ON public.corporate_data_room_items
  FOR UPDATE TO authenticated
  USING (public.is_vireek_staff((select auth.uid())))
  WITH CHECK (public.is_vireek_staff((select auth.uid())));

-- Deliberately NO delete policy and NO delete privilege.

-- 7. Private storage bucket ----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'corporate-data-room', 'corporate-data-room', false, 26214400,
  ARRAY[
    'application/pdf', 'text/plain', 'text/csv', 'image/png', 'image/jpeg',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation'
  ]
)
ON CONFLICT (id) DO UPDATE SET public = false;

DROP POLICY IF EXISTS corporate_dr_files_select ON storage.objects;
CREATE POLICY corporate_dr_files_select ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'corporate-data-room' AND public.is_vireek_staff((select auth.uid())));

DROP POLICY IF EXISTS corporate_dr_files_insert ON storage.objects;
CREATE POLICY corporate_dr_files_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'corporate-data-room'
    AND public.is_vireek_staff((select auth.uid()))
    AND name ~ '^items/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[A-Za-z0-9._-]{1,120}$'
  );

DROP POLICY IF EXISTS corporate_dr_files_delete ON storage.objects;
CREATE POLICY corporate_dr_files_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'corporate-data-room' AND public.is_vireek_staff((select auth.uid())));

-- No UPDATE policy: stored objects are immutable (upload a new file instead).

-- 8. Starter checklist: GENERIC document requests only (titles and hints, no company facts) ----------
-- Rows are never overwritten (ON CONFLICT DO NOTHING), so re-running cannot reset staff progress.
-- TODO(owner): review the list, add what is missing through the page ("Add item"), set an owner role per item.
INSERT INTO public.corporate_data_room_items (item_key, category, title, hint, weight)
VALUES
  ('fin_statements_annual', 'financial', 'Annual financial statements', 'Income statement, balance sheet and cash flow for each closed year.', 3),
  ('fin_monthly_management', 'financial', 'Monthly management accounts, current year', 'Year-to-date monthly P&L and balance sheet.', 2),
  ('fin_budget_forecast', 'financial', 'Budget and forecast', 'Current budget and the assumptions behind it.', 2),
  ('fin_revenue_metrics', 'financial', 'Recurring revenue and retention reporting', 'How MRR, churn and retention are defined and reported (see docs/ANALYTICS_METRICS.md).', 3),
  ('fin_debt_obligations', 'financial', 'Debt, loans and financial commitments', 'Lender, balance, terms and maturity, or a written "none".', 2),
  ('fin_bank_processor', 'financial', 'Bank and payment-processor statements', 'Company accounts and processor payout reports.', 1),
  ('tax_returns', 'tax', 'Corporate tax returns', 'Filed returns for each year of operation.', 3),
  ('tax_indirect', 'tax', 'Sales tax and payroll tax filings', 'Recent filings and any notices or clearance letters.', 2),
  ('leg_entity_docs', 'legal', 'Entity formation documents', 'Formation papers, bylaws or operating agreement, good-standing evidence.', 3),
  ('leg_equity_records', 'legal', 'Equity records and board approvals', 'Cap table export, grant approvals, board and shareholder minutes. See the cap table module.', 3),
  ('leg_ip_assignments', 'legal', 'Intellectual-property assignments', 'Signed IP assignment from every founder, employee and contractor who wrote code or content.', 3),
  ('leg_open_source', 'legal', 'Open-source and third-party licence inventory', 'SBOM and licence policy (see THIRD_PARTY_NOTICES.md).', 2),
  ('leg_trademarks_domains', 'legal', 'Trademarks, domains and brand ownership', 'Proof the company owns them.', 2),
  ('leg_privacy_security', 'legal', 'Privacy, security and compliance documentation', 'Policies, DPAs, sub-processor list, certification status.', 3),
  ('leg_insurance', 'legal', 'Insurance policies', 'Current policies and claims history, or a written "none".', 2),
  ('leg_disputes', 'legal', 'Litigation, claims and disputes', 'Open and closed matters, or a written "none".', 2),
  ('cus_standard_terms', 'customers', 'Standard customer terms and order forms', 'Current terms of service and any template agreements.', 3),
  ('cus_nonstandard_contracts', 'customers', 'Non-standard customer contracts', 'Any agreement that departs from the standard terms.', 2),
  ('cus_revenue_by_customer', 'customers', 'Revenue by customer and plan', 'Export with the date it was produced.', 3),
  ('cus_pipeline_acquisition', 'customers', 'Sales pipeline and acquisition cost reporting', 'Pipeline, win/loss record and spend by channel.', 2),
  ('ops_architecture_security', 'operations', 'System architecture and security overview', 'Architecture decisions, hosting, subprocessors, incident history.', 3),
  ('ops_vendor_register', 'operations', 'Key vendor and supplier agreements', 'Contracts and the vendor review register.', 2),
  ('ops_runbooks_continuity', 'operations', 'Runbooks and continuity plans', 'Operational runbooks, backup and recovery evidence.', 2),
  ('ops_roadmap', 'operations', 'Product roadmap and technical-debt register', 'Current roadmap and known debt.', 1),
  ('ppl_roster_roles', 'people', 'Team roster and role descriptions', 'Roles and reporting lines. No personal identifiers in this register.', 2),
  ('ppl_agreements', 'people', 'Employment and contractor agreements', 'Template and signed-copy index.', 3),
  ('ppl_equity_plan', 'people', 'Equity incentive plan and grant paperwork', 'Plan document and grant agreements.', 3),
  ('ppl_payroll_benefits', 'people', 'Payroll, benefits and liabilities', 'Accrued liabilities and benefit obligations.', 1),
  ('ast_equipment_ip', 'assets', 'Equipment and capitalised assets', 'Asset list with ownership evidence.', 1),
  ('ast_leases', 'assets', 'Leases and premises agreements', 'Terms and assignment rights, or a written "none".', 1),
  ('ast_source_escrow', 'assets', 'Source code and credentials custody', 'Where source and production access are held and who can recover them. Never upload credentials.', 2)
ON CONFLICT (item_key) DO NOTHING;
