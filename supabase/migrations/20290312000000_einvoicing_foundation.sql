/*
  # E-invoicing foundation (EN 16931: XRechnung, Factur-X, Peppol BIS)

  Adds ONLY the data that existing invoices cannot supply today (see docs/compliance/einvoicing.md, "Data gaps"):
    einvoice_seller_profiles   seller legal address, contact, VAT/registration ids, electronic address, bank account
    einvoice_buyer_details     structured buyer address, country, VAT id, endpoint, buyer reference (per customer)
    einvoice_invoice_details   per-invoice issue/delivery date, buyer/order reference, VAT category + exemption reason
    einvoice_documents         immutable archive of each generated e-invoice + delivery status (provider adapter)

  Purely additive and idempotent. No existing table, column or policy is changed.
  Tenant isolation: every row carries user_id = account owner (public.get_account_owner_id()); every write policy
  also proves the referenced customer/invoice belongs to the same account.

  ## Security notes
  - einvoice_seller_profiles.iban is a company bank account number. It is account-readable (it already appears on
    invoices sent to customers) and writable only by the account OWNER. TODO(owner): decide whether to encrypt at rest.
  - einvoice_documents is immutable after insert (trigger). Only status columns can change, only via
    einvoice_set_delivery_status(), and 'sent'/'accepted'/'rejected' can be set by service_role only (a provider
    webhook), never by a browser session.
  - Retention vs. erasure: archived e-invoices are tax records. TODO(counsel) confirm retention period per country
    and how this table must be treated by the erasure flow (docs/compliance/erasure-certificate.md).

  ## Rollback (destroys archived e-invoices; only before real use)
  DROP FUNCTION public.einvoice_record_document(uuid, text, text); DROP FUNCTION public.einvoice_set_delivery_status(uuid, text, text, text, text);
  DROP TABLE public.einvoice_documents, public.einvoice_invoice_details, public.einvoice_buyer_details, public.einvoice_seller_profiles;
*/

-- =============================================================
-- 1. Seller profile (one row per account)
-- =============================================================
CREATE TABLE IF NOT EXISTS public.einvoice_seller_profiles (
  id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(), -- the tenant export pages by id
  user_id uuid PRIMARY KEY DEFAULT public.get_account_owner_id() REFERENCES public.profiles(id) ON DELETE CASCADE,
  legal_name text CHECK (legal_name IS NULL OR char_length(btrim(legal_name)) BETWEEN 1 AND 200),
  street text CHECK (street IS NULL OR char_length(street) <= 200),
  additional_street text CHECK (additional_street IS NULL OR char_length(additional_street) <= 200),
  postal_code text CHECK (postal_code IS NULL OR char_length(postal_code) <= 20),
  city text CHECK (city IS NULL OR char_length(city) <= 100),
  country_subdivision text CHECK (country_subdivision IS NULL OR char_length(country_subdivision) <= 100),
  country text CHECK (country IS NULL OR country ~ '^[A-Z]{2}$'),
  vat_id text CHECK (vat_id IS NULL OR vat_id ~ '^[A-Z]{2}[A-Za-z0-9+*.]{2,12}$'),
  tax_registration_id text CHECK (tax_registration_id IS NULL OR char_length(tax_registration_id) <= 40),
  legal_registration_id text CHECK (legal_registration_id IS NULL OR char_length(legal_registration_id) <= 40),
  legal_registration_scheme text CHECK (legal_registration_scheme IS NULL OR legal_registration_scheme ~ '^[0-9A-Z]{1,4}$'),
  endpoint_scheme text CHECK (endpoint_scheme IS NULL OR endpoint_scheme ~ '^[0-9A-Z]{1,4}$'),
  endpoint_id text CHECK (endpoint_id IS NULL OR char_length(endpoint_id) BETWEEN 1 AND 200),
  contact_name text CHECK (contact_name IS NULL OR char_length(contact_name) <= 100),
  contact_phone text CHECK (contact_phone IS NULL OR char_length(contact_phone) <= 40),
  contact_email text CHECK (contact_email IS NULL OR char_length(contact_email) <= 200),
  iban text CHECK (iban IS NULL OR iban ~ '^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$'),
  bic text CHECK (bic IS NULL OR bic ~ '^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$'),
  account_name text CHECK (account_name IS NULL OR char_length(account_name) <= 100),
  payment_means_code text NOT NULL DEFAULT '58' CHECK (payment_means_code IN ('30', '58')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Store the IBAN/BIC/VAT id in canonical form (no spaces, upper case) so the CHECKs and the XML always agree.
CREATE OR REPLACE FUNCTION public.einvoice_normalize_seller()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.iban := NULLIF(upper(regexp_replace(COALESCE(NEW.iban, ''), '\s+', '', 'g')), '');
  NEW.bic := NULLIF(upper(regexp_replace(COALESCE(NEW.bic, ''), '\s+', '', 'g')), '');
  NEW.vat_id := NULLIF(upper(regexp_replace(COALESCE(NEW.vat_id, ''), '\s+', '', 'g')), '');
  NEW.country := NULLIF(upper(btrim(COALESCE(NEW.country, ''))), '');
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_einvoice_seller_normalize ON public.einvoice_seller_profiles;
CREATE TRIGGER trg_einvoice_seller_normalize BEFORE INSERT OR UPDATE ON public.einvoice_seller_profiles
  FOR EACH ROW EXECUTE FUNCTION public.einvoice_normalize_seller();
DROP TRIGGER IF EXISTS trg_einvoice_seller_updated_at ON public.einvoice_seller_profiles;
CREATE TRIGGER trg_einvoice_seller_updated_at BEFORE UPDATE ON public.einvoice_seller_profiles
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

ALTER TABLE public.einvoice_seller_profiles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.einvoice_seller_profiles FROM anon;
GRANT SELECT, INSERT, UPDATE ON public.einvoice_seller_profiles TO authenticated;

DROP POLICY IF EXISTS "einvoice_seller_select" ON public.einvoice_seller_profiles;
CREATE POLICY "einvoice_seller_select" ON public.einvoice_seller_profiles
  FOR SELECT TO authenticated USING (user_id = public.get_account_owner_id());
DROP POLICY IF EXISTS "einvoice_seller_insert_owner" ON public.einvoice_seller_profiles;
CREATE POLICY "einvoice_seller_insert_owner" ON public.einvoice_seller_profiles
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS "einvoice_seller_update_owner" ON public.einvoice_seller_profiles;
CREATE POLICY "einvoice_seller_update_owner" ON public.einvoice_seller_profiles
  FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- =============================================================
-- 2. Buyer details (one row per customer)
-- =============================================================
CREATE TABLE IF NOT EXISTS public.einvoice_buyer_details (
  id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(), -- the tenant export pages by id
  customer_id uuid PRIMARY KEY REFERENCES public.customers(id) ON DELETE CASCADE,
  user_id uuid NOT NULL DEFAULT public.get_account_owner_id(),
  legal_name text CHECK (legal_name IS NULL OR char_length(btrim(legal_name)) BETWEEN 1 AND 200),
  street text CHECK (street IS NULL OR char_length(street) <= 200),
  additional_street text CHECK (additional_street IS NULL OR char_length(additional_street) <= 200),
  postal_code text CHECK (postal_code IS NULL OR char_length(postal_code) <= 20),
  city text CHECK (city IS NULL OR char_length(city) <= 100),
  country_subdivision text CHECK (country_subdivision IS NULL OR char_length(country_subdivision) <= 100),
  country text CHECK (country IS NULL OR country ~ '^[A-Z]{2}$'),
  vat_id text CHECK (vat_id IS NULL OR vat_id ~ '^[A-Z]{2}[A-Za-z0-9+*.]{2,12}$'),
  legal_registration_id text CHECK (legal_registration_id IS NULL OR char_length(legal_registration_id) <= 40),
  legal_registration_scheme text CHECK (legal_registration_scheme IS NULL OR legal_registration_scheme ~ '^[0-9A-Z]{1,4}$'),
  endpoint_scheme text CHECK (endpoint_scheme IS NULL OR endpoint_scheme ~ '^[0-9A-Z]{1,4}$'),
  endpoint_id text CHECK (endpoint_id IS NULL OR char_length(endpoint_id) BETWEEN 1 AND 200),
  buyer_reference text CHECK (buyer_reference IS NULL OR char_length(buyer_reference) <= 100),
  contact_name text CHECK (contact_name IS NULL OR char_length(contact_name) <= 100),
  contact_phone text CHECK (contact_phone IS NULL OR char_length(contact_phone) <= 40),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_einvoice_buyer_user ON public.einvoice_buyer_details(user_id);

CREATE OR REPLACE FUNCTION public.einvoice_normalize_buyer()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.vat_id := NULLIF(upper(regexp_replace(COALESCE(NEW.vat_id, ''), '\s+', '', 'g')), '');
  NEW.country := NULLIF(upper(btrim(COALESCE(NEW.country, ''))), '');
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_einvoice_buyer_normalize ON public.einvoice_buyer_details;
CREATE TRIGGER trg_einvoice_buyer_normalize BEFORE INSERT OR UPDATE ON public.einvoice_buyer_details
  FOR EACH ROW EXECUTE FUNCTION public.einvoice_normalize_buyer();
DROP TRIGGER IF EXISTS trg_einvoice_buyer_updated_at ON public.einvoice_buyer_details;
CREATE TRIGGER trg_einvoice_buyer_updated_at BEFORE UPDATE ON public.einvoice_buyer_details
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

ALTER TABLE public.einvoice_buyer_details ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.einvoice_buyer_details FROM anon;
GRANT SELECT, INSERT, UPDATE ON public.einvoice_buyer_details TO authenticated;

DROP POLICY IF EXISTS "einvoice_buyer_select" ON public.einvoice_buyer_details;
CREATE POLICY "einvoice_buyer_select" ON public.einvoice_buyer_details
  FOR SELECT TO authenticated USING (user_id = public.get_account_owner_id());
DROP POLICY IF EXISTS "einvoice_buyer_insert" ON public.einvoice_buyer_details;
CREATE POLICY "einvoice_buyer_insert" ON public.einvoice_buyer_details
  FOR INSERT TO authenticated WITH CHECK (
    user_id = public.get_account_owner_id()
    AND EXISTS (SELECT 1 FROM public.customers c WHERE c.id = customer_id AND c.user_id = public.get_account_owner_id())
  );
DROP POLICY IF EXISTS "einvoice_buyer_update" ON public.einvoice_buyer_details;
CREATE POLICY "einvoice_buyer_update" ON public.einvoice_buyer_details
  FOR UPDATE TO authenticated USING (user_id = public.get_account_owner_id())
  WITH CHECK (
    user_id = public.get_account_owner_id()
    AND EXISTS (SELECT 1 FROM public.customers c WHERE c.id = customer_id AND c.user_id = public.get_account_owner_id())
  );

-- =============================================================
-- 3. Per-invoice details (one row per invoice)
-- =============================================================
CREATE TABLE IF NOT EXISTS public.einvoice_invoice_details (
  id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(), -- the tenant export pages by id
  invoice_id uuid PRIMARY KEY REFERENCES public.invoices(id) ON DELETE CASCADE,
  user_id uuid NOT NULL DEFAULT public.get_account_owner_id(),
  issue_date date,
  delivery_date date,
  buyer_reference text CHECK (buyer_reference IS NULL OR char_length(buyer_reference) <= 100),
  order_reference text CHECK (order_reference IS NULL OR char_length(order_reference) <= 100),
  vat_category text CHECK (vat_category IS NULL OR vat_category IN ('S', 'Z', 'E', 'AE', 'K', 'G', 'O')),
  exemption_reason text CHECK (exemption_reason IS NULL OR char_length(exemption_reason) <= 500),
  exemption_reason_code text CHECK (exemption_reason_code IS NULL OR exemption_reason_code ~ '^VATEX-[A-Z0-9-]{2,40}$'),
  payment_terms text CHECK (payment_terms IS NULL OR char_length(payment_terms) <= 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_einvoice_inv_details_user ON public.einvoice_invoice_details(user_id);

DROP TRIGGER IF EXISTS trg_einvoice_inv_details_updated_at ON public.einvoice_invoice_details;
CREATE TRIGGER trg_einvoice_inv_details_updated_at BEFORE UPDATE ON public.einvoice_invoice_details
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

ALTER TABLE public.einvoice_invoice_details ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.einvoice_invoice_details FROM anon;
GRANT SELECT, INSERT, UPDATE ON public.einvoice_invoice_details TO authenticated;

DROP POLICY IF EXISTS "einvoice_inv_details_select" ON public.einvoice_invoice_details;
CREATE POLICY "einvoice_inv_details_select" ON public.einvoice_invoice_details
  FOR SELECT TO authenticated USING (user_id = public.get_account_owner_id());
DROP POLICY IF EXISTS "einvoice_inv_details_insert" ON public.einvoice_invoice_details;
CREATE POLICY "einvoice_inv_details_insert" ON public.einvoice_invoice_details
  FOR INSERT TO authenticated WITH CHECK (
    user_id = public.get_account_owner_id()
    AND EXISTS (SELECT 1 FROM public.invoices i WHERE i.id = invoice_id AND i.user_id = public.get_account_owner_id())
  );
DROP POLICY IF EXISTS "einvoice_inv_details_update" ON public.einvoice_invoice_details;
CREATE POLICY "einvoice_inv_details_update" ON public.einvoice_invoice_details
  FOR UPDATE TO authenticated USING (user_id = public.get_account_owner_id())
  WITH CHECK (
    user_id = public.get_account_owner_id()
    AND EXISTS (SELECT 1 FROM public.invoices i WHERE i.id = invoice_id AND i.user_id = public.get_account_owner_id())
  );

-- =============================================================
-- 4. Archive of generated e-invoices + delivery status
-- =============================================================
CREATE TABLE IF NOT EXISTS public.einvoice_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT public.get_account_owner_id() REFERENCES public.profiles(id) ON DELETE CASCADE,
  invoice_id uuid REFERENCES public.invoices(id) ON DELETE SET NULL,
  invoice_number text NOT NULL,
  profile text NOT NULL CHECK (profile IN ('xrechnung-cii', 'xrechnung-ubl', 'facturx-en16931', 'peppol-bis-3')),
  xml text NOT NULL CHECK (char_length(xml) BETWEEN 100 AND 2000000 AND xml LIKE '<?xml%'),
  sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  status text NOT NULL DEFAULT 'generated'
    CHECK (status IN ('generated', 'not_configured', 'queued', 'sent', 'accepted', 'rejected', 'failed')),
  provider text CHECK (provider IS NULL OR char_length(provider) <= 60),
  provider_ref text CHECK (provider_ref IS NULL OR char_length(provider_ref) <= 200),
  status_message text CHECK (status_message IS NULL OR char_length(status_message) <= 500),
  status_at timestamptz,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_einvoice_docs_idem ON public.einvoice_documents(invoice_id, profile, sha256) WHERE invoice_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_einvoice_docs_user ON public.einvoice_documents(user_id, created_at DESC);

-- The server computes the hash; a client-supplied value is overwritten, so the archive hash can be trusted.
CREATE OR REPLACE FUNCTION public.einvoice_documents_before_insert()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.sha256 := encode(sha256(convert_to(NEW.xml, 'UTF8')), 'hex');
  NEW.status := 'generated';
  NEW.provider := NULL; NEW.provider_ref := NULL; NEW.status_message := NULL; NEW.status_at := NULL;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_einvoice_docs_before_insert ON public.einvoice_documents;
CREATE TRIGGER trg_einvoice_docs_before_insert BEFORE INSERT ON public.einvoice_documents
  FOR EACH ROW EXECUTE FUNCTION public.einvoice_documents_before_insert();

CREATE OR REPLACE FUNCTION public.einvoice_documents_immutable()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Archived e-invoices cannot be deleted.' USING ERRCODE = '42501';
  END IF;
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.user_id IS DISTINCT FROM OLD.user_id
     OR NEW.invoice_number IS DISTINCT FROM OLD.invoice_number OR NEW.profile IS DISTINCT FROM OLD.profile
     OR NEW.xml IS DISTINCT FROM OLD.xml OR NEW.sha256 IS DISTINCT FROM OLD.sha256
     OR NEW.created_at IS DISTINCT FROM OLD.created_at OR NEW.created_by IS DISTINCT FROM OLD.created_by THEN
    RAISE EXCEPTION 'An archived e-invoice cannot be edited.' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
-- invoice_id may change only to NULL (ON DELETE SET NULL of the invoice); that is an UPDATE of that column, allowed above.
DROP TRIGGER IF EXISTS trg_einvoice_docs_immutable ON public.einvoice_documents;
CREATE TRIGGER trg_einvoice_docs_immutable BEFORE UPDATE OR DELETE ON public.einvoice_documents
  FOR EACH ROW EXECUTE FUNCTION public.einvoice_documents_immutable();

ALTER TABLE public.einvoice_documents ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.einvoice_documents FROM anon, authenticated;
GRANT SELECT, INSERT ON public.einvoice_documents TO authenticated;

DROP POLICY IF EXISTS "einvoice_docs_select" ON public.einvoice_documents;
CREATE POLICY "einvoice_docs_select" ON public.einvoice_documents
  FOR SELECT TO authenticated USING (user_id = public.get_account_owner_id());
DROP POLICY IF EXISTS "einvoice_docs_insert" ON public.einvoice_documents;
CREATE POLICY "einvoice_docs_insert" ON public.einvoice_documents
  FOR INSERT TO authenticated WITH CHECK (
    user_id = public.get_account_owner_id()
    AND EXISTS (SELECT 1 FROM public.invoices i WHERE i.id = invoice_id AND i.user_id = public.get_account_owner_id())
  );

-- =============================================================
-- 5. RPCs
-- =============================================================

-- Idempotent: the same XML for the same invoice+profile returns the existing row id (no duplicates on retry).
CREATE OR REPLACE FUNCTION public.einvoice_record_document(p_invoice_id uuid, p_profile text, p_xml text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_number text;
  v_hash text := encode(sha256(convert_to(COALESCE(p_xml, ''), 'UTF8')), 'hex');
  v_id uuid;
BEGIN
  SELECT i.invoice_number INTO v_number FROM public.invoices i WHERE i.id = p_invoice_id;  -- RLS: own account only
  IF v_number IS NULL THEN
    RAISE EXCEPTION 'Invoice not found.' USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.einvoice_documents (invoice_id, invoice_number, profile, xml, sha256)
  VALUES (p_invoice_id, v_number, p_profile, p_xml, v_hash)
  ON CONFLICT (invoice_id, profile, sha256) WHERE invoice_id IS NOT NULL DO NOTHING
  RETURNING id INTO v_id;
  IF v_id IS NULL THEN
    SELECT d.id INTO v_id FROM public.einvoice_documents d
    WHERE d.invoice_id = p_invoice_id AND d.profile = p_profile AND d.sha256 = v_hash;
  END IF;
  RETURN v_id;
END;
$$;

-- Browser sessions may only record that nothing was delivered. Real delivery results come from the provider
-- integration running with the service role.
CREATE OR REPLACE FUNCTION public.einvoice_set_delivery_status(
  p_document_id uuid, p_status text, p_provider text, p_provider_ref text, p_message text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role text := COALESCE(auth.role(), current_setting('request.jwt.claim.role', true));
  v_owner uuid := public.get_account_owner_id();
BEGIN
  IF p_status NOT IN ('not_configured', 'queued', 'sent', 'accepted', 'rejected', 'failed') THEN
    RAISE EXCEPTION 'Invalid status.' USING ERRCODE = '22023';
  END IF;
  IF v_role IS DISTINCT FROM 'service_role' THEN
    IF v_owner IS NULL THEN RAISE EXCEPTION 'Not allowed.' USING ERRCODE = '42501'; END IF;
    IF p_status NOT IN ('not_configured', 'failed') THEN
      RAISE EXCEPTION 'Only the delivery provider can set this status.' USING ERRCODE = '42501';
    END IF;
  END IF;
  UPDATE public.einvoice_documents d
     SET status = p_status, provider = left(p_provider, 60), provider_ref = left(p_provider_ref, 200),
         status_message = left(p_message, 500), status_at = now()
   WHERE d.id = p_document_id
     AND (v_role = 'service_role' OR d.user_id = v_owner)
     AND d.status NOT IN ('accepted');  -- a finished delivery is never overwritten
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Document not found.' USING ERRCODE = '42501';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.einvoice_record_document(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.einvoice_record_document(uuid, text, text) TO authenticated;
REVOKE ALL ON FUNCTION public.einvoice_set_delivery_status(uuid, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.einvoice_set_delivery_status(uuid, text, text, text, text) TO authenticated, service_role;
