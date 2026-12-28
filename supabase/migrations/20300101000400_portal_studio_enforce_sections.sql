-- Replaces the bundle wrapper from 000200 so hidden sections are not sent to the browser.
CREATE OR REPLACE FUNCTION public.get_customer_portal_bundle(p_token uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  b jsonb := public.get_customer_portal_bundle_unfiltered(p_token);
  c jsonb := public.get_portal_studio_config(p_token);
BEGIN
  IF b IS NULL OR c IS NULL THEN RETURN b; END IF;

  IF c #>> '{surfaces,booking}' = 'false' THEN
    b := jsonb_set(b, '{booking_slug}', 'null');
  END IF;
  IF c #>> '{surfaces,equipment}' = 'false' THEN
    b := jsonb_set(b, '{equipment}', '[]');
  END IF;

  IF c #>> '{surfaces,quote}' = 'false' THEN
    b := jsonb_set(b, '{quotes}', '[]');
  ELSIF c #>> '{visibility,price}' = 'false' AND jsonb_typeof(b -> 'quotes') = 'array' THEN
    b := jsonb_set(b, '{quotes}', (
      SELECT coalesce(jsonb_agg(q.item || '{"accepted_total_cents": null}'::jsonb ORDER BY q.n), '[]'::jsonb)
      FROM jsonb_array_elements(b -> 'quotes') WITH ORDINALITY AS q(item, n)));
  END IF;

  IF c #>> '{surfaces,pay}' = 'false' AND jsonb_typeof(b -> 'jobs') = 'array' THEN
    b := jsonb_set(b, '{jobs}', (
      SELECT coalesce(jsonb_agg(j.item || '{"payment_link_url": null}'::jsonb ORDER BY j.n), '[]'::jsonb)
      FROM jsonb_array_elements(b -> 'jobs') WITH ORDINALITY AS j(item, n)));
  END IF;
  RETURN b;
END $$;
