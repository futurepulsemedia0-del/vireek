-- Agent Commerce page: read-only, tenant-scoped summary of blocked external-agent requests.
-- agent_network_denials stays service-role only; this function exposes counts for the caller's own account.
CREATE OR REPLACE FUNCTION public.list_agent_commerce_denials(p_days integer DEFAULT 30)
RETURNS TABLE (client_id uuid, reason text, denials bigint, last_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE v_owner uuid := public.get_account_owner_id();
BEGIN
  IF auth.uid() IS NULL OR v_owner IS NULL OR NOT public.agent_network_is_admin() THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  RETURN QUERY
  SELECT d.client_id, d.reason, count(*), max(d.created_at)
  FROM agent_network_denials d
  WHERE d.user_id = v_owner
    AND d.created_at > now() - make_interval(days => least(greatest(coalesce(p_days, 30), 1), 90))
  GROUP BY d.client_id, d.reason;
END;
$$;

REVOKE ALL ON FUNCTION public.list_agent_commerce_denials(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_agent_commerce_denials(integer) TO authenticated;

CREATE INDEX IF NOT EXISTS idx_agent_network_denials_owner ON public.agent_network_denials (user_id, created_at DESC);
