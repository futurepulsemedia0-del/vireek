/*
  # Job completion signature: server-stamped evidence (method, device, image hash, record hash)

  Extends 20261126000000_job_quality_gate.sql. Before this migration a completion signature was a PNG data URL
  plus a name and a CLIENT-supplied timestamp: nothing bound the image to the job, the signer name or the time,
  and a browser could write any timestamp. This adds, on public.jobs:

    customer_signature_method        'drawn' | 'typed' (typed = the typed-name fallback, rendered to a PNG client-side)
    customer_signature_device        bounded jsonb of device facts the browser reported (user agent, platform, language,
                                     screen, timezone, pointer type). SELF-REPORTED: context, not identity proof.
    customer_signature_image_sha256  SHA-256 of the decoded PNG bytes
    customer_signature_sha256        SHA-256 of an exact canonical record: job id, image hash, signer name, method, server time

  A BEFORE UPDATE trigger computes every one of these on the server. The client cannot supply the timestamp or either
  hash. Once a signature exists, its evidence columns cannot be edited in place; the signature can still be cleared
  (existing behaviour, and the job evidence chain keeps its own 'signoff' record) and then captured again.

  ## Not claimed
  Identity proofing and legal sufficiency (ESIGN/UETA/eIDAS) are NOT established here. TODO(counsel): confirm whether
  a job-completion sign-off needs the consent text and audit trail of the full e-signature flow (signature_requests).

  Idempotent. Run after 20261126000000_job_quality_gate.sql. No back-fill: legacy signatures keep NULL evidence columns.

  ## Rollback
  DROP TRIGGER IF EXISTS trg_jobs_signature_evidence ON public.jobs;
  DROP FUNCTION IF EXISTS public.jobs_signature_evidence();
  ALTER TABLE public.jobs DROP COLUMN IF EXISTS customer_signature_method, DROP COLUMN IF EXISTS customer_signature_device,
    DROP COLUMN IF EXISTS customer_signature_image_sha256, DROP COLUMN IF EXISTS customer_signature_sha256;
*/

ALTER TABLE public.jobs
  ADD COLUMN IF NOT EXISTS customer_signature_method text,
  ADD COLUMN IF NOT EXISTS customer_signature_device jsonb,
  ADD COLUMN IF NOT EXISTS customer_signature_image_sha256 text,
  ADD COLUMN IF NOT EXISTS customer_signature_sha256 text;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'jobs_signature_method_check' AND conrelid = 'public.jobs'::regclass) THEN
    ALTER TABLE public.jobs ADD CONSTRAINT jobs_signature_method_check
      CHECK (customer_signature_method IS NULL OR customer_signature_method IN ('drawn', 'typed'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'jobs_signature_hash_check' AND conrelid = 'public.jobs'::regclass) THEN
    ALTER TABLE public.jobs ADD CONSTRAINT jobs_signature_hash_check
      CHECK ((customer_signature_image_sha256 IS NULL OR customer_signature_image_sha256 ~ '^[0-9a-f]{64}$')
         AND (customer_signature_sha256 IS NULL OR customer_signature_sha256 ~ '^[0-9a-f]{64}$'));
  END IF;
END;
$$;

COMMENT ON COLUMN public.jobs.customer_signature_device IS
  'Browser-reported device facts at signing time (bounded, self-reported). Context for an audit, not proof of identity.';

CREATE OR REPLACE FUNCTION public.jobs_signature_evidence()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_prefix CONSTANT text := 'data:image/png;base64,';
  v_bytes bytea;
  v_name text;
  v_method text;
  v_dev jsonb;
  v_at timestamptz;
BEGIN
  -- Signature removed: clear the whole evidence set so no orphaned hash survives.
  IF NEW.customer_signature_data_url IS NULL THEN
    NEW.customer_signature_name := NULL;
    NEW.customer_signature_at := NULL;
    NEW.customer_signature_method := NULL;
    NEW.customer_signature_device := NULL;
    NEW.customer_signature_image_sha256 := NULL;
    NEW.customer_signature_sha256 := NULL;
    RETURN NEW;
  END IF;

  -- Same image as before: evidence is frozen. A client cannot re-stamp or edit it in place.
  IF TG_OP = 'UPDATE' AND NEW.customer_signature_data_url IS NOT DISTINCT FROM OLD.customer_signature_data_url THEN
    NEW.customer_signature_name := OLD.customer_signature_name;
    NEW.customer_signature_at := OLD.customer_signature_at;
    NEW.customer_signature_method := OLD.customer_signature_method;
    NEW.customer_signature_device := OLD.customer_signature_device;
    NEW.customer_signature_image_sha256 := OLD.customer_signature_image_sha256;
    NEW.customer_signature_sha256 := OLD.customer_signature_sha256;
    RETURN NEW;
  END IF;

  -- New or replaced signature: validate, then stamp on the server.
  v_name := btrim(coalesce(NEW.customer_signature_name, ''));
  IF v_name = '' OR char_length(v_name) > 120 THEN
    RAISE EXCEPTION 'A signer name (1-120 characters) is required with the signature.' USING ERRCODE = '22023';
  END IF;
  IF left(NEW.customer_signature_data_url, length(v_prefix)) <> v_prefix
     OR length(NEW.customer_signature_data_url) > 600000 THEN
    RAISE EXCEPTION 'The signature must be a PNG image under 600 KB.' USING ERRCODE = '22023';
  END IF;
  BEGIN
    v_bytes := decode(substr(NEW.customer_signature_data_url, length(v_prefix) + 1), 'base64');
  EXCEPTION WHEN OTHERS THEN
    RAISE EXCEPTION 'The signature image is not valid base64.' USING ERRCODE = '22023';
  END;
  -- PNG magic number: rejects arbitrary payloads wearing a PNG prefix.
  IF v_bytes IS NULL OR length(v_bytes) < 67 OR substring(v_bytes FROM 1 FOR 8) <> '\x89504e470d0a1a0a'::bytea THEN
    RAISE EXCEPTION 'The signature image is not a valid PNG.' USING ERRCODE = '22023';
  END IF;

  v_method := CASE WHEN NEW.customer_signature_method = 'typed' THEN 'typed' ELSE 'drawn' END;
  v_at := clock_timestamp();

  v_dev := CASE WHEN jsonb_typeof(NEW.customer_signature_device) = 'object' THEN NEW.customer_signature_device ELSE '{}'::jsonb END;
  v_dev := jsonb_strip_nulls(jsonb_build_object(
    'user_agent', left(v_dev ->> 'user_agent', 300),
    'platform',   left(v_dev ->> 'platform', 80),
    'language',   left(v_dev ->> 'language', 35),
    'screen',     left(v_dev ->> 'screen', 20),
    'timezone',   left(v_dev ->> 'timezone', 64),
    'pointer',    CASE WHEN v_dev ->> 'pointer' IN ('mouse', 'touch', 'pen', 'keyboard') THEN v_dev ->> 'pointer' END,
    'source',     'web'
  ));

  NEW.customer_signature_name := v_name;
  NEW.customer_signature_at := v_at;
  NEW.customer_signature_method := v_method;
  NEW.customer_signature_device := v_dev;
  NEW.customer_signature_image_sha256 := encode(sha256(v_bytes), 'hex');
  NEW.customer_signature_sha256 := encode(sha256(convert_to(jsonb_build_array(
    'vireek-job-sig-v1', NEW.id, NEW.customer_signature_image_sha256, v_name, v_method,
    to_char(v_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
  )::text, 'UTF8')), 'hex');
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.jobs_signature_evidence() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_jobs_signature_evidence ON public.jobs;
CREATE TRIGGER trg_jobs_signature_evidence
  BEFORE UPDATE OF customer_signature_data_url, customer_signature_name, customer_signature_at,
                   customer_signature_method, customer_signature_device,
                   customer_signature_image_sha256, customer_signature_sha256
  ON public.jobs
  FOR EACH ROW EXECUTE FUNCTION public.jobs_signature_evidence();
