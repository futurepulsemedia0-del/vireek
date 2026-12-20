/*
  # Staff controls for synthetic probe targets, with audit trail

  Until now targets could only be paused or re-timed with raw SQL, leaving no record of who did it.
  These two RPCs are operator-only (service_role or Vireek staff, same gate as staff_reliability_overview)
  and write to the append-only audit log through log_audit_event() on the probe tenant's trail.
  A call that changes nothing writes nothing.

  Requires: 20271102000000_synthetic_monitoring_slo.sql, log_audit_event() (20271215090000_audit_log_cross_tenant_guard.sql).
  Rollback: drop function public.staff_synthetic_target_set_active(uuid, boolean);
            drop function public.staff_synthetic_target_set_interval(uuid, integer);
*/

CREATE OR REPLACE FUNCTION public.staff_synthetic_target_set_active(p_target_id uuid, p_active boolean)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.synthetic_probe_targets%ROWTYPE;
BEGIN
  IF NOT public.synthetic_is_operator() THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  IF p_target_id IS NULL OR p_active IS NULL THEN
    RAISE EXCEPTION 'invalid_arguments' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_row FROM public.synthetic_probe_targets WHERE id = p_target_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'target_not_found' USING ERRCODE = 'P0002';
  END IF;

  IF v_row.active IS DISTINCT FROM p_active THEN
    UPDATE public.synthetic_probe_targets
       SET active = p_active,
           next_run_at = CASE WHEN p_active THEN now() ELSE next_run_at END,
           updated_at = now()
     WHERE id = p_target_id;
    PERFORM public.log_audit_event(
      v_row.tenant_user_id,
      CASE WHEN p_active THEN 'synthetic_target.activated' ELSE 'synthetic_target.deactivated' END,
      'synthetic_probe_targets', p_target_id::text,
      jsonb_build_object('region', v_row.region));
  END IF;

  RETURN jsonb_build_object('id', p_target_id, 'region', v_row.region, 'active', p_active,
                            'changed', v_row.active IS DISTINCT FROM p_active);
END;
$$;
REVOKE ALL ON FUNCTION public.staff_synthetic_target_set_active(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_synthetic_target_set_active(uuid, boolean) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.staff_synthetic_target_set_interval(p_target_id uuid, p_interval_minutes integer)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.synthetic_probe_targets%ROWTYPE;
BEGIN
  IF NOT public.synthetic_is_operator() THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  IF p_target_id IS NULL OR p_interval_minutes IS NULL OR p_interval_minutes NOT BETWEEN 5 AND 1440 THEN
    RAISE EXCEPTION 'invalid_arguments' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_row FROM public.synthetic_probe_targets WHERE id = p_target_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'target_not_found' USING ERRCODE = 'P0002';
  END IF;

  IF v_row.interval_minutes IS DISTINCT FROM p_interval_minutes THEN
    UPDATE public.synthetic_probe_targets
       SET interval_minutes = p_interval_minutes,
           next_run_at = least(next_run_at, now() + make_interval(mins => p_interval_minutes)),
           updated_at = now()
     WHERE id = p_target_id;
    PERFORM public.log_audit_event(
      v_row.tenant_user_id, 'synthetic_target.interval_changed',
      'synthetic_probe_targets', p_target_id::text,
      jsonb_build_object('region', v_row.region, 'from_minutes', v_row.interval_minutes, 'to_minutes', p_interval_minutes));
  END IF;

  RETURN jsonb_build_object('id', p_target_id, 'region', v_row.region, 'interval_minutes', p_interval_minutes,
                            'changed', v_row.interval_minutes IS DISTINCT FROM p_interval_minutes);
END;
$$;
REVOKE ALL ON FUNCTION public.staff_synthetic_target_set_interval(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_synthetic_target_set_interval(uuid, integer) TO authenticated, service_role;
