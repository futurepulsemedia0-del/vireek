/*
  # Voice: caller phone context (phone_key matching)

  The assistant-request handler (vapi-webhook) builds two prompt blocks from the caller's number: the customer type / SLA
  line (latest job) and the customer-memory facts. Both used `eq(customer_phone, <number as Vapi sent it>)`, so a stored
  "(555) 010-2030" never matched "+15550102030". This function matches with public.phone_key() (last 10 digits, same
  convention and same indexes as csr_screen_pop) in ONE round trip.

  Design notes
  - SECURITY DEFINER + service_role only: the caller is the webhook, which already resolved the tenant. p_owner is
    trusted only because authenticated/anon/PUBLIC cannot execute this function.
  - Returns the minimum the prompt may contain: customer_type, sla_response_hours, and memory facts of the two low-risk
    categories (preference, recurring_issue). access_info / property_detail / note never leave the database here.
    contract_reference is not returned (it is an identifier the voice agent does not need).
  - Newest scheduled job first with NULLS LAST (the previous query ordered DESC with default NULLS FIRST, so an
    unscheduled job could shadow the real latest one).
  - Rollback: DROP FUNCTION public.voice_caller_phone_context(uuid, text); DROP INDEX public.idx_customer_memory_phone_key;
*/

CREATE INDEX IF NOT EXISTS idx_customer_memory_phone_key
  ON public.customer_memory (user_id, public.phone_key(customer_phone), created_at DESC);

CREATE OR REPLACE FUNCTION public.voice_caller_phone_context(p_owner uuid, p_phone text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_key text := public.phone_key(p_phone);
  v_type text;
  v_sla numeric;
  v_memories jsonb;
BEGIN
  IF p_owner IS NULL OR v_key IS NULL THEN
    RETURN jsonb_build_object('customer_type', NULL, 'sla_response_hours', NULL, 'memories', '[]'::jsonb);
  END IF;

  SELECT j.customer_type, j.sla_response_hours
    INTO v_type, v_sla
    FROM public.jobs j
   WHERE j.user_id = p_owner
     AND public.phone_key(j.customer_phone) = v_key
   ORDER BY j.scheduled_datetime DESC NULLS LAST, j.id
   LIMIT 1;

  SELECT COALESCE(jsonb_agg(jsonb_build_object('fact', m.fact, 'category', m.category) ORDER BY m.created_at DESC), '[]'::jsonb)
    INTO v_memories
    FROM (
      SELECT cm.fact, cm.category, cm.created_at
        FROM public.customer_memory cm
       WHERE cm.user_id = p_owner
         AND public.phone_key(cm.customer_phone) = v_key
         AND cm.category IN ('preference', 'recurring_issue')
       ORDER BY cm.created_at DESC
       LIMIT 12
    ) m;

  RETURN jsonb_build_object('customer_type', v_type, 'sla_response_hours', v_sla, 'memories', v_memories);
END
$$;

REVOKE ALL ON FUNCTION public.voice_caller_phone_context(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.voice_caller_phone_context(uuid, text) TO service_role;
