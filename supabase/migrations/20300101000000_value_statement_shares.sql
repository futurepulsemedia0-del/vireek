-- Expiring, revocable share links for the value statement. Totals are computed here, never sent by the client.
CREATE TABLE IF NOT EXISTS public.value_statement_shares (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  token_hash bytea NOT NULL UNIQUE,
  snapshot jsonb NOT NULL,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_value_shares_user ON public.value_statement_shares (user_id);
ALTER TABLE public.value_statement_shares ENABLE ROW LEVEL SECURITY; -- no policies: RPC access only
REVOKE ALL ON public.value_statement_shares FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.value_share_create(p_month date, p_timezone text, p_currency text, p_days int)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  v_from timestamptz; v_to timestamptz; v_snap jsonb;
BEGIN
  IF v_uid IS NULL OR NOT EXISTS (SELECT 1 FROM profiles WHERE id = v_uid) THEN RAISE EXCEPTION 'not_allowed'; END IF;
  IF p_days NOT IN (7, 30) OR p_currency !~ '^[A-Z]{3}$' OR p_month <> date_trunc('month', p_month)::date
     OR NOT EXISTS (SELECT 1 FROM pg_timezone_names WHERE name = p_timezone) THEN RAISE EXCEPTION 'invalid_input'; END IF;
  IF (SELECT count(*) FROM value_statement_shares WHERE user_id = v_uid AND revoked_at IS NULL AND expires_at > now()) >= 20
     THEN RAISE EXCEPTION 'too_many_links'; END IF;
  v_from := p_month::timestamp AT TIME ZONE p_timezone;
  v_to := (p_month + interval '1 month')::timestamp AT TIME ZONE p_timezone;

  WITH live AS (
    SELECT e.* FROM value_events e
    WHERE e.user_id = v_uid AND e.occurred_at >= v_from AND e.occurred_at < v_to
      AND COALESCE((SELECT r.decision FROM value_event_reviews r WHERE r.value_event_id = e.id AND r.user_id = v_uid
                    ORDER BY r.decided_at DESC LIMIT 1), '') <> 'not_due_to_vireek'
      -- same window as the dashboard (trailing 12 months) for supersession
      AND NOT (e.confidence = 'estimated' AND EXISTS (
        SELECT 1 FROM value_events m WHERE m.user_id = v_uid AND m.confidence = 'measured' AND m.type = e.type
          AND m.supersedes_ref = e.evidence_ref AND m.occurred_at < v_to AND m.occurred_at >= v_from - interval '11 months'))
  )
  SELECT jsonb_build_object(
    'company', (SELECT company_name FROM profiles WHERE id = v_uid),
    'month', to_char(p_month, 'YYYY-MM'), 'currency', p_currency,
    'measured', COALESCE(sum(amount) FILTER (WHERE confidence = 'measured' AND currency = p_currency), 0),
    'estimated', COALESCE(sum(amount) FILTER (WHERE confidence = 'estimated' AND currency = p_currency), 0),
    'minutes', COALESCE(sum(amount) FILTER (WHERE unit = 'minutes'), 0),
    'lines', (SELECT COALESCE(jsonb_agg(jsonb_build_object('feature', source_feature, 'cents', c) ORDER BY c DESC), '[]'::jsonb)
              FROM (SELECT source_feature, sum(amount) c FROM live WHERE confidence = 'measured' AND currency = p_currency GROUP BY 1) x)
  ) INTO v_snap FROM live;

  INSERT INTO value_statement_shares (user_id, token_hash, snapshot, expires_at)
  VALUES (v_uid, sha256(convert_to(v_token, 'UTF8')), v_snap, now() + make_interval(days => p_days));
  RETURN v_token;
END $$;

CREATE OR REPLACE FUNCTION public.value_share_read(p_token text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT snapshot || jsonb_build_object('created_at', created_at, 'expires_at', expires_at)
  FROM value_statement_shares
  WHERE token_hash = sha256(convert_to(p_token, 'UTF8')) AND revoked_at IS NULL AND expires_at > now()
$$;

CREATE OR REPLACE FUNCTION public.value_share_revoke_all()
RETURNS int LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
  WITH u AS (UPDATE value_statement_shares SET revoked_at = now() WHERE user_id = auth.uid() AND revoked_at IS NULL RETURNING 1)
  SELECT count(*)::int FROM u
$$;

REVOKE ALL ON FUNCTION public.value_share_create(date, text, text, int), public.value_share_read(text), public.value_share_revoke_all() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.value_share_create(date, text, text, int), public.value_share_revoke_all() TO authenticated;
GRANT EXECUTE ON FUNCTION public.value_share_read(text) TO anon, authenticated;
