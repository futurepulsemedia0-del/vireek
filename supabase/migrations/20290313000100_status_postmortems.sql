/*
  # Post-incident summaries (staff-authored) for the public status page

  ## What this adds
    status_incident_postmortems   one summary per incident: summary, root cause, customer impact, follow-ups.
                                  status draft -> published. Written ONLY through the staff RPCs below.
    status_postmortems_public     the only thing the public can read: published summaries of RESOLVED incidents of
                                  the last 90 days, with exactly the public columns (no author or reviewer ids).
    staff_list_postmortem_candidates(), staff_save_postmortem(), staff_publish_postmortem()

  ## Rules enforced in the database
    1. Only Vireek staff (is_vireek_staff) can read the table or call the RPCs. Anonymous visitors see the view only.
    2. Editing a published summary puts it back to draft (it disappears from the public page until re-published),
       so the public never sees text nobody reviewed after the last change.
    3. Publishing needs: incident resolved; summary, root cause and customer impact filled in.
    4. MAJOR-impact incidents: the person who published must not be the person who last edited (four eyes).
    5. A published text cannot contain an email address, a UUID, a long digit run (phone / account numbers) or a link.
       The CHECK is on the table, so no code path can bypass it.
    6. Nothing here invents data: no incident, no row, no public summary.

  Requires: status_incidents (20271102000000), public.is_vireek_staff(uuid). Idempotent.
  Rollback: DROP VIEW public.status_postmortems_public; then DROP TABLE public.status_incident_postmortems CASCADE;
            and drop the three staff_* functions and status_postmortem_text_ok(text).
*/

CREATE OR REPLACE FUNCTION public.status_postmortem_text_ok(p text)
RETURNS boolean
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT p IS NOT NULL
     AND p !~* '[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}'
     AND p !~* '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
     AND p !~ '[0-9][0-9 ().-]{8,}[0-9]'
     AND p !~* '(https?://|www\.)';
$$;

CREATE TABLE IF NOT EXISTS public.status_incident_postmortems (
  incident_id     uuid PRIMARY KEY REFERENCES public.status_incidents (id) ON DELETE CASCADE,
  summary         text NOT NULL,
  root_cause      text NOT NULL DEFAULT '',
  customer_impact text NOT NULL DEFAULT '',
  follow_ups      text NOT NULL DEFAULT '',
  status          text NOT NULL DEFAULT 'draft',
  author_id       uuid NOT NULL,
  updated_by      uuid NOT NULL,
  published_by    uuid,
  published_at    timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sip_status_check CHECK (status IN ('draft', 'published')),
  CONSTRAINT sip_summary_len  CHECK (char_length(btrim(summary)) BETWEEN 1 AND 1500),
  CONSTRAINT sip_cause_len    CHECK (char_length(root_cause) <= 2000),
  CONSTRAINT sip_impact_len   CHECK (char_length(customer_impact) <= 1500),
  CONSTRAINT sip_followups_len CHECK (char_length(follow_ups) <= 2000),
  CONSTRAINT sip_published_consistency
    CHECK ((status = 'published') = (published_by IS NOT NULL AND published_at IS NOT NULL)),
  CONSTRAINT sip_published_complete
    CHECK (status <> 'published'
           OR (char_length(btrim(summary)) >= 20 AND char_length(btrim(root_cause)) >= 20 AND char_length(btrim(customer_impact)) >= 10)),
  CONSTRAINT sip_published_public_safe
    CHECK (status <> 'published'
           OR (public.status_postmortem_text_ok(summary) AND public.status_postmortem_text_ok(root_cause)
               AND public.status_postmortem_text_ok(customer_impact) AND public.status_postmortem_text_ok(follow_ups)))
);

CREATE INDEX IF NOT EXISTS idx_sip_published ON public.status_incident_postmortems (published_at DESC) WHERE status = 'published';

ALTER TABLE public.status_incident_postmortems ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS sip_staff_select ON public.status_incident_postmortems;
CREATE POLICY sip_staff_select ON public.status_incident_postmortems FOR SELECT TO authenticated
  USING ((SELECT public.is_vireek_staff((SELECT auth.uid()))));
REVOKE ALL ON public.status_incident_postmortems FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.status_incident_postmortems TO authenticated;

-- Public read model: published + resolved + last 90 days. Runs with the view owner's rights (security_invoker off) so
-- anon needs no access to the base table, and it exposes no person identifiers.
CREATE OR REPLACE VIEW public.status_postmortems_public WITH (security_barrier = true) AS
SELECT i.id AS incident_id, i.title, i.component_id, i.impact, i.started_at, i.resolved_at,
       p.summary, p.root_cause, p.customer_impact, p.follow_ups, p.published_at
  FROM public.status_incident_postmortems p
  JOIN public.status_incidents i ON i.id = p.incident_id
 WHERE p.status = 'published'
   AND i.status = 'resolved'
   AND i.resolved_at IS NOT NULL
   AND i.resolved_at >= now() - interval '90 days';
REVOKE ALL ON public.status_postmortems_public FROM PUBLIC;
GRANT SELECT ON public.status_postmortems_public TO anon, authenticated;

-- Staff RPCs ---------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.staff_postmortem_audit(p_action text, p_incident uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  -- The platform audit log is used when it exists; its absence must never block the change.
  IF to_regprocedure('public.log_audit_event(uuid,text,text,text)') IS NOT NULL THEN
    EXECUTE 'SELECT public.log_audit_event($1, $2, $3, $4)' USING auth.uid(), p_action, 'status_incident_postmortems', p_incident::text;
  END IF;
EXCEPTION WHEN OTHERS THEN
  NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.staff_list_postmortem_candidates(p_limit integer DEFAULT 30)
RETURNS TABLE (
  incident_id uuid, title text, impact text, component_id text, incident_status text,
  started_at timestamptz, resolved_at timestamptz,
  pm_status text, summary text, root_cause text, customer_impact text, follow_ups text,
  updated_by uuid, updated_at timestamptz, published_at timestamptz
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT public.is_vireek_staff(auth.uid()) THEN
    RAISE EXCEPTION 'Staff only' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT i.id, i.title, i.impact, i.component_id, i.status, i.started_at, i.resolved_at,
         p.status, p.summary, p.root_cause, p.customer_impact, p.follow_ups, p.updated_by, p.updated_at, p.published_at
    FROM public.status_incidents i
    LEFT JOIN public.status_incident_postmortems p ON p.incident_id = i.id
   WHERE i.started_at >= now() - interval '180 days'
   ORDER BY i.started_at DESC, i.id DESC
   LIMIT LEAST(GREATEST(COALESCE(p_limit, 30), 1), 100);
END;
$$;

CREATE OR REPLACE FUNCTION public.staff_save_postmortem(
  p_incident uuid, p_summary text, p_root_cause text, p_customer_impact text, p_follow_ups text
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL OR NOT public.is_vireek_staff(v_uid) THEN
    RAISE EXCEPTION 'Staff only' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.status_incidents WHERE id = p_incident) THEN
    RAISE EXCEPTION 'Incident not found' USING ERRCODE = 'P0002';
  END IF;
  IF p_summary IS NULL OR char_length(btrim(p_summary)) = 0 THEN
    RAISE EXCEPTION 'A summary is required' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.status_incident_postmortems
    (incident_id, summary, root_cause, customer_impact, follow_ups, status, author_id, updated_by)
  VALUES
    (p_incident, btrim(p_summary), btrim(COALESCE(p_root_cause, '')), btrim(COALESCE(p_customer_impact, '')),
     btrim(COALESCE(p_follow_ups, '')), 'draft', v_uid, v_uid)
  ON CONFLICT (incident_id) DO UPDATE
    SET summary = EXCLUDED.summary, root_cause = EXCLUDED.root_cause, customer_impact = EXCLUDED.customer_impact,
        follow_ups = EXCLUDED.follow_ups, status = 'draft', published_by = NULL, published_at = NULL,
        updated_by = v_uid, updated_at = now();

  PERFORM public.staff_postmortem_audit('status_postmortem.save', p_incident);
  RETURN 'draft';
END;
$$;

CREATE OR REPLACE FUNCTION public.staff_publish_postmortem(p_incident uuid, p_publish boolean)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_uid uuid := auth.uid();
  i public.status_incidents%ROWTYPE;
  p public.status_incident_postmortems%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT public.is_vireek_staff(v_uid) THEN
    RAISE EXCEPTION 'Staff only' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO p FROM public.status_incident_postmortems WHERE incident_id = p_incident FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Write the summary first' USING ERRCODE = 'P0002';
  END IF;

  IF p_publish IS NOT TRUE THEN
    UPDATE public.status_incident_postmortems
       SET status = 'draft', published_by = NULL, published_at = NULL, updated_at = now()
     WHERE incident_id = p_incident;
    PERFORM public.staff_postmortem_audit('status_postmortem.unpublish', p_incident);
    RETURN 'draft';
  END IF;

  SELECT * INTO i FROM public.status_incidents WHERE id = p_incident;
  IF i.status <> 'resolved' OR i.resolved_at IS NULL THEN
    RAISE EXCEPTION 'The incident must be resolved before its summary is published' USING ERRCODE = 'P0001';
  END IF;
  IF i.impact = 'major' AND p.updated_by = v_uid THEN
    RAISE EXCEPTION 'A major incident summary must be published by someone other than its last editor' USING ERRCODE = '42501';
  END IF;

  -- The table CHECKs (complete + public-safe text) reject the update with 23514 if the text is not publishable.
  UPDATE public.status_incident_postmortems
     SET status = 'published', published_by = v_uid, published_at = now(), updated_at = now()
   WHERE incident_id = p_incident;
  PERFORM public.staff_postmortem_audit('status_postmortem.publish', p_incident);
  RETURN 'published';
END;
$$;

REVOKE ALL ON FUNCTION public.status_postmortem_text_ok(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.status_postmortem_text_ok(text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.staff_postmortem_audit(text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.staff_list_postmortem_candidates(integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.staff_save_postmortem(uuid, text, text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.staff_publish_postmortem(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_list_postmortem_candidates(integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_save_postmortem(uuid, text, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_publish_postmortem(uuid, boolean) TO authenticated;
