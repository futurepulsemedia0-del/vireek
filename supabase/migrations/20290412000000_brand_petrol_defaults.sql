-- Petrol brand defaults. Existing rows are not changed (tenants may have chosen their colour). Idempotent.
DO $migration$
DECLARE
  r record;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('brand_settings', 'primary_color'), ('chat_widget_settings', 'brand_color'),
    ('website_widgets', 'brand_color'), ('landing_pages', 'accent_color'),
    ('fleet_geofences', 'color'), ('canvass_territories', 'color')
  ) AS v(tbl, col)
  LOOP
    IF EXISTS (SELECT 1 FROM information_schema.columns
               WHERE table_schema = 'public' AND table_name = r.tbl AND column_name = r.col) THEN
      EXECUTE format('ALTER TABLE public.%I ALTER COLUMN %I SET DEFAULT %L', r.tbl, r.col, '#0B5C75');
    END IF;
  END LOOP;

  FOR r IN SELECT p.oid FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname IN ('get_portal_branding', 'preview_website_widget_data', 'canvass_territory_save')
  LOOP
    EXECUTE replace(replace(pg_get_functiondef(r.oid), '#9F4223', '#0B5C75'), '#934126', '#0B5C75');
  END LOOP;
END
$migration$;
