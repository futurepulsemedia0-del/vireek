/*
  # Privacy consent evidence ledger (Quebec Law 25 / UK PECR)

  DRAFT - NOT LEGAL ADVICE. REQUIRES COUNSEL (TODO(counsel)): which facts a regime needs as proof is a legal
  question. This table only STORES the facts honestly; it never decides that a consent is valid.

  Why a new table and not public.consent_records:
  - Two earlier migrations (20261121000000 and 20280302000000) both create public.consent_records with different
    columns, so extending it here would depend on which one a given database actually has. This ledger does not.

  Access model
  - Reads: tenant members who can manage compliance (public.compliance_can_manage()), tenant-scoped.
  - Writes: ONLY through public.privacy_record_consent_event() (SECURITY DEFINER) and the customers trigger below.
  - Append-only: UPDATE is blocked except for the customer_id -> NULL that ON DELETE SET NULL performs.
  - customers.marketing_opt_in changes are logged automatically with regime 'OTHER' (region unknown at DB level).

  Rollback: DROP TRIGGER trg_customers_marketing_opt_in_ledger ON public.customers; DROP TABLE public.privacy_consent_events;
  (no other object depends on them).
*/

CREATE TABLE IF NOT EXISTS public.privacy_consent_events (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  customer_id     uuid REFERENCES public.customers(id) ON DELETE SET NULL,
  contact_email   text CHECK (contact_email IS NULL OR char_length(contact_email) <= 254),
  contact_phone   text CHECK (contact_phone IS NULL OR char_length(contact_phone) <= 32),
  regime          text NOT NULL CHECK (regime IN ('QC_LAW25', 'UK_PECR', 'CASL', 'GDPR', 'OTHER')),
  event_type      text NOT NULL CHECK (event_type IN ('granted', 'withdrawn', 'notice_shown')),
  basis           text NOT NULL CHECK (basis IN ('express', 'soft_opt_in', 'withdrawn', 'not_applicable')),
  channel         text NOT NULL CHECK (channel IN ('email', 'sms', 'voice', 'web', 'other')),
  purpose         text NOT NULL CHECK (char_length(btrim(purpose)) BETWEEN 3 AND 200),
  notice_version  text CHECK (notice_version IS NULL OR char_length(notice_version) <= 64),
  notice_hash     text CHECK (notice_hash IS NULL OR notice_hash ~ '^[0-9a-f]{64}$'),
  language        text CHECK (language IS NULL OR language ~ '^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$'),
  separate_request boolean,
  opt_out_offered  boolean,
  collected_via   text NOT NULL CHECK (collected_via IN ('web_form', 'sms_reply', 'phone_verbal', 'in_person', 'import', 'staff_entry', 'system')),
  idempotency_key text CHECK (idempotency_key IS NULL OR char_length(idempotency_key) BETWEEN 8 AND 128),
  evidence        jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(evidence) = 'object' AND pg_column_size(evidence) <= 4096),
  recorded_by     uuid,
  occurred_at     timestamptz NOT NULL DEFAULT now(),
  created_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT privacy_consent_events_contact_ref CHECK (customer_id IS NOT NULL OR contact_email IS NOT NULL OR contact_phone IS NOT NULL OR event_type = 'notice_shown')
);

CREATE UNIQUE INDEX IF NOT EXISTS privacy_consent_events_idem_uq
  ON public.privacy_consent_events (user_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS privacy_consent_events_customer_idx
  ON public.privacy_consent_events (user_id, customer_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS privacy_consent_events_regime_idx
  ON public.privacy_consent_events (user_id, regime, occurred_at DESC);

ALTER TABLE public.privacy_consent_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS privacy_consent_events_select ON public.privacy_consent_events;
CREATE POLICY privacy_consent_events_select ON public.privacy_consent_events
  FOR SELECT TO authenticated
  USING (user_id = public.get_account_owner_id() AND public.compliance_can_manage());

REVOKE ALL ON public.privacy_consent_events FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.privacy_consent_events TO authenticated;

-- Append-only: only the FK action (customer_id set to NULL) may change a row.
CREATE OR REPLACE FUNCTION public.privacy_consent_events_immutable()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF (to_jsonb(NEW) - 'customer_id') IS DISTINCT FROM (to_jsonb(OLD) - 'customer_id') THEN
    RAISE EXCEPTION 'privacy_consent_events is append-only' USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_privacy_consent_events_immutable ON public.privacy_consent_events;
CREATE TRIGGER trg_privacy_consent_events_immutable
  BEFORE UPDATE ON public.privacy_consent_events
  FOR EACH ROW EXECUTE FUNCTION public.privacy_consent_events_immutable();

-- Single write path for forms, staff entry and imports. Idempotent on (account, p_idempotency_key).
CREATE OR REPLACE FUNCTION public.privacy_record_consent_event(
  p_regime text, p_event_type text, p_basis text, p_channel text, p_purpose text,
  p_collected_via text,
  p_customer_id uuid DEFAULT NULL, p_email text DEFAULT NULL, p_phone text DEFAULT NULL,
  p_notice_version text DEFAULT NULL, p_notice_hash text DEFAULT NULL, p_language text DEFAULT NULL,
  p_separate_request boolean DEFAULT NULL, p_opt_out_offered boolean DEFAULT NULL,
  p_idempotency_key text DEFAULT NULL, p_evidence jsonb DEFAULT '{}'::jsonb, p_occurred_at timestamptz DEFAULT NULL
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_owner uuid := public.get_account_owner_id();
  v_email text := NULLIF(lower(btrim(COALESCE(p_email, ''))), '');
  v_phone text := NULLIF(btrim(COALESCE(p_phone, '')), '');
  v_when  timestamptz := COALESCE(p_occurred_at, now());
  v_id    uuid;
BEGIN
  IF v_owner IS NULL OR NOT public.compliance_can_manage() THEN
    RAISE EXCEPTION 'compliance_forbidden' USING ERRCODE = '42501';
  END IF;
  IF v_when > now() + interval '10 minutes' THEN
    RAISE EXCEPTION 'invalid occurred_at: cannot be in the future' USING ERRCODE = '22023';
  END IF;
  IF v_email IS NOT NULL AND v_email NOT LIKE '%_@_%' THEN
    RAISE EXCEPTION 'invalid email' USING ERRCODE = '22023';
  END IF;
  IF p_customer_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.customers c WHERE c.id = p_customer_id AND c.user_id = v_owner) THEN
    RAISE EXCEPTION 'customer not found' USING ERRCODE = 'P0002';
  END IF;
  -- A withdrawal is always recorded as basis 'withdrawn'; a grant never is.
  IF (p_event_type = 'withdrawn') <> (p_basis = 'withdrawn') THEN
    RAISE EXCEPTION 'basis does not match event type' USING ERRCODE = '22023';
  END IF;
  -- Soft opt-in is a UK PECR concept only.
  IF p_basis = 'soft_opt_in' AND p_regime <> 'UK_PECR' THEN
    RAISE EXCEPTION 'soft opt-in applies to UK_PECR only' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.privacy_consent_events (
    user_id, customer_id, contact_email, contact_phone, regime, event_type, basis, channel, purpose,
    notice_version, notice_hash, language, separate_request, opt_out_offered, collected_via,
    idempotency_key, evidence, recorded_by, occurred_at)
  VALUES (
    v_owner, p_customer_id, v_email, v_phone, p_regime, p_event_type, p_basis, p_channel, btrim(p_purpose),
    NULLIF(btrim(COALESCE(p_notice_version, '')), ''), NULLIF(lower(COALESCE(p_notice_hash, '')), ''),
    NULLIF(btrim(COALESCE(p_language, '')), ''), p_separate_request, p_opt_out_offered, p_collected_via,
    NULLIF(btrim(COALESCE(p_idempotency_key, '')), ''), COALESCE(p_evidence, '{}'::jsonb), auth.uid(), v_when)
  ON CONFLICT (user_id, idempotency_key) WHERE idempotency_key IS NOT NULL DO NOTHING
  RETURNING id INTO v_id;

  IF v_id IS NULL THEN  -- duplicate delivery: return the original row
    SELECT e.id INTO v_id FROM public.privacy_consent_events e
     WHERE e.user_id = v_owner AND e.idempotency_key = NULLIF(btrim(COALESCE(p_idempotency_key, '')), '');
  END IF;
  RETURN v_id;
END $$;

REVOKE ALL ON FUNCTION public.privacy_record_consent_event(text, text, text, text, text, text, uuid, text, text, text, text, text, boolean, boolean, text, jsonb, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.privacy_record_consent_event(text, text, text, text, text, text, uuid, text, text, text, text, text, boolean, boolean, text, jsonb, timestamptz) TO authenticated;

-- Automatic coverage: every change of customers.marketing_opt_in leaves a row, whichever code path made it.
-- Logging must never break a customer update, so a failure only raises a warning.
CREATE OR REPLACE FUNCTION public.customers_marketing_opt_in_ledger()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF (TG_OP = 'INSERT' AND NEW.marketing_opt_in IS TRUE)
     OR (TG_OP = 'UPDATE' AND NEW.marketing_opt_in IS DISTINCT FROM OLD.marketing_opt_in) THEN
    BEGIN
      INSERT INTO public.privacy_consent_events
        (user_id, customer_id, regime, event_type, basis, channel, purpose, collected_via, evidence, recorded_by)
      VALUES (NEW.user_id, NEW.id, 'OTHER',
              CASE WHEN NEW.marketing_opt_in IS TRUE THEN 'granted' ELSE 'withdrawn' END,
              CASE WHEN NEW.marketing_opt_in IS TRUE THEN 'express' ELSE 'withdrawn' END,
              'other', 'marketing communications', 'system',
              jsonb_build_object('source', 'customers.marketing_opt_in', 'op', TG_OP), auth.uid());
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'privacy_consent_events insert failed: %', SQLERRM;
    END;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_customers_marketing_opt_in_ledger ON public.customers;
CREATE TRIGGER trg_customers_marketing_opt_in_ledger
  AFTER INSERT OR UPDATE OF marketing_opt_in ON public.customers
  FOR EACH ROW EXECUTE FUNCTION public.customers_marketing_opt_in_ledger();

-- rollback: DROP TRIGGER IF EXISTS trg_customers_marketing_opt_in_ledger ON public.customers; DROP TABLE IF EXISTS public.privacy_consent_events CASCADE; DROP FUNCTION IF EXISTS public.customers_marketing_opt_in_ledger(); (lint:allow-destructive: new empty-at-creation table, no dependents)
