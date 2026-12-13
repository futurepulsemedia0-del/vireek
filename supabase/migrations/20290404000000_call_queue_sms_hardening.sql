/*
  # Priority Call Queue — SMS hardening

  1. call_queue_sms_sends       one row per one-click text attempt. The unique
                                (user_id, idempotency_key) is the idempotency
                                guard: a retry with the same key can never
                                send a second text. Holds NO phone number and
                                NO message body (item_key + status only).
  2. call_queue_phone_is_known  true when a phone belongs to a contact of this
                                account (customers, calls, quotes, invoices,
                                memberships, revenue_recovery_events). Lets the
                                edge function refuse arbitrary destinations.
                                service_role only.

  Purely additive and idempotent. Written solely by the call-queue-sms edge
  function (service role); users can only read their own account's rows.
*/

CREATE TABLE IF NOT EXISTS call_queue_sms_sends (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,                        -- ACCOUNT OWNER id
  idempotency_key text NOT NULL CHECK (char_length(idempotency_key) BETWEEN 16 AND 80),
  item_key text NOT NULL CHECK (char_length(item_key) BETWEEN 3 AND 200),
  status text NOT NULL DEFAULT 'sending' CHECK (status IN ('sending', 'sent', 'deferred', 'failed')),
  failure_reason text CHECK (failure_reason IS NULL OR char_length(failure_reason) <= 64),
  send_at timestamptz,
  provider_sid text,
  performed_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT call_queue_sms_sends_idem UNIQUE (user_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_call_queue_sms_sends_item
  ON call_queue_sms_sends(user_id, item_key, created_at DESC);

ALTER TABLE call_queue_sms_sends ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_own_call_queue_sms_sends" ON call_queue_sms_sends;
CREATE POLICY "select_own_call_queue_sms_sends" ON call_queue_sms_sends
  FOR SELECT TO authenticated USING (user_id = public.get_account_owner_id());
-- No INSERT/UPDATE/DELETE policy: only the edge function (service role) writes.

CREATE OR REPLACE FUNCTION public.call_queue_phone_is_known(p_owner uuid, p_phone text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_key text := public.phone_key(p_phone);   -- last 10 digits (20270401000100_csr_screen_pop.sql)
BEGIN
  IF p_owner IS NULL OR v_key IS NULL OR length(v_key) < 10 THEN
    RETURN false;
  END IF;

  RETURN
    EXISTS (SELECT 1 FROM customers c WHERE c.user_id = p_owner AND public.phone_key(c.phone) = v_key)
    OR EXISTS (SELECT 1 FROM calls c WHERE c.user_id = p_owner AND public.phone_key(c.caller_phone) = v_key)
    OR EXISTS (SELECT 1 FROM quotes q WHERE q.user_id = p_owner AND public.phone_key(q.customer_phone) = v_key)
    OR EXISTS (SELECT 1 FROM invoices i WHERE i.user_id = p_owner AND public.phone_key(i.customer_phone) = v_key)
    OR EXISTS (SELECT 1 FROM memberships m WHERE m.user_id = p_owner AND public.phone_key(m.customer_phone) = v_key)
    OR EXISTS (SELECT 1 FROM revenue_recovery_events r WHERE r.user_id = p_owner AND public.phone_key(r.customer_phone) = v_key);
END;
$$;

REVOKE ALL ON FUNCTION public.call_queue_phone_is_known(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.call_queue_phone_is_known(uuid, text) TO service_role;
