-- Wraps the existing functions instead of copying their bodies.
-- WARNING: a later CREATE OR REPLACE of either public name removes this filter.
DO $$
BEGIN
  IF to_regprocedure('public.get_customer_portal_bundle_unfiltered(uuid)') IS NULL THEN
    ALTER FUNCTION public.get_customer_portal_bundle(uuid) RENAME TO get_customer_portal_bundle_unfiltered;
  END IF;
  IF to_regprocedure('public.get_portal_job_summaries_unfiltered(uuid)') IS NULL THEN
    ALTER FUNCTION public.get_portal_job_summaries(uuid) RENAME TO get_portal_job_summaries_unfiltered;
  END IF;
END $$;

REVOKE ALL ON FUNCTION public.get_customer_portal_bundle_unfiltered(uuid) FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_portal_job_summaries_unfiltered(uuid) FROM public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_customer_portal_bundle(p_token uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_bundle jsonb := public.get_customer_portal_bundle_unfiltered(p_token);
  v_config jsonb := public.get_portal_studio_config(p_token);
BEGIN
  IF v_bundle IS NOT NULL AND v_config #>> '{visibility,price}' = 'false'
     AND jsonb_typeof(v_bundle -> 'quotes') = 'array' THEN
    v_bundle := jsonb_set(v_bundle, '{quotes}', (
      SELECT coalesce(jsonb_agg(q.item || '{"accepted_total_cents": null}'::jsonb ORDER BY q.n), '[]'::jsonb)
      FROM jsonb_array_elements(v_bundle -> 'quotes') WITH ORDINALITY AS q(item, n)));
  END IF;
  RETURN v_bundle;
END $$;

CREATE OR REPLACE FUNCTION public.get_portal_job_summaries(p_token uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF public.get_portal_studio_config(p_token) #>> '{visibility,notes}' = 'false' THEN
    RETURN '[]'::jsonb;
  END IF;
  RETURN public.get_portal_job_summaries_unfiltered(p_token);
END $$;

GRANT EXECUTE ON FUNCTION public.get_customer_portal_bundle(uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_portal_job_summaries(uuid) TO anon, authenticated;

-- Rollback: DROP both wrappers, then ALTER FUNCTION ..._unfiltered(uuid) RENAME TO the original name
-- and GRANT EXECUTE on it to anon, authenticated.
