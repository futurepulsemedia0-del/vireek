-- Aerial imagery provenance for Property Vision (#65) + feature flags for aerial analysis and the AR assist prototype (#66).
-- Idempotent. Additive only (no destructive change). RLS is NOT changed: property_vision_captures stays read-only for
-- clients (policy pv_captures_select, scoped by get_account_owner_id()); every write goes through the service-role edge function.
-- Provenance is DECLARED by the uploader and is never verified by Vireek.

-- 1. Columns -------------------------------------------------------------------------------------------------
ALTER TABLE public.property_vision_captures
  ADD COLUMN IF NOT EXISTS image_kind text NOT NULL DEFAULT 'ground',
  ADD COLUMN IF NOT EXISTS aerial_source text,
  ADD COLUMN IF NOT EXISTS aerial_captured_on date,
  ADD COLUMN IF NOT EXISTS aerial_latitude numeric,
  ADD COLUMN IF NOT EXISTS aerial_longitude numeric;

-- 2. Constraints (guarded: ADD CONSTRAINT has no IF NOT EXISTS) -----------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pv_captures_image_kind_chk'
                 AND conrelid = 'public.property_vision_captures'::regclass) THEN
    ALTER TABLE public.property_vision_captures
      ADD CONSTRAINT pv_captures_image_kind_chk CHECK (image_kind IN ('ground', 'aerial'));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pv_captures_aerial_provenance_chk'
                 AND conrelid = 'public.property_vision_captures'::regclass) THEN
    ALTER TABLE public.property_vision_captures
      ADD CONSTRAINT pv_captures_aerial_provenance_chk CHECK (
        (image_kind = 'ground'
           AND aerial_source IS NULL AND aerial_captured_on IS NULL
           AND aerial_latitude IS NULL AND aerial_longitude IS NULL)
        OR
        (image_kind = 'aerial'
           AND aerial_source IN ('drone_own', 'drone_vendor', 'satellite', 'manned_aircraft', 'other')
           AND aerial_captured_on IS NOT NULL
           AND aerial_captured_on >= DATE '1990-01-01'
           AND (aerial_latitude IS NULL) = (aerial_longitude IS NULL)
           AND (aerial_latitude IS NULL OR (aerial_latitude BETWEEN -90 AND 90 AND aerial_longitude BETWEEN -180 AND 180)))
      );
  END IF;
END $$;

COMMENT ON COLUMN public.property_vision_captures.image_kind IS
  'ground (technician photo) or aerial (drone/satellite/aircraft image uploaded for roof analysis). Aerial is feature-flagged: aerial_roof_analysis.';
COMMENT ON COLUMN public.property_vision_captures.aerial_source IS
  'Declared by the uploader, not verified. latitude/longitude (device location) stay NULL for aerial; aerial_latitude/aerial_longitude describe the surveyed property.';

-- 3. Index ---------------------------------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_pv_captures_aerial
  ON public.property_vision_captures (user_id, property_key, captured_at DESC)
  WHERE image_kind = 'aerial';

-- 4. Feature flags (default OFF, rollout 0) -------------------------------------------------------------------
INSERT INTO public.feature_flags (key, name, description, enabled, rollout_pct, kind, risk)
VALUES
  ('aerial_roof_analysis', 'Aerial roof analysis',
   'When ON, tenants can upload drone/satellite/aircraft images in Property Vision and get roof condition tags. Analysis only: no flight control. OFF = the aerial upload option is hidden and the server rejects aerial requests.',
   false, 0, 'release', 'medium'),
  ('ar_assist_prototype', 'AR assist prototype (camera overlay)',
   'When ON, technicians see a web camera overlay on the job brief that shows data-plate recognition results and checklist steps on the captured photo. Prototype, mobile web only.',
   false, 0, 'experiment', 'low')
ON CONFLICT (key) DO NOTHING;
