-- Atomic offboarding: move open work to a successor, then remove the member.
-- SECURITY INVOKER: existing RLS stays in force. Rollback: DROP FUNCTION public.offboard_team_member(uuid, uuid);
CREATE OR REPLACE FUNCTION public.offboard_team_member(p_member uuid, p_successor uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE j int; l int; c int; q int; i int; k int;
BEGIN
  IF p_member = p_successor THEN RAISE EXCEPTION 'successor_must_differ'; END IF;
  PERFORM 1 FROM team_members WHERE id = p_member AND account_owner_id = auth.uid() AND role <> 'owner' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'member_not_allowed'; END IF;
  PERFORM 1 FROM team_members WHERE id = p_successor AND account_owner_id = auth.uid() AND invite_status = 'active' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'successor_not_allowed'; END IF;

  UPDATE jobs SET assigned_technician_id = p_successor
   WHERE assigned_technician_id = p_member AND job_status IN ('scheduled','en_route','in_progress');
  GET DIAGNOSTICS j = ROW_COUNT;
  UPDATE leads SET assigned_to = p_successor WHERE assigned_to = p_member; GET DIAGNOSTICS l = ROW_COUNT;
  UPDATE customers SET assigned_to = p_successor WHERE assigned_to = p_member; GET DIAGNOSTICS c = ROW_COUNT;
  UPDATE quotes SET assigned_to = p_successor WHERE assigned_to = p_member; GET DIAGNOSTICS q = ROW_COUNT;
  UPDATE invoices SET assigned_to = p_successor WHERE assigned_to = p_member; GET DIAGNOSTICS i = ROW_COUNT;
  UPDATE calls SET assigned_to = p_successor WHERE assigned_to = p_member; GET DIAGNOSTICS k = ROW_COUNT;

  DELETE FROM team_members WHERE id = p_member;
  IF NOT FOUND THEN RAISE EXCEPTION 'member_not_removed'; END IF;
  RETURN jsonb_build_object('jobs', j, 'leads', l, 'customers', c, 'quotes', q, 'invoices', i, 'calls', k);
END $$;
REVOKE ALL ON FUNCTION public.offboard_team_member(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.offboard_team_member(uuid, uuid) TO authenticated;
