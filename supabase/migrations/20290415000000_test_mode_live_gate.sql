-- Server-side gate for going Live: permission, compile report, completed test run, audit trail.

CREATE TABLE IF NOT EXISTS public.compiled_workflow_status_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  workflow_id uuid NOT NULL REFERENCES public.compiled_workflows(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  actor_id uuid,
  from_status text NOT NULL,
  to_status text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_cwf_status_log_workflow
  ON public.compiled_workflow_status_log (workflow_id, created_at DESC);
ALTER TABLE public.compiled_workflow_status_log ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "select_own_cwf_status_log" ON public.compiled_workflow_status_log;
CREATE POLICY "select_own_cwf_status_log" ON public.compiled_workflow_status_log
  FOR SELECT TO authenticated USING (user_id = public.get_account_owner_id());
-- No write policies: only the function below inserts.
REVOKE INSERT, UPDATE, DELETE ON public.compiled_workflow_status_log FROM anon, authenticated;
GRANT SELECT ON public.compiled_workflow_status_log TO authenticated;

CREATE OR REPLACE FUNCTION public.set_compiled_workflow_status(p_id uuid, p_status text)
RETURNS compiled_workflows LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_owner uuid := public.get_account_owner_id(); v_wf compiled_workflows; v_from text;
BEGIN
  SELECT * INTO v_wf FROM compiled_workflows WHERE id = p_id AND user_id = v_owner FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND'; END IF;
  IF p_status IS NULL OR p_status NOT IN ('test', 'live', 'paused', 'archived') THEN RAISE EXCEPTION 'INVALID_STATUS'; END IF;
  IF v_wf.status = 'archived' THEN RAISE EXCEPTION 'ARCHIVED_IS_FINAL'; END IF;
  IF v_wf.status = 'draft' AND p_status NOT IN ('test', 'archived') THEN RAISE EXCEPTION 'DRAFT_MUST_PASS_TEST_FIRST'; END IF;
  v_from := v_wf.status;

  IF p_status = 'live' AND v_from <> 'live' THEN
    IF auth.uid() IS DISTINCT FROM v_owner AND NOT EXISTS (
      SELECT 1 FROM team_members tm
      LEFT JOIN custom_roles cr ON cr.id = tm.custom_role_id
      WHERE tm.user_id = auth.uid() AND tm.account_owner_id = v_owner
        AND public.team_member_is_live(tm.invite_status, tm.deactivated_at)
        AND COALESCE(
          CASE WHEN cr.permissions ? 'can_view_billing' THEN (cr.permissions -> 'can_view_billing') = 'true'::jsonb END,
          (tm.permissions -> 'can_view_billing') = 'true'::jsonb,
          false)
    ) THEN RAISE EXCEPTION 'LIVE_PERMISSION_DENIED'; END IF;
    IF (v_wf.report ->> 'ok') IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'REPORT_NOT_OK'; END IF;
    IF NOT EXISTS (
      SELECT 1 FROM compiled_workflow_runs r
      WHERE r.workflow_id = v_wf.id AND r.mode = 'test' AND r.status = 'completed'
    ) THEN RAISE EXCEPTION 'NO_COMPLETED_TEST_RUN'; END IF;
  END IF;

  UPDATE compiled_workflows
     SET status = p_status, activated_at = CASE WHEN p_status IN ('test', 'live') AND activated_at IS NULL THEN now() ELSE activated_at END
   WHERE id = p_id RETURNING * INTO v_wf;

  IF v_from <> p_status THEN
    INSERT INTO compiled_workflow_status_log (workflow_id, user_id, actor_id, from_status, to_status)
    VALUES (v_wf.id, v_owner, auth.uid(), v_from, p_status);
  END IF;
  RETURN v_wf;
END;
$$;
REVOKE ALL ON FUNCTION public.set_compiled_workflow_status(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_compiled_workflow_status(uuid, text) TO authenticated;
