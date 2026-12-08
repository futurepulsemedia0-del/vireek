/*
  # Live unit economics per account (/staff/unit-economics) - platform staff ONLY

  What already existed (NOT duplicated): cost_ledger (append-only variable cost, micro-USD, each row carries its
  basis estimated | provider_reported | invoiced), subscription_mrr_events (Stripe-derived MRR ledger),
  cogs_tenant_plan_v / plan_effective_tier() / cogs_assert_staff_month() (20290305000100), unit_economics_audit +
  log_unit_economics_change() (20281103000000).

  Gap this fills: cogs_* gives cost per tenant and a LIST-PRICE margin per plan; there is no per-account view of
  month revenue vs variable cost split by resource (voice minutes, STT, TTS, LLM tokens, SMS, ...), no flagging, and
  no configurable threshold.

  Adds
    unit_economics_settings            single-row staff setting: min_gross_margin_pct (NULL = no threshold set; only
                                       negative margins are flagged). NO default is invented. Audited via trigger.
    staff_set_min_gross_margin_pct()   staff-only write path (the table has no client write policy)
    staff_account_unit_economics(m)    jsonb: per-owner-account revenue + cost by bucket (each with its estimated part),
                                       cost sources by provider/basis, unmapped cost, truncation flag

  Revenue = Stripe ledger MRR in effect at month end (list price, no discounts/overage, one currency assumed) when the
  account has ledger events; otherwise the plan list price ONLY if a Stripe subscription id exists (basis
  list_price_estimate); unbilled accounts = 0; override-only / quoted accounts = NULL (unpriced), never 0.
  The margin formula itself lives in src/lib/accountUnitEconomics.ts (unit-tested), not here.

  Security: SECURITY DEFINER + is_vireek_staff(auth.uid()) inside (via cogs_assert_staff_month); RLS on the settings
  table; EXECUTE revoked from PUBLIC/anon. Idempotent. Requires 20281103000000, 20290301000100, 20290305000100.
  NOT EXECUTED in authoring (no Postgres in the sandbox): run on a staging copy first.
  Rollback: DROP FUNCTION public.staff_account_unit_economics(date); DROP FUNCTION public.staff_set_min_gross_margin_pct(numeric);
            DROP TRIGGER IF EXISTS trg_audit_unit_economics_settings ON public.unit_economics_settings;
            DROP TABLE public.unit_economics_settings;
*/

CREATE TABLE IF NOT EXISTS public.unit_economics_settings (
  id                   boolean PRIMARY KEY DEFAULT true CHECK (id),
  min_gross_margin_pct numeric(5,2) CHECK (min_gross_margin_pct IS NULL OR (min_gross_margin_pct >= 0 AND min_gross_margin_pct <= 100)),
  updated_by           uuid,
  updated_at           timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.unit_economics_settings (id) VALUES (true) ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.unit_economics_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS unit_economics_settings_staff_select ON public.unit_economics_settings;
CREATE POLICY unit_economics_settings_staff_select ON public.unit_economics_settings
  FOR SELECT TO authenticated USING (public.is_vireek_staff(auth.uid()));
REVOKE ALL ON public.unit_economics_settings FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.unit_economics_settings FROM authenticated;

DROP TRIGGER IF EXISTS trg_audit_unit_economics_settings ON public.unit_economics_settings;
CREATE TRIGGER trg_audit_unit_economics_settings AFTER INSERT OR UPDATE OR DELETE ON public.unit_economics_settings
  FOR EACH ROW EXECUTE FUNCTION public.log_unit_economics_change();

-- Staff-only write path. p_pct NULL clears the threshold. Returns the stored value.
CREATE OR REPLACE FUNCTION public.staff_set_min_gross_margin_pct(p_pct numeric)
RETURNS numeric
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_new numeric(5,2);
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_vireek_staff(auth.uid()) THEN
    RAISE EXCEPTION 'staff only' USING ERRCODE = '42501';
  END IF;
  IF p_pct IS NOT NULL AND (p_pct < 0 OR p_pct > 100) THEN
    RAISE EXCEPTION 'threshold must be between 0 and 100' USING ERRCODE = '22023';
  END IF;
  UPDATE public.unit_economics_settings
     SET min_gross_margin_pct = round(p_pct, 2), updated_by = auth.uid(), updated_at = now()
   WHERE id
  RETURNING min_gross_margin_pct INTO v_new;
  RETURN v_new;
END;
$$;

CREATE OR REPLACE FUNCTION public.staff_account_unit_economics(p_month date)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_month date := public.cogs_assert_staff_month(p_month);  -- staff check + month range check
  v_start timestamptz := v_month::timestamptz;
  v_end   timestamptz := (v_month + interval '1 month')::timestamptz;
  v_limit constant integer := 1000;
  v_min   numeric;
BEGIN
  SELECT s.min_gross_margin_pct INTO v_min FROM public.unit_economics_settings s WHERE s.id;

  RETURN (
    WITH c AS (
      SELECT l.account_id,
             CASE l.resource_type
               WHEN 'voice_minutes' THEN 'voice' WHEN 'stt' THEN 'stt' WHEN 'tts' THEN 'tts' WHEN 'llm_tokens' THEN 'llm'
               WHEN 'sms_segments' THEN 'sms' WHEN 'telephony' THEN 'telephony' ELSE 'other' END AS bucket,
             l.cost_micro,
             (l.basis = 'estimated') AS is_est
      FROM public.cost_ledger l
      WHERE l.occurred_at >= v_start AND l.occurred_at < v_end
    ),
    cost AS (
      SELECT account_id,
             coalesce(sum(cost_micro) FILTER (WHERE bucket = 'voice'), 0)::bigint AS voice_micro,
             coalesce(sum(cost_micro) FILTER (WHERE bucket = 'voice' AND is_est), 0)::bigint AS voice_est_micro,
             coalesce(sum(cost_micro) FILTER (WHERE bucket = 'stt'), 0)::bigint AS stt_micro,
             coalesce(sum(cost_micro) FILTER (WHERE bucket = 'stt' AND is_est), 0)::bigint AS stt_est_micro,
             coalesce(sum(cost_micro) FILTER (WHERE bucket = 'tts'), 0)::bigint AS tts_micro,
             coalesce(sum(cost_micro) FILTER (WHERE bucket = 'tts' AND is_est), 0)::bigint AS tts_est_micro,
             coalesce(sum(cost_micro) FILTER (WHERE bucket = 'llm'), 0)::bigint AS llm_micro,
             coalesce(sum(cost_micro) FILTER (WHERE bucket = 'llm' AND is_est), 0)::bigint AS llm_est_micro,
             coalesce(sum(cost_micro) FILTER (WHERE bucket = 'sms'), 0)::bigint AS sms_micro,
             coalesce(sum(cost_micro) FILTER (WHERE bucket = 'sms' AND is_est), 0)::bigint AS sms_est_micro,
             coalesce(sum(cost_micro) FILTER (WHERE bucket = 'telephony'), 0)::bigint AS telephony_micro,
             coalesce(sum(cost_micro) FILTER (WHERE bucket = 'telephony' AND is_est), 0)::bigint AS telephony_est_micro,
             coalesce(sum(cost_micro) FILTER (WHERE bucket = 'other'), 0)::bigint AS other_micro,
             coalesce(sum(cost_micro) FILTER (WHERE bucket = 'other' AND is_est), 0)::bigint AS other_est_micro,
             coalesce(sum(cost_micro), 0)::bigint AS total_micro,
             count(*)::bigint AS ledger_events
      FROM c
      WHERE account_id IS NOT NULL
      GROUP BY account_id
    ),
    last_state AS (
      SELECT DISTINCT ON (e.account_key) e.account_key, e.mrr_cents
      FROM public.subscription_mrr_events e
      WHERE e.event_at < v_end
      ORDER BY e.account_key, e.event_at DESC, e.ord DESC, e.id DESC
    ),
    has_ledger AS (
      SELECT DISTINCT e.account_key FROM public.subscription_mrr_events e
    ),
    base AS (
      SELECT tp.account_id,
             p.email,
             p.company_name,
             tp.plan_tier,
             CASE
               WHEN hl.account_key IS NOT NULL THEN coalesce(ls.mrr_cents, 0)
               WHEN btrim(coalesce(p.stripe_subscription_id, '')) <> '' AND tp.list_price_cents IS NOT NULL AND NOT tp.price_is_quoted THEN tp.list_price_cents
               WHEN btrim(coalesce(p.stripe_subscription_id, '')) <> '' OR p.plan_tier_override IS NOT NULL THEN NULL
               ELSE 0
             END::bigint AS revenue_cents,
             CASE
               WHEN hl.account_key IS NOT NULL THEN 'stripe_mrr'
               WHEN btrim(coalesce(p.stripe_subscription_id, '')) <> '' AND tp.list_price_cents IS NOT NULL AND NOT tp.price_is_quoted THEN 'list_price_estimate'
               WHEN btrim(coalesce(p.stripe_subscription_id, '')) <> '' OR p.plan_tier_override IS NOT NULL THEN 'unpriced'
               ELSE 'unbilled'
             END AS revenue_basis
      FROM public.cogs_tenant_plan_v tp
      JOIN public.profiles p ON p.id = tp.account_id
      LEFT JOIN has_ledger hl ON hl.account_key = p.stripe_customer_id
      LEFT JOIN last_state ls ON ls.account_key = p.stripe_customer_id
    ),
    joined AS (
      SELECT b.account_id, b.email, b.company_name, b.plan_tier, b.revenue_cents, b.revenue_basis,
             coalesce(k.voice_micro, 0) AS voice_micro, coalesce(k.voice_est_micro, 0) AS voice_est_micro,
             coalesce(k.stt_micro, 0) AS stt_micro, coalesce(k.stt_est_micro, 0) AS stt_est_micro,
             coalesce(k.tts_micro, 0) AS tts_micro, coalesce(k.tts_est_micro, 0) AS tts_est_micro,
             coalesce(k.llm_micro, 0) AS llm_micro, coalesce(k.llm_est_micro, 0) AS llm_est_micro,
             coalesce(k.sms_micro, 0) AS sms_micro, coalesce(k.sms_est_micro, 0) AS sms_est_micro,
             coalesce(k.telephony_micro, 0) AS telephony_micro, coalesce(k.telephony_est_micro, 0) AS telephony_est_micro,
             coalesce(k.other_micro, 0) AS other_micro, coalesce(k.other_est_micro, 0) AS other_est_micro,
             coalesce(k.total_micro, 0) AS total_micro,
             coalesce(k.ledger_events, 0) AS ledger_events
      FROM base b
      LEFT JOIN cost k ON k.account_id = b.account_id
    ),
    active_rows AS (
      SELECT * FROM joined WHERE total_micro <> 0 OR coalesce(revenue_cents, 0) > 0
    ),
    shown AS (
      SELECT * FROM active_rows ORDER BY total_micro DESC, revenue_cents DESC NULLS LAST, account_id LIMIT v_limit
    )
    SELECT jsonb_build_object(
      'month', v_month,
      'partial_month', now() < v_end,
      'min_gross_margin_pct', v_min,
      'accounts', coalesce((SELECT jsonb_agg(to_jsonb(s) ORDER BY s.total_micro DESC, s.account_id) FROM shown s), '[]'::jsonb),
      'accounts_with_activity', (SELECT count(*) FROM active_rows),
      'truncated', (SELECT count(*) FROM active_rows) > v_limit,
      'ledger_events', (SELECT count(*) FROM c),
      'unmapped_micro', coalesce((
        SELECT sum(x.cost_micro) FROM c x
        WHERE x.account_id IS NULL OR NOT EXISTS (SELECT 1 FROM base bb WHERE bb.account_id = x.account_id)
      ), 0)::bigint,
      'sources', coalesce((
        SELECT jsonb_agg(z ORDER BY z.cost_micro DESC, z.resource_type, z.provider, z.basis)
        FROM (
          SELECT l.resource_type, l.provider, l.basis,
                 coalesce(sum(l.cost_micro), 0)::bigint AS cost_micro, count(*)::bigint AS events
          FROM public.cost_ledger l
          WHERE l.occurred_at >= v_start AND l.occurred_at < v_end
          GROUP BY l.resource_type, l.provider, l.basis
        ) z
      ), '[]'::jsonb)
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.staff_set_min_gross_margin_pct(numeric) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.staff_account_unit_economics(date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_set_min_gross_margin_pct(numeric) TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_account_unit_economics(date) TO authenticated;
