-- Fallback e-mail providers (Brevo, Mailjet): send ledger, quota counters and a bounce blocklist.
-- Used only by the service role. Recipient addresses are never stored in clear text here.

CREATE TABLE IF NOT EXISTS public.mail_failover_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  provider text NOT NULL CHECK (provider IN ('brevo', 'mailjet')),
  stream text NOT NULL,
  idempotency_key text,
  recipients integer NOT NULL CHECK (recipients > 0),
  status text NOT NULL DEFAULT 'sending' CHECK (status IN ('sending', 'sent', 'rejected', 'unknown')),
  provider_message_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS mail_failover_log_quota_idx ON public.mail_failover_log (provider, created_at);
-- A rejected attempt may be repeated; anything that may have left may not.
CREATE UNIQUE INDEX IF NOT EXISTS mail_failover_log_idem_idx ON public.mail_failover_log (idempotency_key)
  WHERE idempotency_key IS NOT NULL AND status <> 'rejected';

CREATE TABLE IF NOT EXISTS public.mail_blocklist (
  email_hash text PRIMARY KEY CHECK (email_hash ~ '^[0-9a-f]{64}$'),
  reason text NOT NULL CHECK (reason IN ('bounce', 'complaint')),
  provider text NOT NULL CHECK (provider IN ('brevo', 'mailjet')),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.mail_failover_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mail_blocklist ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.mail_failover_log, public.mail_blocklist FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.mail_failover_claim(
  p_provider text, p_stream text, p_key text, p_emails text[], p_daily integer, p_monthly integer
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_count integer := cardinality(p_emails);
  v_day timestamptz := date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
  v_month timestamptz := date_trunc('month', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
  v_used_day bigint;
  v_used_month bigint;
  v_prev public.mail_failover_log%ROWTYPE;
  v_id bigint;
BEGIN
  IF EXISTS (SELECT 1 FROM email_suppressions s
             WHERE s.email = ANY (p_emails) AND s.reason IN ('bounce', 'complaint'))
     OR EXISTS (SELECT 1 FROM mail_blocklist b, unnest(p_emails) e
                WHERE b.email_hash = encode(sha256(convert_to(e, 'UTF8')), 'hex')) THEN
    RETURN jsonb_build_object('decision', 'blocked');
  END IF;

  -- One claim at a time, so parallel functions can neither overshoot a quota nor double-send a key.
  PERFORM pg_advisory_xact_lock(hashtext('mail_failover'));

  IF p_key IS NOT NULL THEN
    SELECT * INTO v_prev FROM mail_failover_log WHERE idempotency_key = p_key AND status <> 'rejected';
    IF FOUND THEN
      IF v_prev.status = 'sent' THEN
        RETURN jsonb_build_object('decision', 'duplicate', 'message_id', v_prev.provider_message_id);
      END IF;
      RETURN jsonb_build_object('decision', 'busy');
    END IF;
  END IF;

  SELECT coalesce(sum(recipients) FILTER (WHERE created_at >= v_day), 0), coalesce(sum(recipients), 0)
    INTO v_used_day, v_used_month
    FROM mail_failover_log
   WHERE provider = p_provider AND status <> 'rejected' AND created_at >= v_month;

  IF v_used_day + v_count > p_daily OR v_used_month + v_count > p_monthly THEN
    RETURN jsonb_build_object('decision', 'quota');
  END IF;

  INSERT INTO mail_failover_log (provider, stream, idempotency_key, recipients)
  VALUES (p_provider, p_stream, p_key, v_count) RETURNING id INTO v_id;
  RETURN jsonb_build_object('decision', 'go', 'id', v_id, 'first_today', v_used_day = 0);
END $$;

CREATE OR REPLACE FUNCTION public.mail_failover_finish(p_id bigint, p_status text, p_message_id text)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE mail_failover_log SET status = p_status, provider_message_id = p_message_id WHERE id = p_id;
$$;

CREATE OR REPLACE FUNCTION public.mail_block(p_email text, p_reason text, p_provider text)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO mail_blocklist (email_hash, reason, provider)
  VALUES (encode(sha256(convert_to(lower(trim(p_email)), 'UTF8')), 'hex'), p_reason, p_provider)
  ON CONFLICT (email_hash) DO UPDATE SET reason = excluded.reason, provider = excluded.provider;
$$;

REVOKE ALL ON FUNCTION public.mail_failover_claim(text, text, text, text[], integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mail_failover_finish(bigint, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mail_block(text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mail_failover_claim(text, text, text, text[], integer, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.mail_failover_finish(bigint, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.mail_block(text, text, text) TO service_role;
