/*
  # Job measurements: indoor-air-quality readings and thermal images

  Structured field measurements attached to a job as EVIDENCE, with provenance, sealed into the
  existing job evidence chain, and snapshotted into inspection reports.

  - public.job_measurements        append-only; one row per IAQ reading or thermal image.
      * iaq_reading   : any of CO2, CO, PM2.5, PM10, TVOC, air temp, RH (at least one).
      * thermal_image : image (private bucket `job-evidence-chain`, path {owner}/{job}/thermal/{sha256}.{ext}),
                        emissivity (mandatory), spot / reference / reflected / ambient temperature (°C),
                        delta_t_c = spot - reference (computed by the trigger, never client-supplied).
      * Provenance    : source (manual | instrument_ble | device_import | file_upload), device_label (free text),
                        measured_at (device clock, as reported), recorded_at (server clock), captured_by (server-set).
      * Corrections   : a new row with supersedes_id; rows are never updated or deleted by clients.
  - A sealed entry is appended to job_evidence_chain_entries (stage 'evidence', kind 'measurement',
    source_key 'measurement:<id>'); the measurement keeps its id in chain_entry_id. Sealing is
    fail-safe: if the chain write fails the measurement is still stored (chain_entry_id stays NULL
    and the UI shows it as "not sealed") and a WARNING is logged.
  - inspection_reports.measurements : jsonb snapshot compiled by the service-role edge function.

  HONEST LIMITS
  - The image SHA-256 is computed on the device and is NOT recomputed by the database. The trigger
    verifies that the storage object exists at the exact content-addressed path and that its size
    matches; it cannot prove the bytes match the hash or that the device clock/instrument is truthful.
  - Nothing here names a device SDK or classifies a reading as acceptable or not.

  Idempotent: safe to run more than once.
*/

-- =============================================================
-- 1. TABLE
-- =============================================================

CREATE TABLE IF NOT EXISTS public.job_measurements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT public.get_account_owner_id(),
  job_id uuid NOT NULL REFERENCES public.jobs(id) ON DELETE CASCADE,
  measurement_type text NOT NULL CHECK (measurement_type IN ('iaq_reading', 'thermal_image')),
  measured_at timestamptz NOT NULL,
  location_label text CHECK (location_label IS NULL OR char_length(btrim(location_label)) BETWEEN 1 AND 120),
  note text CHECK (note IS NULL OR char_length(note) <= 500),
  source text NOT NULL CHECK (source IN ('manual', 'instrument_ble', 'device_import', 'file_upload')),
  device_label text CHECK (device_label IS NULL OR char_length(btrim(device_label)) BETWEEN 1 AND 120),

  -- IAQ (plausibility bounds only; these are NOT health or compliance limits)
  co2_ppm numeric(9, 2) CHECK (co2_ppm BETWEEN 0 AND 100000),
  co_ppm numeric(8, 2) CHECK (co_ppm BETWEEN 0 AND 10000),
  pm25_ugm3 numeric(8, 2) CHECK (pm25_ugm3 BETWEEN 0 AND 10000),
  pm10_ugm3 numeric(8, 2) CHECK (pm10_ugm3 BETWEEN 0 AND 10000),
  tvoc_ppb numeric(10, 2) CHECK (tvoc_ppb BETWEEN 0 AND 1000000),
  air_temp_c numeric(6, 2) CHECK (air_temp_c BETWEEN -50 AND 100),
  rel_humidity_pct numeric(5, 2) CHECK (rel_humidity_pct BETWEEN 0 AND 100),

  -- Thermal
  emissivity numeric(4, 3) CHECK (emissivity BETWEEN 0.01 AND 1),
  reflected_temp_c numeric(7, 2) CHECK (reflected_temp_c BETWEEN -80 AND 1500),
  ambient_temp_c numeric(7, 2) CHECK (ambient_temp_c BETWEEN -80 AND 1500),
  spot_temp_c numeric(7, 2) CHECK (spot_temp_c BETWEEN -80 AND 1500),
  reference_temp_c numeric(7, 2) CHECK (reference_temp_c BETWEEN -80 AND 1500),
  delta_t_c numeric(8, 2),
  image_path text CHECK (image_path IS NULL OR (char_length(image_path) <= 300 AND image_path !~ '\.\.')),
  image_sha256 text CHECK (image_sha256 IS NULL OR image_sha256 ~ '^[0-9a-f]{64}$'),
  image_mime text CHECK (image_mime IS NULL OR image_mime IN ('image/jpeg', 'image/png', 'image/webp', 'image/heic')),
  image_bytes bigint CHECK (image_bytes IS NULL OR (image_bytes > 0 AND image_bytes <= 26214400)),

  supersedes_id uuid REFERENCES public.job_measurements(id),
  captured_by uuid,
  captured_by_name text,
  chain_entry_id uuid,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),

  CONSTRAINT job_measurements_shape CHECK (
    (
      measurement_type = 'iaq_reading'
      AND num_nonnulls(co2_ppm, co_ppm, pm25_ugm3, pm10_ugm3, tvoc_ppb, air_temp_c, rel_humidity_pct) >= 1
      AND num_nonnulls(emissivity, reflected_temp_c, ambient_temp_c, spot_temp_c, reference_temp_c, delta_t_c,
                       image_path, image_sha256, image_mime, image_bytes) = 0
    ) OR (
      measurement_type = 'thermal_image'
      AND emissivity IS NOT NULL
      AND spot_temp_c IS NOT NULL
      AND image_path IS NOT NULL AND image_sha256 IS NOT NULL AND image_mime IS NOT NULL AND image_bytes IS NOT NULL
      AND num_nonnulls(co2_ppm, co_ppm, pm25_ugm3, pm10_ugm3, tvoc_ppb, air_temp_c, rel_humidity_pct) = 0
    )
  ),
  CONSTRAINT job_measurements_no_self_supersede CHECK (supersedes_id IS NULL OR supersedes_id <> id)
);

COMMENT ON TABLE public.job_measurements IS
  'Append-only IAQ readings and thermal images attached to a job as evidence. Correct by inserting a row with supersedes_id.';

CREATE INDEX IF NOT EXISTS idx_job_measurements_job ON public.job_measurements (job_id, measured_at);
CREATE INDEX IF NOT EXISTS idx_job_measurements_user ON public.job_measurements (user_id);
-- A measurement can be corrected at most once; the correction can itself be corrected.
CREATE UNIQUE INDEX IF NOT EXISTS uq_job_measurements_supersedes
  ON public.job_measurements (supersedes_id) WHERE supersedes_id IS NOT NULL;

-- =============================================================
-- 2. BEFORE INSERT: tenant, provenance, ΔT, image checks, chain seal
-- =============================================================

CREATE OR REPLACE FUNCTION public.jm_before_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, storage
AS $$
DECLARE
  v_owner uuid;
  v_tm_name text;
  v_ext text;
  v_size bigint;
  v_prev record;
  v_title text;
  v_detail text;
  v_payload jsonb;
BEGIN
  SELECT user_id INTO v_owner FROM public.jobs WHERE id = NEW.job_id;
  IF v_owner IS NULL THEN
    RAISE EXCEPTION 'JOB_MEASUREMENT_INVALID: unknown job' USING ERRCODE = 'P0001';
  END IF;
  -- Signed-in callers may only write to their own account's jobs (RLS WITH CHECK is the second wall).
  IF auth.uid() IS NOT NULL AND v_owner IS DISTINCT FROM public.get_account_owner_id() THEN
    RAISE EXCEPTION 'JOB_MEASUREMENT_FORBIDDEN: job belongs to another account' USING ERRCODE = '42501';
  END IF;

  NEW.user_id := v_owner;
  NEW.recorded_at := clock_timestamp();

  IF NEW.measured_at < timestamptz '2000-01-01 00:00:00+00' OR NEW.measured_at > clock_timestamp() + interval '5 minutes' THEN
    RAISE EXCEPTION 'JOB_MEASUREMENT_INVALID: measured_at is outside the accepted range' USING ERRCODE = 'P0001';
  END IF;

  IF NEW.source IN ('instrument_ble', 'device_import') AND NEW.device_label IS NULL THEN
    RAISE EXCEPTION 'JOB_MEASUREMENT_INVALID: device_label is required for this source' USING ERRCODE = 'P0001';
  END IF;

  IF NEW.supersedes_id IS NOT NULL THEN
    SELECT job_id, measurement_type INTO v_prev FROM public.job_measurements WHERE id = NEW.supersedes_id;
    IF NOT FOUND OR v_prev.job_id <> NEW.job_id OR v_prev.measurement_type <> NEW.measurement_type THEN
      RAISE EXCEPTION 'JOB_MEASUREMENT_INVALID: supersedes_id must be a measurement of the same type on the same job' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  IF NEW.measurement_type = 'thermal_image' THEN
    v_ext := CASE NEW.image_mime WHEN 'image/jpeg' THEN 'jpg' WHEN 'image/png' THEN 'png' WHEN 'image/webp' THEN 'webp' WHEN 'image/heic' THEN 'heic' END;
    IF NEW.image_path IS DISTINCT FROM format('%s/%s/thermal/%s.%s', v_owner, NEW.job_id, NEW.image_sha256, v_ext) THEN
      RAISE EXCEPTION 'JOB_MEASUREMENT_INVALID: image_path must be {owner}/{job}/thermal/{sha256}.{ext}' USING ERRCODE = 'P0001';
    END IF;
    SELECT NULLIF(o.metadata ->> 'size', '')::bigint INTO v_size
    FROM storage.objects o WHERE o.bucket_id = 'job-evidence-chain' AND o.name = NEW.image_path;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'JOB_MEASUREMENT_INVALID: thermal image has not been uploaded' USING ERRCODE = 'P0001';
    END IF;
    IF v_size IS DISTINCT FROM NEW.image_bytes THEN
      RAISE EXCEPTION 'JOB_MEASUREMENT_INVALID: uploaded image size does not match image_bytes' USING ERRCODE = 'P0001';
    END IF;
    -- ΔT is derived on the server; whatever the client sent is discarded.
    NEW.delta_t_c := CASE WHEN NEW.spot_temp_c IS NOT NULL AND NEW.reference_temp_c IS NOT NULL
                          THEN round(NEW.spot_temp_c - NEW.reference_temp_c, 2) END;
  ELSE
    NEW.delta_t_c := NULL;
  END IF;

  -- Who captured it: taken from the session, never from the payload.
  NEW.captured_by := auth.uid();
  NEW.captured_by_name := NULL;
  IF auth.uid() IS NOT NULL THEN
    SELECT tm.member_name INTO v_tm_name FROM public.team_members tm WHERE tm.user_id = auth.uid() LIMIT 1;
    IF v_tm_name IS NULL THEN
      SELECT coalesce(p.full_name, p.email) INTO v_tm_name FROM public.profiles p WHERE p.id = auth.uid();
    END IF;
    NEW.captured_by_name := left(v_tm_name, 120);
  END IF;
  NEW.chain_entry_id := NULL;

  -- Seal into the evidence chain (fail-safe: never blocks the measurement itself).
  BEGIN
    IF NEW.measurement_type = 'iaq_reading' THEN
      v_title := 'Indoor air quality reading';
      v_payload := jsonb_strip_nulls(jsonb_build_object(
        'measurement_id', NEW.id, 'type', NEW.measurement_type, 'measured_at', NEW.measured_at,
        'source', NEW.source, 'device_label', NEW.device_label, 'location_label', NEW.location_label,
        'co2_ppm', NEW.co2_ppm, 'co_ppm', NEW.co_ppm, 'pm25_ugm3', NEW.pm25_ugm3, 'pm10_ugm3', NEW.pm10_ugm3,
        'tvoc_ppb', NEW.tvoc_ppb, 'air_temp_c', NEW.air_temp_c, 'rel_humidity_pct', NEW.rel_humidity_pct,
        'supersedes_id', NEW.supersedes_id));
    ELSE
      v_title := 'Thermal image';
      v_payload := jsonb_strip_nulls(jsonb_build_object(
        'measurement_id', NEW.id, 'type', NEW.measurement_type, 'measured_at', NEW.measured_at,
        'source', NEW.source, 'device_label', NEW.device_label, 'location_label', NEW.location_label,
        'emissivity', NEW.emissivity, 'spot_temp_c', NEW.spot_temp_c, 'reference_temp_c', NEW.reference_temp_c,
        'reflected_temp_c', NEW.reflected_temp_c, 'ambient_temp_c', NEW.ambient_temp_c, 'delta_t_c', NEW.delta_t_c,
        'image_sha256', NEW.image_sha256, 'image_mime', NEW.image_mime, 'image_bytes', NEW.image_bytes,
        'supersedes_id', NEW.supersedes_id));
    END IF;
    v_detail := left(coalesce(NEW.location_label, '') ||
                     CASE WHEN NEW.location_label IS NOT NULL THEN ' — ' ELSE '' END ||
                     'recorded via ' || NEW.source ||
                     CASE WHEN NEW.device_label IS NOT NULL THEN ' (' || NEW.device_label || ')' ELSE '' END, 4000);
    NEW.chain_entry_id := public.record_job_evidence_system(
      NEW.job_id, 'evidence', 'measurement', v_title, v_detail, v_payload,
      'system', 'measurement:' || NEW.id::text);
  EXCEPTION WHEN OTHERS THEN
    NEW.chain_entry_id := NULL;
    RAISE WARNING 'job_measurements: evidence chain seal failed for %: %', NEW.id, SQLERRM;
  END;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_jm_before_insert ON public.job_measurements;
CREATE TRIGGER trg_jm_before_insert
  BEFORE INSERT ON public.job_measurements
  FOR EACH ROW EXECUTE FUNCTION public.jm_before_insert();

-- =============================================================
-- 3. APPEND-ONLY
-- =============================================================

CREATE OR REPLACE FUNCTION public.jm_block_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Deleting a whole job (FK cascade) is the only permitted delete.
  IF TG_OP = 'DELETE' AND NOT EXISTS (SELECT 1 FROM public.jobs WHERE id = OLD.job_id) THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'JOB_MEASUREMENT_IMMUTABLE: measurements are append-only; add a row with supersedes_id instead' USING ERRCODE = 'P0001';
END;
$$;

DROP TRIGGER IF EXISTS trg_jm_block_mutation ON public.job_measurements;
CREATE TRIGGER trg_jm_block_mutation
  BEFORE UPDATE OR DELETE ON public.job_measurements
  FOR EACH ROW EXECUTE FUNCTION public.jm_block_mutation();

CREATE OR REPLACE FUNCTION public.jm_block_truncate()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'JOB_MEASUREMENT_IMMUTABLE: measurements cannot be truncated' USING ERRCODE = 'P0001';
END;
$$;

DROP TRIGGER IF EXISTS trg_jm_block_truncate ON public.job_measurements;
CREATE TRIGGER trg_jm_block_truncate
  BEFORE TRUNCATE ON public.job_measurements
  FOR EACH STATEMENT EXECUTE FUNCTION public.jm_block_truncate();

-- =============================================================
-- 4. RLS + GRANTS (tenant = account owner; no UPDATE/DELETE policy)
-- =============================================================

ALTER TABLE public.job_measurements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "jm_select" ON public.job_measurements;
CREATE POLICY "jm_select" ON public.job_measurements FOR SELECT TO authenticated
  USING (
    user_id = (SELECT public.get_account_owner_id())
    AND EXISTS (SELECT 1 FROM public.jobs j WHERE j.id = job_measurements.job_id)
  );

DROP POLICY IF EXISTS "jm_insert" ON public.job_measurements;
CREATE POLICY "jm_insert" ON public.job_measurements FOR INSERT TO authenticated
  WITH CHECK (
    user_id = (SELECT public.get_account_owner_id())
    AND EXISTS (SELECT 1 FROM public.jobs j WHERE j.id = job_measurements.job_id)
  );

REVOKE ALL ON TABLE public.job_measurements FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON TABLE public.job_measurements TO authenticated;
GRANT ALL ON TABLE public.job_measurements TO service_role;

-- Current (non-superseded) measurements; runs with the caller's RLS.
CREATE OR REPLACE VIEW public.job_measurements_current
WITH (security_invoker = true) AS
  SELECT m.*
  FROM public.job_measurements m
  WHERE NOT EXISTS (SELECT 1 FROM public.job_measurements s WHERE s.supersedes_id = m.id);

REVOKE ALL ON public.job_measurements_current FROM PUBLIC, anon;
GRANT SELECT ON public.job_measurements_current TO authenticated, service_role;

-- =============================================================
-- 5. INSPECTION REPORT SNAPSHOT
-- =============================================================

ALTER TABLE public.inspection_reports
  ADD COLUMN IF NOT EXISTS measurements jsonb NOT NULL DEFAULT '[]'::jsonb
  CHECK (jsonb_typeof(measurements) = 'array' AND jsonb_array_length(measurements) <= 100);

COMMENT ON COLUMN public.inspection_reports.measurements IS
  'Frozen copy of the job''s IAQ / thermal measurements, compiled by the inspection-reports edge function (draft only).';

-- ROLLBACK (data-destroying; only if the feature is abandoned):
--   ALTER TABLE public.inspection_reports DROP COLUMN IF EXISTS measurements;
--   DROP VIEW IF EXISTS public.job_measurements_current;
--   DROP TABLE IF EXISTS public.job_measurements;   -- triggers block DELETE/TRUNCATE, DROP TABLE is allowed
--   DROP FUNCTION IF EXISTS public.jm_before_insert(), public.jm_block_mutation(), public.jm_block_truncate();
-- Evidence-chain entries already sealed for these measurements stay in the ledger by design.
