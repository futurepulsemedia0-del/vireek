/*
  # Rule of 40 and Magic Number inputs (internal, platform staff ONLY)

  Definitions and edge cases: docs/finance/metrics-definitions.md. Ratios are computed in src/lib/growth/saasMetrics.ts
  (one place); this migration only supplies RECORDED raw numbers. Nothing here divides, so nothing here can invent a value.

  What already existed and is reused, not duplicated: metrics_mrr_monthly_v (ARR = MRR x 12 from subscription_facts),
  growth_marketing_spend (staff-entered S&M spend per channel / month / currency), _growth_assert_staff, _growth_assert_range.
  NRR, GRR and CAC payback already exist in metrics_retention_monthly_v / metrics_cac_payback_monthly_v (20290307000100).

  What this adds (the gap)
    growth_profit_margin_inputs     one staff-entered profit margin per month. The repository holds NO operating-cost or
                                    profit ledger (cost_ledger is provider usage cost only), so the profit half of the
                                    Rule of 40 cannot be derived. Until a month is entered, the metric is "insufficient data".
    metrics_rule40_magic_inputs_v   month x currency: ARR now, ARR 12 months ago, ARR 3 months ago, spend of the PRIOR
                                    quarter (sum and number of months that have a row), profit margin. NULL = not recorded.
    staff_metrics_rule40_magic()    staff report (is_vireek_staff checked inside, access written to staff_audit_log)
    staff_growth_profit_margin_upsert() / _delete()   staff writes, audited

  Access: no grants to anon / authenticated on the table or the view; the RPCs check is_vireek_staff. Idempotent.
  Requires: 20281104000000 (growth_marketing_spend, _growth_assert_*), 20290307000100 (metrics_mrr_monthly_v).

  NOT EXECUTED. No Postgres was available when this was written. Run supabase/tests/database/saas_rule40_magic_number.test.sql
  on a local or staging database before release [VERIFY]. Month grid performance is unmeasured at production scale [VERIFY].

  ROLLBACK (the table holds only hand-entered margins; export first if any were entered):
    DROP FUNCTION IF EXISTS public.staff_growth_profit_margin_delete(date);
    DROP FUNCTION IF EXISTS public.staff_growth_profit_margin_upsert(date, integer, text, text);
    DROP FUNCTION IF EXISTS public.staff_metrics_rule40_magic(date, date);
    DROP VIEW IF EXISTS public.metrics_rule40_magic_inputs_v;
    DROP TABLE IF EXISTS public.growth_profit_margin_inputs;
*/

-- =====================================================================
-- 1) Manual profit margin, one row per month
--    margin_bp: basis points of revenue; negative = loss. Range -1000% .. +100% (outside is a typing error).
--    basis    : which profit measure the owner used. Stored so a reader knows what the "40" is made of.
-- =====================================================================
CREATE TABLE IF NOT EXISTS public.growth_profit_margin_inputs (
  month      date PRIMARY KEY CHECK (month = date_trunc('month', month)::date),
  margin_bp  integer NOT NULL CHECK (margin_bp BETWEEN -100000 AND 10000),
  basis      text NOT NULL CHECK (basis IN ('operating', 'ebitda', 'fcf')),
  note       text CHECK (note IS NULL OR char_length(note) <= 300),
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.growth_profit_margin_inputs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.growth_profit_margin_inputs FROM PUBLIC, anon, authenticated;

-- =====================================================================
-- 2) Raw inputs per month x currency
--    prior quarter relative to month m = months m-5, m-4, m-3 (Magic Number divides by the spend of the quarter BEFORE the
--    quarter that ends in m). prior_quarter_spend_months counts months that have a spend row, so a missing month is
--    visible instead of silently lowering the sum.
--    Year-ago / prior-quarter ARR are NULL when the ledger has no row for that month (history too short).
-- =====================================================================
CREATE OR REPLACE VIEW public.metrics_rule40_magic_inputs_v WITH (security_invoker = true) AS
WITH spend AS (
  SELECT s.month, s.currency, sum(s.amount_cents)::bigint AS spend_cents
  FROM public.growth_marketing_spend s
  GROUP BY s.month, s.currency
)
SELECT
  m.month,
  m.currency,
  m.arr_cents,
  y.arr_cents AS arr_year_ago_cents,
  q.arr_cents AS arr_prior_quarter_cents,
  ps.spend_cents AS prior_quarter_spend_cents,
  coalesce(ps.spend_months, 0)::integer AS prior_quarter_spend_months,
  p.margin_bp AS profit_margin_bp,
  p.basis AS profit_margin_basis,
  m.is_partial
FROM public.metrics_mrr_monthly_v m
LEFT JOIN public.metrics_mrr_monthly_v y
  ON y.currency = m.currency AND y.month = (m.month - make_interval(months => 12))::date
LEFT JOIN public.metrics_mrr_monthly_v q
  ON q.currency = m.currency AND q.month = (m.month - make_interval(months => 3))::date
LEFT JOIN LATERAL (
  SELECT sum(s.spend_cents)::bigint AS spend_cents, count(*) AS spend_months
  FROM spend s
  WHERE s.currency = m.currency
    AND s.month >= (m.month - make_interval(months => 5))::date
    AND s.month <= (m.month - make_interval(months => 3))::date
) ps ON true
LEFT JOIN public.growth_profit_margin_inputs p ON p.month = m.month;

REVOKE ALL ON public.metrics_rule40_magic_inputs_v FROM PUBLIC, anon, authenticated;

-- =====================================================================
-- 3) Staff report
-- =====================================================================
CREATE OR REPLACE FUNCTION public.staff_metrics_rule40_magic(p_from date, p_to date)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE v_inputs jsonb; v_margins jsonb; v_spend_rows bigint; v_history timestamptz;
BEGIN
  PERFORM public._growth_assert_staff('metrics_rule40_magic');
  PERFORM public._growth_assert_range(p_from, p_to);

  SELECT coalesce(jsonb_agg(to_jsonb(i) ORDER BY i.month, i.currency), '[]'::jsonb) INTO v_inputs
  FROM public.metrics_rule40_magic_inputs_v i
  WHERE i.month >= date_trunc('month', p_from)::date AND i.month <= p_to;

  SELECT coalesce(jsonb_agg(jsonb_build_object('month', g.month, 'margin_bp', g.margin_bp, 'basis', g.basis, 'note', g.note)
                            ORDER BY g.month DESC), '[]'::jsonb) INTO v_margins
  FROM public.growth_profit_margin_inputs g
  WHERE g.month >= date_trunc('month', p_from)::date AND g.month <= p_to;

  SELECT count(*) INTO v_spend_rows FROM public.growth_marketing_spend;
  SELECT min(occurred_at) INTO v_history FROM public.subscription_facts;

  RETURN jsonb_build_object(
    'generated_at', now(), 'from', p_from, 'to', p_to,
    'basis', 'subscription_facts ARR (MRR x 12), growth_marketing_spend (manual), growth_profit_margin_inputs (manual); UTC months; per currency, no conversion; NULL = not recorded',
    'inputs', v_inputs, 'margins', v_margins,
    'health', jsonb_build_object('history_start', v_history, 'spend_rows', v_spend_rows)
  );
END;
$$;

-- =====================================================================
-- 4) Staff writes (audited through _growth_assert_staff(..., 'write'))
-- =====================================================================
CREATE OR REPLACE FUNCTION public.staff_growth_profit_margin_upsert(p_month date, p_margin_bp integer, p_basis text, p_note text)
RETURNS date
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE v_month date; v_basis text := lower(btrim(coalesce(p_basis, '')));
BEGIN
  PERFORM public._growth_assert_staff('growth_profit_margin', 'write');
  IF p_month IS NULL THEN RAISE EXCEPTION 'invalid_month' USING ERRCODE = '22023'; END IF;
  v_month := date_trunc('month', p_month)::date;
  IF v_month > date_trunc('month', now() AT TIME ZONE 'UTC')::date THEN RAISE EXCEPTION 'month_in_future' USING ERRCODE = '22023'; END IF;
  IF p_margin_bp IS NULL OR p_margin_bp < -100000 OR p_margin_bp > 10000 THEN RAISE EXCEPTION 'invalid_margin' USING ERRCODE = '22023'; END IF;
  IF v_basis NOT IN ('operating', 'ebitda', 'fcf') THEN RAISE EXCEPTION 'invalid_basis' USING ERRCODE = '22023'; END IF;
  IF p_note IS NOT NULL AND char_length(btrim(p_note)) > 300 THEN RAISE EXCEPTION 'note_too_long' USING ERRCODE = '22023'; END IF;

  INSERT INTO public.growth_profit_margin_inputs (month, margin_bp, basis, note, updated_by)
  VALUES (v_month, p_margin_bp, v_basis, nullif(btrim(p_note), ''), auth.uid())
  ON CONFLICT (month)
  DO UPDATE SET margin_bp = EXCLUDED.margin_bp, basis = EXCLUDED.basis, note = EXCLUDED.note,
                updated_by = EXCLUDED.updated_by, updated_at = now();
  RETURN v_month;
END;
$$;

CREATE OR REPLACE FUNCTION public.staff_growth_profit_margin_delete(p_month date)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  PERFORM public._growth_assert_staff('growth_profit_margin', 'write');
  IF p_month IS NULL THEN RAISE EXCEPTION 'invalid_month' USING ERRCODE = '22023'; END IF;
  DELETE FROM public.growth_profit_margin_inputs WHERE month = date_trunc('month', p_month)::date;
  RETURN FOUND;
END;
$$;

REVOKE ALL ON FUNCTION public.staff_metrics_rule40_magic(date, date) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.staff_growth_profit_margin_upsert(date, integer, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.staff_growth_profit_margin_delete(date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_metrics_rule40_magic(date, date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_growth_profit_margin_upsert(date, integer, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_growth_profit_margin_delete(date) TO authenticated;
