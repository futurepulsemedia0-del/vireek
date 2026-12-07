/*
# Customer reference program (staff-only)

## Why
Marketing and sales need one record of which customers agreed to be used as a reference (logo, quote, case
study, reference call, ...), for what, until when, and who at the customer said yes. The public case-study
provenance rule (src/lib/customerStories.ts: isConsentComplete) already requires a consent date, an evidence
reference and an approver before a story may be shown as "verified"; this table is where that evidence lives.
Program rules: docs/marketing/reference-program.md.

## What this adds (purely additive)
- customer_references          one row per consent request / grant / refusal / revocation for one customer
                               contact. Scope is a controlled list. A "granted" row must carry a consent date,
                               an evidence reference, an approver, at least one scope and an expiry date.
- customer_references_before_write()
                               BEFORE INSERT/UPDATE: trims text, de-duplicates + sorts scopes, requires the
                               account to be a real owner profile, blocks future consent/revocation dates, keeps
                               created_at / created_by immutable, stamps updated_at / updated_by, locks the
                               terms of a granted row, lets a grant end only by revocation, and makes "revoked"
                               final.

## Security model
- Vireek-internal marketing data about customers. It is NOT visible to any tenant account, owner, manager or
  technician. account_owner_id says WHICH customer a row is about; it is never used to grant access to that
  customer.
- RLS is ON. Every policy requires is_vireek_staff((select auth.uid())). anon has no privileges. Non-staff see
  0 rows and every write is rejected (42501).
- created_by must equal the caller on INSERT (WITH CHECK).
- Consent evidence is kept: a row can only be DELETED while its status is requested or declined. Granted and
  revoked rows stay (revoking records the customer's withdrawal; it does not erase the grant).
- account_owner_id is immutable, so evidence cannot be re-pointed to another customer.
- Expiry is time-based and is NOT stored as a status: "expired" is computed at read time
  (src/lib/customerReferences.ts), so no job is needed and nothing can be forgotten.
- Contact name / email are personal data. Keep notes free of personal data (see the program doc).
- ON DELETE CASCADE from profiles: deleting a customer account removes its reference rows, so this table never
  blocks account erasure. Whether consent evidence must outlive the account is a counsel question
  (docs/marketing/reference-program.md).

## Requires
is_vireek_staff(uuid), auth.users, profiles(id, role).

## Rollback (manual, destructive; run only on purpose)
DROP TABLE public.customer_references;
DROP FUNCTION public.customer_references_before_write();
*/

-- rollback: see the commented block above (drop the table, then the trigger function). The rows are consent evidence; export them first unless you are sure nothing is still published on them.

DO $$
BEGIN
  IF to_regprocedure('public.is_vireek_staff(uuid)') IS NULL
     OR to_regclass('public.profiles') IS NULL THEN
    RAISE EXCEPTION 'customer_references: prerequisites missing (is_vireek_staff, profiles)';
  END IF;
END $$;

-- 1. Table ---------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.customer_references (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  -- The name the customer agreed to be shown under (for example the company, or "Maria R., Owner").
  public_name text NOT NULL CHECK (char_length(btrim(public_name)) BETWEEN 1 AND 200),
  contact_name text NOT NULL CHECK (char_length(btrim(contact_name)) BETWEEN 1 AND 120),
  contact_role text NOT NULL CHECK (contact_role IN (
    'owner', 'general_manager', 'operations_lead', 'office_manager', 'finance_lead', 'technician_lead', 'other'
  )),
  contact_email text CHECK (
    contact_email IS NULL
    OR (char_length(contact_email) <= 254 AND contact_email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$')
  ),
  status text NOT NULL DEFAULT 'requested' CHECK (status IN ('requested', 'granted', 'declined', 'revoked')),
  -- What the customer agreed to (or, while "requested", what we asked for). Mirrored in src/lib/customerReferences.ts.
  scopes text[] NOT NULL DEFAULT '{}'::text[],
  consent_on date,
  -- Where the written approval is stored (file path, document id or ticket). Same meaning as StoryProvenance.evidenceRef.
  consent_evidence_ref text CHECK (consent_evidence_ref IS NULL OR char_length(consent_evidence_ref) <= 500),
  -- Name and role of the customer representative who approved. Same meaning as StoryProvenance.approvedBy.
  approved_by text CHECK (approved_by IS NULL OR char_length(approved_by) <= 200),
  expires_on date,
  revoked_on date,
  -- CaseStudy.slug in src/components/sections/CaseStudies.tsx. The database cannot know which slugs exist; the UI offers only known ones.
  case_study_slug text CHECK (case_study_slug IS NULL OR (char_length(case_study_slug) <= 80 AND case_study_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$')),
  notes text CHECK (notes IS NULL OR char_length(notes) <= 2000),
  created_by uuid DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT customer_references_scopes_valid CHECK (
    scopes <@ ARRAY['logo', 'quote', 'case_study', 'video', 'reference_call', 'public_review']::text[]
    AND cardinality(scopes) <= 6
  ),
  -- A grant is only a grant when every part of the evidence is present.
  CONSTRAINT customer_references_granted_complete CHECK (
    status <> 'granted'
    OR (
      consent_on IS NOT NULL
      AND nullif(btrim(coalesce(consent_evidence_ref, '')), '') IS NOT NULL
      AND nullif(btrim(coalesce(approved_by, '')), '') IS NOT NULL
      AND cardinality(scopes) >= 1
      AND expires_on IS NOT NULL
      AND expires_on > consent_on
      AND revoked_on IS NULL
    )
  ),
  CONSTRAINT customer_references_revoked_dated CHECK (status <> 'revoked' OR revoked_on IS NOT NULL),
  CONSTRAINT customer_references_revoked_only CHECK (status = 'revoked' OR revoked_on IS NULL),
  CONSTRAINT customer_references_slug_needs_scope CHECK (case_study_slug IS NULL OR 'case_study' = ANY (scopes))
);

CREATE INDEX IF NOT EXISTS idx_customer_references_account
  ON public.customer_references (account_owner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_customer_references_slug
  ON public.customer_references (case_study_slug, created_at DESC) WHERE case_study_slug IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_customer_references_expiry
  ON public.customer_references (expires_on) WHERE status = 'granted';

COMMENT ON TABLE public.customer_references IS 'Vireek-internal customer reference consent records (scope, evidence, expiry, contact role). Staff only (RLS). Never shown to customers.';

-- 2. Write-time guards --------------------------------------------------------------------------
-- SECURITY DEFINER only so the owner-profile check does not depend on the caller's read access to profiles.
CREATE OR REPLACE FUNCTION public.customer_references_before_write()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  NEW.public_name := btrim(NEW.public_name);
  NEW.contact_name := btrim(NEW.contact_name);
  NEW.contact_email := nullif(lower(btrim(coalesce(NEW.contact_email, ''))), '');
  NEW.consent_evidence_ref := nullif(btrim(coalesce(NEW.consent_evidence_ref, '')), '');
  NEW.approved_by := nullif(btrim(coalesce(NEW.approved_by, '')), '');
  NEW.case_study_slug := nullif(btrim(coalesce(NEW.case_study_slug, '')), '');
  NEW.notes := nullif(btrim(coalesce(NEW.notes, '')), '');
  NEW.scopes := ARRAY(SELECT DISTINCT s FROM unnest(NEW.scopes) AS s ORDER BY s);

  IF TG_OP = 'INSERT' OR NEW.account_owner_id IS DISTINCT FROM OLD.account_owner_id THEN
    IF TG_OP = 'UPDATE' THEN
      RAISE EXCEPTION 'account_immutable' USING ERRCODE = '22023';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = NEW.account_owner_id AND p.role = 'owner') THEN
      RAISE EXCEPTION 'invalid_account' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF (TG_OP = 'INSERT' OR NEW.consent_on IS DISTINCT FROM OLD.consent_on)
     AND NEW.consent_on IS NOT NULL AND NEW.consent_on > current_date + 1 THEN
    RAISE EXCEPTION 'consent_in_future' USING ERRCODE = '22023';
  END IF;
  IF (TG_OP = 'INSERT' OR NEW.revoked_on IS DISTINCT FROM OLD.revoked_on)
     AND NEW.revoked_on IS NOT NULL AND NEW.revoked_on > current_date + 1 THEN
    RAISE EXCEPTION 'revocation_in_future' USING ERRCODE = '22023';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    -- Revocation is final: a new grant is a new row (new evidence), never a flip of the old one.
    IF OLD.status = 'revoked' AND NEW.status <> 'revoked' THEN
      RAISE EXCEPTION 'revoked_is_final' USING ERRCODE = '22023';
    END IF;
    -- A grant can only end by being revoked, never by being quietly turned back into a request or a refusal.
    IF OLD.status = 'granted' AND NEW.status NOT IN ('granted', 'revoked') THEN
      RAISE EXCEPTION 'granted_can_only_be_revoked' USING ERRCODE = '22023';
    END IF;
    -- A grant's terms cannot be edited in place; revoke it and record a new one.
    IF OLD.status = 'granted' AND NEW.status = 'granted'
       AND (NEW.public_name IS DISTINCT FROM OLD.public_name
            OR NEW.scopes IS DISTINCT FROM OLD.scopes
            OR NEW.consent_on IS DISTINCT FROM OLD.consent_on
            OR NEW.consent_evidence_ref IS DISTINCT FROM OLD.consent_evidence_ref
            OR NEW.approved_by IS DISTINCT FROM OLD.approved_by
            OR NEW.expires_on IS DISTINCT FROM OLD.expires_on
            OR NEW.case_study_slug IS DISTINCT FROM OLD.case_study_slug) THEN
      RAISE EXCEPTION 'granted_terms_locked' USING ERRCODE = '22023';
    END IF;
    -- A revoked row keeps the grant it withdrew.
    IF OLD.status = 'granted' AND NEW.status = 'revoked'
       AND (NEW.scopes IS DISTINCT FROM OLD.scopes
            OR NEW.consent_on IS DISTINCT FROM OLD.consent_on
            OR NEW.consent_evidence_ref IS DISTINCT FROM OLD.consent_evidence_ref
            OR NEW.approved_by IS DISTINCT FROM OLD.approved_by
            OR NEW.expires_on IS DISTINCT FROM OLD.expires_on) THEN
      RAISE EXCEPTION 'granted_terms_locked' USING ERRCODE = '22023';
    END IF;
    NEW.created_at := OLD.created_at;
    NEW.created_by := OLD.created_by;
    NEW.updated_by := auth.uid();
    NEW.updated_at := now();
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_customer_references_before_write ON public.customer_references;
CREATE TRIGGER trg_customer_references_before_write
  BEFORE INSERT OR UPDATE ON public.customer_references
  FOR EACH ROW EXECUTE FUNCTION public.customer_references_before_write();

-- 3. RLS: Vireek staff only --------------------------------------------------------------------
ALTER TABLE public.customer_references ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.customer_references FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.customer_references TO authenticated;
REVOKE ALL ON FUNCTION public.customer_references_before_write() FROM PUBLIC, anon, authenticated;

DROP POLICY IF EXISTS customer_references_staff_select ON public.customer_references;
CREATE POLICY customer_references_staff_select ON public.customer_references
  FOR SELECT TO authenticated
  USING (public.is_vireek_staff((select auth.uid())));

DROP POLICY IF EXISTS customer_references_staff_insert ON public.customer_references;
CREATE POLICY customer_references_staff_insert ON public.customer_references
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_vireek_staff((select auth.uid()))
    AND created_by IS NOT DISTINCT FROM (select auth.uid())
  );

DROP POLICY IF EXISTS customer_references_staff_update ON public.customer_references;
CREATE POLICY customer_references_staff_update ON public.customer_references
  FOR UPDATE TO authenticated
  USING (public.is_vireek_staff((select auth.uid())))
  WITH CHECK (public.is_vireek_staff((select auth.uid())));

-- Consent evidence is kept: only rows that never became a grant can be deleted.
DROP POLICY IF EXISTS customer_references_staff_delete ON public.customer_references;
CREATE POLICY customer_references_staff_delete ON public.customer_references
  FOR DELETE TO authenticated
  USING (
    public.is_vireek_staff((select auth.uid()))
    AND status IN ('requested', 'declined')
  );
