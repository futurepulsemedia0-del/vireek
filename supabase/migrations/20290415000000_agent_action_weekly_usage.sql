-- Read-only weekly usage for the AI control room. Additive and idempotent.
-- Depends on 20290301000000_agent_action_framework.sql.
-- Rollback: DROP FUNCTION IF EXISTS public.get_my_agent_action_weekly_usage();
CREATE OR REPLACE FUNCTION public.get_my_agent_action_weekly_usage()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_owner uuid := public.agent_action_assert_manager();
BEGIN
  RETURN jsonb_build_object(
    'actions_used', (SELECT COALESCE(SUM(amount), 0) FROM agent_action_usage
      WHERE user_id = v_owner AND kind = 'rate_calls' AND released_at IS NULL AND created_at > now() - interval '7 days'),
    'cents_used', (SELECT COALESCE(SUM(amount), 0) FROM agent_action_usage
      WHERE user_id = v_owner AND kind = 'spend_cents' AND released_at IS NULL AND created_at > now() - interval '7 days'),
    'actions_cap', (SELECT MIN(max_value) FROM agent_action_limits
      WHERE user_id = v_owner AND kind = 'rate_calls' AND agent_id IS NULL AND tool_slug IS NULL AND window_sec = 604800),
    'cents_cap', (SELECT MIN(max_value) FROM agent_action_limits
      WHERE user_id = v_owner AND kind = 'spend_cents' AND agent_id IS NULL AND tool_slug IS NULL AND window_sec = 604800)
  );
END $$;

REVOKE ALL ON FUNCTION public.get_my_agent_action_weekly_usage() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_agent_action_weekly_usage() TO authenticated;
