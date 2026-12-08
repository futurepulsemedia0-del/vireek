/*
# Contributor agreements checklist (Vireek staff only)

## Why
docs/legal/templates/ip-assignment.md is the template for the invention/IP assignment and confidentiality agreement
that contractors and employees sign. This is the checklist that shows, per person, whether it was signed, when, and
where the signed document is kept. It stores a LINK to the signed document, never the document.

## What this adds (purely additive, idempotent)
- contributor_agreement_link_valid()   CHECK helper: https URL only, no credentials, no whitespace.
- contributor_agreements               one row per person/engagement: person_name, role_title, engagement_type, status,
                                       signed_on, doc_link, template_version.
- contributor_agreements_before_write()  BEFORE INSERT/UPDATE: trims text, rejects a future signing date, keeps
                                       created_at/created_by immutable, stamps updated_at/updated_by.
- contributor_agreements_audit()       AFTER INSERT/UPDATE: staff_audit_log row (ids and status only: never names or links).
- contributor_agreement_status_v       security_invoker view for the checklist (no link, no notes).

## Security model
- Vireek-internal HR/legal data, NOT tenant data. No customer role can read it. Every policy requires
  is_vireek_staff((select auth.uid())); anon has no privileges.
- NO DELETE privilege and NO DELETE policy: rows are superseded, never deleted, so the history survives. Retention and
  erasure of personal data in this table are counsel decisions. TODO(counsel)
- person_name is personal data. Keep it to the name as written in the agreement. No contact data, no ID numbers, no
  agreement text, no secrets. The link is a pointer to wherever the signed copy is kept (TODO(owner): where).
- A row can be 'signed' only with a signing date and a link. 'pending' has neither. The register proves nothing about the
  agreement itself: a person must still check the signed document. [VERIFY]
- This is a checklist, not legal advice and not a statement that any agreement is valid or enforceable. TODO(counsel)

## Requires
is_vireek_staff(uuid), staff_audit_log, auth.users.

## Rollback (manual, destructive; run only on purpose, in this order). The table may be legal evidence: counsel first. [COUNSEL]
DROP VIEW public.contributor_agreement_status_v;
DROP TABLE public.contributor_agreements;
DROP FUNCTION public.contributor_agreements_audit(), public.contributor_agreements_before_write(),
  public.contributor_agreement_link_valid(text);
*/

-- rollback: see the commented block above. Do NOT run without counsel's sign-off. [COUNSEL]

DO $$
BEGIN
  IF to_regprocedure('public.is_vireek_staff(uuid)') IS NULL
     OR to_regclass('public.staff_audit_log') IS NULL THEN
    RAISE EXCEPTION 'contributor_agreements: prerequisites missing (is_vireek_staff, staff_audit_log)';
  END IF;
END $$;

-- 1. Link helper -----------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.contributor_agreement_link_valid(p text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT p IS NOT NULL
     AND p ~ '^https://[^[:space:]/@]+(/[^[:space:]]*)?$'
     AND char_length(p) <= 500;
$$;

-- 2. Checklist ---------------------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.contributor_agreements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- The name as written in the agreement. Personal data: staff only.
  person_name text NOT NULL CHECK (char_length(person_name) BETWEEN 1 AND 200),
  -- Optional link to an account, when the person has one. The row must outlive the account.
  person_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  role_title text NOT NULL CHECK (char_length(role_title) BETWEEN 1 AND 120),
  engagement_type text NOT NULL CHECK (engagement_type IN ('employee', 'contractor', 'other')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'signed', 'superseded')),
  signed_on date CHECK (signed_on IS NULL OR signed_on >= DATE '2000-01-01'),
  -- Where the signed copy is kept. A pointer, never the document.
  doc_link text CHECK (doc_link IS NULL OR public.contributor_agreement_link_valid(doc_link)),
  -- Which version of docs/legal/templates/ip-assignment.md was used (commit or version tag). Optional.
  template_version text CHECK (template_version IS NULL OR char_length(template_version) BETWEEN 1 AND 80),
  created_by uuid DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT contributor_agreements_signed_complete CHECK (
    status <> 'signed' OR (signed_on IS NOT NULL AND doc_link IS NOT NULL)
  ),
  CONSTRAINT contributor_agreements_pending_empty CHECK (
    status <> 'pending' OR (signed_on IS NULL AND doc_link IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_contributor_agreements_status
  ON public.contributor_agreements (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_contributor_agreements_user
  ON public.contributor_agreements (person_user_id) WHERE person_user_id IS NOT NULL;

COMMENT ON TABLE public.contributor_agreements IS 'Staff checklist of signed IP assignment / confidentiality agreements. Staff only (RLS). No delete: supersede instead. Link to the signed copy, never the document. Not legal advice.';
COMMENT ON COLUMN public.contributor_agreements.doc_link IS 'https URL of the signed copy (no credentials). The agreement itself is never stored here.';

-- 3. Write-time normalisation -----------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.contributor_agreements_before_write()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.person_name := btrim(NEW.person_name);
  NEW.role_title := btrim(NEW.role_title);
  NEW.doc_link := nullif(btrim(coalesce(NEW.doc_link, '')), '');
  NEW.template_version := nullif(btrim(coalesce(NEW.template_version, '')), '');

  IF NEW.signed_on IS NOT NULL
     AND (TG_OP = 'INSERT' OR NEW.signed_on IS DISTINCT FROM OLD.signed_on)
     AND NEW.signed_on > current_date + 1 THEN
    RAISE EXCEPTION 'signed_on_in_future' USING ERRCODE = '22023';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    -- A superseded row is history: it cannot be reopened.
    IF OLD.status = 'superseded' AND NEW.status <> 'superseded' THEN
      RAISE EXCEPTION 'superseded_is_final' USING ERRCODE = '22023';
    END IF;
    NEW.created_at := OLD.created_at;
    NEW.created_by := OLD.created_by;
    NEW.updated_by := auth.uid();
    NEW.updated_at := now();
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_contributor_agreements_before_write ON public.contributor_agreements;
CREATE TRIGGER trg_contributor_agreements_before_write
  BEFORE INSERT OR UPDATE ON public.contributor_agreements
  FOR EACH ROW EXECUTE FUNCTION public.contributor_agreements_before_write();

-- 4. Audit trail (ids and status only; never names or links) -------------------------------------------------------
CREATE OR REPLACE FUNCTION public.contributor_agreements_audit()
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
          jsonb_build_object('view', 'contributor_agreement_change', 'op', TG_OP, 'agreement_id', NEW.id,
                             'status', NEW.status, 'engagement_type', NEW.engagement_type));
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_contributor_agreements_audit ON public.contributor_agreements;
CREATE TRIGGER trg_contributor_agreements_audit
  AFTER INSERT OR UPDATE ON public.contributor_agreements
  FOR EACH ROW EXECUTE FUNCTION public.contributor_agreements_audit();

-- 5. Checklist view (no link) -----------------------------------------------------------------------------------------
CREATE OR REPLACE VIEW public.contributor_agreement_status_v
WITH (security_invoker = true) AS
SELECT
  a.id,
  a.person_name,
  a.role_title,
  a.engagement_type,
  a.status,
  a.signed_on,
  (a.doc_link IS NOT NULL) AS has_document_link,
  a.template_version
FROM public.contributor_agreements a;

COMMENT ON VIEW public.contributor_agreement_status_v IS 'Checklist view: who signed and when. security_invoker: staff only through the table RLS.';

-- 6. RLS and privileges: Vireek staff only, no delete -----------------------------------------------------------------
ALTER TABLE public.contributor_agreements ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.contributor_agreements FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.contributor_agreement_status_v FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.contributor_agreements TO authenticated;
GRANT SELECT ON public.contributor_agreement_status_v TO authenticated;

REVOKE ALL ON FUNCTION public.contributor_agreements_before_write() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.contributor_agreements_audit() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.contributor_agreement_link_valid(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.contributor_agreement_link_valid(text) TO authenticated, service_role;

DROP POLICY IF EXISTS contributor_agreements_staff_select ON public.contributor_agreements;
CREATE POLICY contributor_agreements_staff_select ON public.contributor_agreements
  FOR SELECT TO authenticated
  USING (public.is_vireek_staff((select auth.uid())));

DROP POLICY IF EXISTS contributor_agreements_staff_insert ON public.contributor_agreements;
CREATE POLICY contributor_agreements_staff_insert ON public.contributor_agreements
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_vireek_staff((select auth.uid()))
    AND created_by IS NOT DISTINCT FROM (select auth.uid())
  );

DROP POLICY IF EXISTS contributor_agreements_staff_update ON public.contributor_agreements;
CREATE POLICY contributor_agreements_staff_update ON public.contributor_agreements
  FOR UPDATE TO authenticated
  USING (public.is_vireek_staff((select auth.uid())))
  WITH CHECK (public.is_vireek_staff((select auth.uid())));

-- Deliberately NO delete policy and NO delete privilege.
