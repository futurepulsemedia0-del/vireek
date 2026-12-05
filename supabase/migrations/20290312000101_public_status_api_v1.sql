/*
  # Public status API v1 (GET /status/v1/summary, GET /status/v1/incidents)

  ## What this adds
  - public.status_components      component catalog (id, name, description, order). No PII.
  - public.public_status_summary_v1()   overall + per-component state, 90-day daily history and uptime,
                                        active incidents, upcoming/in-progress maintenance.
  - public.public_status_incidents_v1() incidents of the last 1..90 days, keyset-paginated, filterable.

  ## Data sources (all pre-existing health data; nothing new is collected)
  status_incidents / status_incident_updates / status_maintenance_windows / synthetic_sli_events.

  ## Honesty rules baked into the SQL
  - Uptime is derived from REPORTED incidents (major impact = downtime, minor = degraded, 0 downtime).
    It is not an independent probe of every component. The payload says so (`uptime_basis`).
  - A component's history starts at the earliest of its `tracked_since` and its first incident.
    Earlier days are 'no_data', never a fabricated 'operational'.
  - uptime_percent is NULL until at least one full day (1440 min) has been tracked.
  - Overlapping major incidents on one component are summed per day and capped at the day length.

  ## Security
  - All three objects have RLS enabled / SECURITY DEFINER with a pinned search_path.
  - The table has no public policy: staff (synthetic_is_operator) may manage it, everyone else gets nothing.
  - The functions are executable by service_role ONLY (the edge function `status-api` calls them).
  - Output never contains region, source, dedupe_key, tenant, phone or user identifiers.

  ## Requires
  public.synthetic_is_operator(), status_incidents, status_incident_updates, status_maintenance_windows,
  synthetic_sli_events (migrations 20271102000000 and 20280402000000).

  ## Idempotent. Rollback:
    DROP FUNCTION IF EXISTS public.public_status_incidents_v1(integer, integer, timestamptz, uuid, text, text);
    DROP FUNCTION IF EXISTS public.public_status_summary_v1();
    DROP INDEX IF EXISTS public.idx_si_started_id;
    DROP TABLE IF EXISTS public.status_components;
*/

-- =============================================================
-- 1) Component catalog (mirrors the six components shown on /status)
-- =============================================================
CREATE TABLE IF NOT EXISTS public.status_components (
  id text PRIMARY KEY,
  name text NOT NULL,
  description text NOT NULL,
  sort_order integer NOT NULL DEFAULT 100,
  active boolean NOT NULL DEFAULT true,
  tracked_since timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sc_id_check CHECK (id ~ '^[a-z0-9_-]{2,64}$'),
  CONSTRAINT sc_name_len CHECK (char_length(name) BETWEEN 2 AND 120),
  CONSTRAINT sc_description_len CHECK (char_length(description) BETWEEN 2 AND 500)
);

ALTER TABLE public.status_components ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.status_components FROM anon;

DROP POLICY IF EXISTS sc_operator_all ON public.status_components;
CREATE POLICY sc_operator_all ON public.status_components
  FOR ALL TO authenticated, service_role
  USING (public.synthetic_is_operator())
  WITH CHECK (public.synthetic_is_operator());

-- Names and descriptions are copied verbatim from src/pages/StatusPage.tsx (SYSTEMS).
INSERT INTO public.status_components (id, name, description, sort_order) VALUES
  ('voice-ai', 'Sarah — AI Voice Receptionist', 'Answering inbound calls, holding natural conversation, and capturing job details 24/7.', 10),
  ('call-routing', 'Call Routing & Escalation', 'Transferring urgent or emergency calls to your on-call number in real time.', 20),
  ('dashboard', 'Web Dashboard', 'Login, Overview, Call History, Jobs board, Calendar, and account settings.', 30),
  ('crm-sync', 'Lead & Job Sync', 'Pushing new leads and jobs captured on calls into your connected CRM.', 40),
  ('notifications', 'SMS & Email Notifications', 'Booking confirmations, missed-call summaries, and emergency alerts.', 50),
  ('api', 'API & Webhooks', 'Outbound webhooks and API access for custom integrations.', 60)
ON CONFLICT (id) DO NOTHING;

-- Keyset pagination for the incidents endpoint.
CREATE INDEX IF NOT EXISTS idx_si_started_id ON public.status_incidents (started_at DESC, id DESC);

-- =============================================================
-- 2) Summary
-- =============================================================
CREATE OR REPLACE FUNCTION public.public_status_summary_v1()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now timestamptz := now();
  v_first date := (now() AT TIME ZONE 'UTC')::date - 89;
  v_comps jsonb;
  v_active jsonb;
  v_maint jsonb;
  v_overall text;
  v_good bigint;
  v_total bigint;
BEGIN
  WITH catalog AS (
    SELECT c.id, c.name, c.description, c.sort_order,
           least(c.tracked_since,
                 coalesce((SELECT min(i.started_at) FROM public.status_incidents i WHERE i.component_id = c.id), c.tracked_since)) AS since
      FROM public.status_components c
     WHERE c.active
    UNION ALL
    -- Incidents filed against a component that is not in the catalog still show up, named by their id.
    SELECT i.component_id, i.component_id, NULL::text, 1000, min(i.started_at)
      FROM public.status_incidents i
     WHERE i.started_at >= v_now - interval '90 days'
       AND NOT EXISTS (SELECT 1 FROM public.status_components c WHERE c.id = i.component_id)
     GROUP BY i.component_id
  ),
  days AS (
    SELECT (v_first + n) AS day FROM generate_series(0, 89) AS n
  ),
  grid AS (
    SELECT c.id,
           d.day,
           (d.day::timestamp AT TIME ZONE 'UTC') AS ds,
           least(((d.day + 1)::timestamp AT TIME ZONE 'UTC'), v_now) AS de,
           c.since
      FROM catalog c CROSS JOIN days d
  ),
  cells AS (
    SELECT g.id, g.day, g.ds, g.de, g.since,
           (g.de > g.since) AS tracked,
           greatest(0, extract(epoch FROM (g.de - greatest(g.ds, g.since))) / 60) AS tracked_min,
           coalesce(x.has_major, false) AS has_major,
           coalesce(x.n, 0) AS n,
           coalesce(x.out_min, 0) AS out_min
      FROM grid g
      LEFT JOIN LATERAL (
        SELECT bool_or(i.impact = 'major') AS has_major,
               count(*) AS n,
               sum(CASE WHEN i.impact = 'major'
                        THEN greatest(0, extract(epoch FROM (least(coalesce(i.resolved_at, v_now), g.de) - greatest(i.started_at, g.ds, g.since))) / 60)
                        ELSE 0 END) AS out_min
          FROM public.status_incidents i
         WHERE i.component_id = g.id
           AND i.started_at < g.de
           AND coalesce(i.resolved_at, v_now) > greatest(g.ds, g.since)
      ) x ON true
  ),
  hist AS (
    SELECT c.id,
           jsonb_agg(jsonb_build_object(
             'date', to_char(c.day, 'YYYY-MM-DD'),
             'status', CASE WHEN NOT c.tracked THEN 'no_data'
                            WHEN c.has_major THEN 'outage'
                            WHEN c.n > 0 THEN 'degraded'
                            ELSE 'operational' END,
             'outage_minutes', CASE WHEN c.tracked THEN round(least(c.out_min, c.tracked_min))::integer ELSE NULL END
           ) ORDER BY c.day) AS history,
           sum(c.tracked_min) AS tracked_total,
           sum(least(c.out_min, c.tracked_min)) AS out_total
      FROM cells c
     GROUP BY c.id
  ),
  open_inc AS (
    SELECT i.component_id, bool_or(i.impact = 'major') AS has_major
      FROM public.status_incidents i
     WHERE i.status <> 'resolved'
     GROUP BY i.component_id
  ),
  maint_now AS (
    SELECT DISTINCT w.component_id
      FROM public.status_maintenance_windows w
     WHERE w.status <> 'cancelled' AND w.component_id IS NOT NULL
       AND v_now >= w.starts_at AND v_now < w.ends_at
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object(
           'id', k.id,
           'name', k.name,
           'description', k.description,
           'status', CASE WHEN o.component_id IS NOT NULL AND o.has_major THEN 'outage'
                          WHEN o.component_id IS NOT NULL THEN 'degraded'
                          WHEN m.component_id IS NOT NULL THEN 'maintenance'
                          ELSE 'operational' END,
           'tracked_since', k.since,
           'uptime_percent', CASE WHEN h.tracked_total >= 1440
                                  THEN round((100 * (1 - h.out_total / h.tracked_total))::numeric, 3) ELSE NULL END,
           'history', h.history
         ) ORDER BY k.sort_order, k.id), '[]'::jsonb)
    INTO v_comps
    FROM catalog k
    JOIN hist h ON h.id = k.id
    LEFT JOIN open_inc o ON o.component_id = k.id
    LEFT JOIN maint_now m ON m.component_id = k.id;

  SELECT CASE
           WHEN EXISTS (SELECT 1 FROM public.status_incidents WHERE status <> 'resolved' AND impact = 'major') THEN 'outage'
           WHEN EXISTS (SELECT 1 FROM public.status_incidents WHERE status <> 'resolved') THEN 'degraded'
           WHEN EXISTS (SELECT 1 FROM public.status_maintenance_windows
                         WHERE status <> 'cancelled' AND v_now >= starts_at AND v_now < ends_at) THEN 'maintenance'
           ELSE 'operational'
         END
    INTO v_overall;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
           'id', i.id, 'title', i.title, 'impact', i.impact, 'status', i.status,
           'component_id', i.component_id, 'summary', i.summary,
           'started_at', i.started_at, 'resolved_at', i.resolved_at,
           'updates', coalesce((
             SELECT jsonb_agg(jsonb_build_object('status', u.status, 'message', u.message, 'at', u.created_at) ORDER BY u.created_at DESC)
               FROM (SELECT * FROM public.status_incident_updates uu WHERE uu.incident_id = i.id
                      ORDER BY uu.created_at DESC LIMIT 50) u), '[]'::jsonb)
         ) ORDER BY i.started_at DESC, i.id DESC), '[]'::jsonb)
    INTO v_active
    FROM (SELECT * FROM public.status_incidents WHERE status <> 'resolved' ORDER BY started_at DESC, id DESC LIMIT 20) i;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
           'id', w.id, 'title', w.title, 'summary', w.summary, 'component_id', w.component_id,
           'starts_at', w.starts_at, 'ends_at', w.ends_at,
           'status', CASE WHEN v_now >= w.starts_at THEN 'in_progress' ELSE 'scheduled' END
         ) ORDER BY w.starts_at), '[]'::jsonb)
    INTO v_maint
    FROM public.status_maintenance_windows w
   WHERE w.status <> 'cancelled' AND w.ends_at > v_now AND w.starts_at < v_now + interval '30 days';

  SELECT count(*) FILTER (WHERE e.good), count(*)
    INTO v_good, v_total
    FROM public.synthetic_sli_events e
   WHERE e.sli = 'availability' AND e.recorded_at >= v_now - interval '30 days';

  RETURN jsonb_build_object(
    'generated_at', v_now,
    'status', v_overall,
    'window_days', 90,
    'uptime_basis', 'reported_incidents',
    'components', v_comps,
    'active_incidents', v_active,
    'scheduled_maintenance', v_maint,
    'synthetic_probes', jsonb_build_object(
      'voice_availability_30d', CASE WHEN v_total >= 20 THEN round(v_good::numeric / v_total * 100, 3) ELSE NULL END,
      'samples_30d', v_total
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.public_status_summary_v1() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.public_status_summary_v1() TO service_role;

-- =============================================================
-- 3) Incidents (last 1..90 days, newest first, keyset pagination)
-- =============================================================
CREATE OR REPLACE FUNCTION public.public_status_incidents_v1(
  p_days integer DEFAULT 90,
  p_limit integer DEFAULT 25,
  p_before_ts timestamptz DEFAULT NULL,
  p_before_id uuid DEFAULT NULL,
  p_component text DEFAULT NULL,
  p_state text DEFAULT 'all'
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now timestamptz := now();
  v_days integer := least(greatest(coalesce(p_days, 90), 1), 90);
  v_limit integer := least(greatest(coalesce(p_limit, 25), 1), 100);
  v_state text := coalesce(p_state, 'all');
  v_since timestamptz;
  v_rows jsonb;
  v_found integer;
  v_last_ts timestamptz;
  v_last_id uuid;
  v_next text;
BEGIN
  IF v_state NOT IN ('all', 'active', 'resolved') THEN
    RAISE EXCEPTION 'invalid state %', v_state USING ERRCODE = '22023';
  END IF;
  IF p_component IS NOT NULL AND p_component !~ '^[a-z0-9_-]{2,64}$' THEN
    RAISE EXCEPTION 'invalid component' USING ERRCODE = '22023';
  END IF;
  IF (p_before_ts IS NULL) <> (p_before_id IS NULL) THEN
    RAISE EXCEPTION 'cursor needs both parts' USING ERRCODE = '22023';
  END IF;
  v_since := v_now - make_interval(days => v_days);

  WITH page AS (
    SELECT i.*
      FROM public.status_incidents i
     WHERE i.started_at <= v_now
       AND coalesce(i.resolved_at, v_now) >= v_since
       AND (p_component IS NULL OR i.component_id = p_component)
       AND (v_state = 'all'
            OR (v_state = 'active' AND i.status <> 'resolved')
            OR (v_state = 'resolved' AND i.status = 'resolved'))
       AND (p_before_ts IS NULL OR (i.started_at, i.id) < (p_before_ts, p_before_id))
     ORDER BY i.started_at DESC, i.id DESC
     LIMIT v_limit + 1
  ),
  shown AS (
    SELECT * FROM page ORDER BY started_at DESC, id DESC LIMIT v_limit
  )
  SELECT (SELECT count(*) FROM page),
         coalesce((SELECT jsonb_agg(jsonb_build_object(
                     'id', s.id, 'title', s.title, 'impact', s.impact, 'status', s.status,
                     'component_id', s.component_id, 'summary', s.summary,
                     'started_at', s.started_at, 'resolved_at', s.resolved_at,
                     'updates', coalesce((
                       SELECT jsonb_agg(jsonb_build_object('status', u.status, 'message', u.message, 'at', u.created_at) ORDER BY u.created_at DESC)
                         FROM (SELECT * FROM public.status_incident_updates uu WHERE uu.incident_id = s.id
                                ORDER BY uu.created_at DESC LIMIT 50) u), '[]'::jsonb)
                   ) ORDER BY s.started_at DESC, s.id DESC) FROM shown s), '[]'::jsonb),
         (SELECT s2.started_at FROM shown s2 ORDER BY s2.started_at ASC, s2.id ASC LIMIT 1),
         (SELECT s3.id FROM shown s3 ORDER BY s3.started_at ASC, s3.id ASC LIMIT 1)
    INTO v_found, v_rows, v_last_ts, v_last_id;

  IF v_found > v_limit THEN
    v_next := to_char(v_last_ts AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') || '_' || v_last_id::text;
  END IF;

  RETURN jsonb_build_object(
    'generated_at', v_now,
    'window_days', v_days,
    'incidents', v_rows,
    'next_cursor', v_next
  );
END;
$$;

REVOKE ALL ON FUNCTION public.public_status_incidents_v1(integer, integer, timestamptz, uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.public_status_incidents_v1(integer, integer, timestamptz, uuid, text, text) TO service_role;
