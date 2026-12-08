/*
  Rollback for 20290312000101_aerial_imagery_and_ar_flags.sql
  Safe non-destructive off-switch WITHOUT running this file: turn the flags `aerial_roof_analysis` and `ar_assist_prototype` off.
  Running this file DELETES the declared aerial provenance columns and any aerial capture rows' provenance (export first if needed).
  Roof findings already written live in property_findings and are NOT removed here.
  NOT LIVE-VERIFIED.
*/
BEGIN;
DELETE FROM public.feature_flags WHERE key IN ('aerial_roof_analysis', 'ar_assist_prototype');
DROP INDEX IF EXISTS public.idx_pv_captures_aerial;
ALTER TABLE public.property_vision_captures DROP CONSTRAINT IF EXISTS pv_captures_aerial_provenance_chk;
ALTER TABLE public.property_vision_captures DROP CONSTRAINT IF EXISTS pv_captures_image_kind_chk;
ALTER TABLE public.property_vision_captures
  DROP COLUMN IF EXISTS aerial_longitude, DROP COLUMN IF EXISTS aerial_latitude, DROP COLUMN IF EXISTS aerial_captured_on,
  DROP COLUMN IF EXISTS aerial_source, DROP COLUMN IF EXISTS image_kind;
COMMIT;
