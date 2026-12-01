-- Telecom provider register (staff only): one row per carrier / telephony provider Vireek's calling depends on,
-- with the fields needed to track Robocall Mitigation Database (RMD) filings and STIR/SHAKEN attestation.
--
-- GLOBAL Vireek-level record, not tenant data: access is Vireek staff only via public.is_vireek_staff().
-- Records what staff enter. Seeded rows hold only the provider name and its purpose as already written in
-- src/lib/subprocessors.ts; every RMD / attestation field starts empty or 'not_checked' / 'unknown'.
-- TODO(owner): RMD number, evidence reference, verification date, attestation level, contract reference.
-- TODO(counsel): whether Vireek itself, or only the carrier, must file (see docs/compliance/rmd.md).
--
-- Idempotent. Rollback: see the comment at the bottom.

CREATE TABLE IF NOT EXISTS public.telecom_provider_register (
  id                       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_name            text NOT NULL CHECK (char_length(btrim(provider_name)) BETWEEN 2 AND 120),
  used_for                 text CHECK (used_for IS NULL OR char_length(used_for) <= 300),
  rmd_number               text CHECK (rmd_number IS NULL OR char_length(rmd_number) BETWEEN 1 AND 40),
  rmd_status               text NOT NULL DEFAULT 'not_checked'
    CHECK (rmd_status IN ('not_checked', 'listed', 'not_listed', 'not_applicable')),
  rmd_verified_on          date,
  rmd_evidence_ref         text CHECK (rmd_evidence_ref IS NULL OR char_length(rmd_evidence_ref) <= 500),
  attestation_level        text NOT NULL DEFAULT 'unknown'
    CHECK (attestation_level IN ('unknown', 'A', 'B', 'C', 'mixed', 'not_applicable')),
  attestation_checked_on   date,
  attestation_evidence_ref text CHECK (attestation_evidence_ref IS NULL OR char_length(attestation_evidence_ref) <= 500),
  reverify_days            integer NOT NULL DEFAULT 180 CHECK (reverify_days BETWEEN 1 AND 730),
  contract_ref             text CHECK (contract_ref IS NULL OR char_length(contract_ref) <= 200),
  owner                    text CHECK (owner IS NULL OR char_length(owner) BETWEEN 1 AND 120),
  notes                    text CHECK (notes IS NULL OR char_length(notes) <= 2000),
  updated_by               uuid,
  created_at               timestamptz NOT NULL DEFAULT now(),
  updated_at               timestamptz NOT NULL DEFAULT now(),
  -- "Listed" is a claim: it needs the number, the date it was checked and where the proof is kept.
  CONSTRAINT telecom_provider_register_listed_needs_proof CHECK (
    rmd_status <> 'listed'
    OR (rmd_number IS NOT NULL AND rmd_verified_on IS NOT NULL AND rmd_evidence_ref IS NOT NULL)
  ),
  -- "Not applicable" is a legal conclusion: it needs the reason in notes.
  CONSTRAINT telecom_provider_register_na_needs_reason CHECK (
    rmd_status <> 'not_applicable' OR notes IS NOT NULL
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS telecom_provider_register_name_uniq
  ON public.telecom_provider_register (lower(btrim(provider_name)));

CREATE OR REPLACE FUNCTION public.telecom_provider_register_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.provider_name := btrim(NEW.provider_name);
  NEW.used_for := NULLIF(btrim(NEW.used_for), '');
  NEW.rmd_number := NULLIF(btrim(NEW.rmd_number), '');
  NEW.rmd_evidence_ref := NULLIF(btrim(NEW.rmd_evidence_ref), '');
  NEW.attestation_evidence_ref := NULLIF(btrim(NEW.attestation_evidence_ref), '');
  NEW.contract_ref := NULLIF(btrim(NEW.contract_ref), '');
  NEW.owner := NULLIF(btrim(NEW.owner), '');
  NEW.notes := NULLIF(btrim(NEW.notes), '');
  NEW.updated_at := now();
  NEW.updated_by := auth.uid();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS telecom_provider_register_guard ON public.telecom_provider_register;
CREATE TRIGGER telecom_provider_register_guard
  BEFORE INSERT OR UPDATE ON public.telecom_provider_register
  FOR EACH ROW EXECUTE FUNCTION public.telecom_provider_register_guard();

ALTER TABLE public.telecom_provider_register ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "staff_manage_telecom_provider_register" ON public.telecom_provider_register;
CREATE POLICY "staff_manage_telecom_provider_register" ON public.telecom_provider_register
  FOR ALL TO authenticated
  USING (public.is_vireek_staff(auth.uid()))
  WITH CHECK (public.is_vireek_staff(auth.uid()));

REVOKE ALL ON public.telecom_provider_register FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.telecom_provider_register TO authenticated;

-- Providers already named in src/lib/subprocessors.ts as telephony providers. Purpose text copied from there.
INSERT INTO public.telecom_provider_register (provider_name, used_for) VALUES
  ('Twilio Inc.', 'SMS, voice, and phone-number lookup'),
  ('Telnyx LLC', 'SMS and voice (telephony failover)'),
  ('Vapi Inc.', 'Voice AI and telephony infrastructure for answering and routing calls')
ON CONFLICT (lower(btrim(provider_name))) DO NOTHING;

-- ROLLBACK (manual, only if nothing depends on it):
--   DROP TABLE IF EXISTS public.telecom_provider_register;
--   DROP FUNCTION IF EXISTS public.telecom_provider_register_guard();
