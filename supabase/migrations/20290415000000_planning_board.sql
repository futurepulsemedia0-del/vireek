/*
  # Planning Board (/dashboard/planning-board)

  Adds:
  1. planning_board_data()     — ONE aggregated, read-only snapshot of the real account data the board needs.
  2. planning_board_entries    — accepted suggestions and saved what-if scenarios.

  Access is identical to Staffing Forecast (owner / active admin): can_manage_staffing_forecast().
  Rollback:
    DROP FUNCTION IF EXISTS public.planning_board_data();
    DROP TABLE IF EXISTS public.planning_board_entries;
*/

CREATE TABLE IF NOT EXISTS public.planning_board_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT public.get_account_owner_id() REFERENCES auth.users(id) ON DELETE CASCADE,
  created_by uuid NOT NULL DEFAULT auth.uid(),
  kind text NOT NULL CHECK (kind IN ('decision', 'scenario')),
  payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object' AND pg_column_size(payload) <= 4096),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_planning_board_entries_user
  ON public.planning_board_entries (user_id, kind, created_at DESC);

-- The same suggestion can only be accepted once (double clicks, retries, two admins).
CREATE UNIQUE INDEX IF NOT EXISTS uq_planning_board_decision
  ON public.planning_board_entries (user_id, (payload ->> 'key')) WHERE kind = 'decision';

ALTER TABLE public.planning_board_entries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "planning_entries_select" ON public.planning_board_entries;
CREATE POLICY "planning_entries_select" ON public.planning_board_entries
  FOR SELECT TO authenticated
  USING (user_id = public.get_account_owner_id() AND public.can_manage_staffing_forecast());

DROP POLICY IF EXISTS "planning_entries_insert" ON public.planning_board_entries;
CREATE POLICY "planning_entries_insert" ON public.planning_board_entries
  FOR INSERT TO authenticated
  WITH CHECK (user_id = public.get_account_owner_id() AND created_by = auth.uid() AND public.can_manage_staffing_forecast());

DROP POLICY IF EXISTS "planning_entries_delete" ON public.planning_board_entries;
CREATE POLICY "planning_entries_delete" ON public.planning_board_entries
  FOR DELETE TO authenticated
  USING (user_id = public.get_account_owner_id() AND public.can_manage_staffing_forecast());

REVOKE ALL ON public.planning_board_entries FROM anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.planning_board_entries TO authenticated;

CREATE OR REPLACE FUNCTION public.planning_board_data()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner uuid := public.get_account_owner_id();
  v_tz text;
  v_today date;
BEGIN
  IF v_owner IS NULL OR NOT public.can_manage_staffing_forecast() THEN
    RAISE EXCEPTION 'Not authorized' USING ERRCODE = '42501';
  END IF;

  SELECT NULLIF(bp.timezone, '') INTO v_tz FROM public.business_profile bp WHERE bp.user_id = v_owner;
  v_tz := COALESCE(v_tz, 'America/New_York');
  v_today := (now() AT TIME ZONE v_tz)::date;

  RETURN jsonb_build_object(
    'today', v_today,
    'recent', (SELECT COALESCE(jsonb_agg(to_jsonb(x)), '[]'::jsonb) FROM (
        SELECT COALESCE(btrim(j.service_type), '') AS service, count(*) AS jobs
        FROM public.jobs j
        WHERE j.user_id = v_owner AND j.job_status NOT IN ('cancelled', 'canceled')
          AND j.scheduled_datetime >= ((v_today - 56)::timestamp AT TIME ZONE v_tz)
          AND j.scheduled_datetime < (v_today::timestamp AT TIME ZONE v_tz)
        GROUP BY 1) x),
    'booked', (SELECT COALESCE(jsonb_agg(to_jsonb(x)), '[]'::jsonb) FROM (
        SELECT COALESCE(btrim(j.service_type), '') AS service,
               (j.scheduled_datetime AT TIME ZONE v_tz)::date AS d, count(*) AS jobs
        FROM public.jobs j
        WHERE j.user_id = v_owner AND j.job_status IN ('scheduled', 'en_route', 'in_progress')
          AND j.scheduled_datetime >= (v_today::timestamp AT TIME ZONE v_tz)
          AND j.scheduled_datetime < ((v_today + 56)::timestamp AT TIME ZONE v_tz)
        GROUP BY 1, 2) x),
    'techs', (SELECT COALESCE(jsonb_agg(jsonb_build_object(
          'id', tm.id, 'skills', tm.skills, 'max_per_day', tm.max_jobs_per_day, 'territory_id', tm.territory_id)), '[]'::jsonb)
        FROM public.team_members tm
        WHERE tm.account_owner_id = v_owner AND tm.role = 'technician' AND tm.dispatch_enabled),
    'time_off', (SELECT COALESCE(jsonb_agg(jsonb_build_object(
          'tech', o.technician_id, 'start', o.start_date, 'end', o.end_date)), '[]'::jsonb)
        FROM public.technician_time_off o
        WHERE o.user_id = v_owner AND o.status = 'approved' AND o.end_date >= v_today AND o.start_date < v_today + 56),
    'catalog', (SELECT COALESCE(jsonb_agg(jsonb_build_object('name', c.name, 'skills', c.required_skills)), '[]'::jsonb)
        FROM public.service_catalog_items c WHERE c.user_id = v_owner AND cardinality(c.required_skills) > 0),
    'avg_invoice', (SELECT CASE WHEN count(*) >= 5 THEN round(avg(j.invoice_amount)::numeric, 2) END
        FROM public.jobs j
        WHERE j.user_id = v_owner AND j.invoice_amount > 0 AND j.created_at > now() - interval '180 days'),
    'territories', (SELECT COALESCE(jsonb_agg(jsonb_build_object(
          'id', t.id, 'name', t.name, 'lat', t.center_latitude, 'lon', t.center_longitude, 'radius_miles', t.radius_miles)
          ORDER BY t.name), '[]'::jsonb)
        FROM public.territories t WHERE t.user_id = v_owner),
    'job_points', (SELECT COALESCE(jsonb_agg(to_jsonb(x)), '[]'::jsonb) FROM (
        SELECT round(j.latitude::numeric, 3) AS lat, round(j.longitude::numeric, 3) AS lon,
               count(*) FILTER (WHERE j.scheduled_datetime >= ((v_today - 56)::timestamp AT TIME ZONE v_tz)) AS recent,
               count(*) FILTER (WHERE j.scheduled_datetime < ((v_today - 56)::timestamp AT TIME ZONE v_tz)) AS older
        FROM public.jobs j
        WHERE j.user_id = v_owner AND j.latitude IS NOT NULL AND j.longitude IS NOT NULL
          AND j.job_status NOT IN ('cancelled', 'canceled')
          AND j.scheduled_datetime >= ((v_today - 365)::timestamp AT TIME ZONE v_tz)
          AND j.scheduled_datetime < (v_today::timestamp AT TIME ZONE v_tz)
        GROUP BY 1, 2) x)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.planning_board_data() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.planning_board_data() TO authenticated;
