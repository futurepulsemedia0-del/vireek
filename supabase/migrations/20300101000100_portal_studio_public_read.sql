CREATE OR REPLACE FUNCTION public.get_portal_studio_config(p_token uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT s.config FROM public.customers c
  JOIN public.portal_studio_config s ON s.user_id = c.user_id
  WHERE c.portal_token = p_token;
$$;
REVOKE ALL ON FUNCTION public.get_portal_studio_config(uuid) FROM public;
GRANT EXECUTE ON FUNCTION public.get_portal_studio_config(uuid) TO anon, authenticated;
-- Rollback: DROP FUNCTION public.get_portal_studio_config(uuid);
