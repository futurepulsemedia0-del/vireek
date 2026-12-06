/*
# Win/loss: pipeline stage at close

## Why
`win_loss_records` (20290305000000) already holds the closed-deal analysis: outcome, competitor, 1-5 reason codes from a
controlled list, notes. It did not record WHERE in the sales process a deal ended, so "we lose at proposal on price"
could not be counted. This migration EXTENDS that table; it does not add a second deal-outcomes table.

## What this adds (additive, no data is rewritten)
- win_loss_records.stage   pipeline stage the deal was in when it closed, NULL = unknown (all existing rows).
                           Same key format as crm_pipeline_stages.stage_key (20290306000100_sales_pipeline.sql):
                           lower-case letters, digits and underscores. The default keys are qualified, discovery_demo,
                           proposal, negotiation, contract_sent. There is deliberately NO foreign key: the pipeline
                           tables are tenant data in Vireek's own sales account and staff have no RLS access to them
                           (see docs/sales/pipeline.md); win/loss stays staff-only internal data.
- win_loss_summary         recreated with one more dimension, 'stage' (same columns as before; existing rows unchanged).
                           Still security_invoker = true, so the table's staff-only RLS applies to the caller.

## Security
No new table, policy or grant. The column is covered by the existing staff-only policies; the view keeps its
privileges (CREATE OR REPLACE) and its caller-rights behaviour.

## Requires
20290305000000_win_loss_records.sql.

## Rollback (manual; the column holds data, export it first)
-- Recreate the view without the 'stage' branch (copy it from 20290305000000_win_loss_records.sql), then:
ALTER TABLE public.win_loss_records DROP CONSTRAINT IF EXISTS win_loss_stage_format;
ALTER TABLE public.win_loss_records DROP COLUMN IF EXISTS stage;
*/

-- rollback: see the commented block above (recreate the old view first, then drop the constraint and the column).

DO $$
BEGIN
  IF to_regclass('public.win_loss_records') IS NULL OR to_regclass('public.win_loss_summary') IS NULL THEN
    RAISE EXCEPTION 'win_loss_stage: prerequisite missing (win_loss_records, win_loss_summary); run 20290305000000_win_loss_records.sql first';
  END IF;
END $$;

-- 1. Column ----------------------------------------------------------------------------------
ALTER TABLE public.win_loss_records ADD COLUMN IF NOT EXISTS stage text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'win_loss_stage_format' AND conrelid = 'public.win_loss_records'::regclass
  ) THEN
    ALTER TABLE public.win_loss_records
      ADD CONSTRAINT win_loss_stage_format CHECK (stage IS NULL OR stage ~ '^[a-z][a-z0-9_]{1,39}$');
  END IF;
END $$;

COMMENT ON COLUMN public.win_loss_records.stage IS 'Pipeline stage key when the deal closed (same format as crm_pipeline_stages.stage_key); NULL = unknown.';

-- 2. Aggregate view with a stage dimension -------------------------------------------------------
-- Identical to the original definition plus the final UNION ALL branch. A deal with several reasons is still counted
-- once under EACH reason; a stage appears once per deal.
CREATE OR REPLACE VIEW public.win_loss_summary
WITH (security_invoker = true) AS
WITH grouped AS (
  SELECT 'overall'::text AS dimension, 'all'::text AS bucket, w.outcome, w.deal_value_cents
    FROM public.win_loss_records w
  UNION ALL
  SELECT 'competitor'::text, coalesce(w.competitor_norm, '(none)'), w.outcome, w.deal_value_cents
    FROM public.win_loss_records w
  UNION ALL
  SELECT 'reason'::text, r.reason, w.outcome, w.deal_value_cents
    FROM public.win_loss_records w
    CROSS JOIN LATERAL unnest(w.reasons) AS r(reason)
  UNION ALL
  SELECT 'quarter'::text, to_char(w.closed_on, 'YYYY-"Q"Q'), w.outcome, w.deal_value_cents
    FROM public.win_loss_records w
  UNION ALL
  SELECT 'stage'::text, coalesce(w.stage, '(none)'), w.outcome, w.deal_value_cents
    FROM public.win_loss_records w
)
SELECT
  g.dimension,
  g.bucket,
  (count(*) FILTER (WHERE g.outcome = 'won'))::int AS wins,
  (count(*) FILTER (WHERE g.outcome = 'lost'))::int AS losses,
  (count(*) FILTER (WHERE g.outcome = 'no_decision'))::int AS no_decisions,
  (count(*) FILTER (WHERE g.outcome IN ('won', 'lost')))::int AS decided,
  CASE
    WHEN count(*) FILTER (WHERE g.outcome IN ('won', 'lost')) = 0 THEN NULL
    ELSE round(100.0 * (count(*) FILTER (WHERE g.outcome = 'won')) / (count(*) FILTER (WHERE g.outcome IN ('won', 'lost'))), 1)
  END AS win_rate_pct,
  coalesce(sum(g.deal_value_cents) FILTER (WHERE g.outcome = 'won'), 0)::bigint AS won_value_cents,
  coalesce(sum(g.deal_value_cents) FILTER (WHERE g.outcome = 'lost'), 0)::bigint AS lost_value_cents
FROM grouped g
GROUP BY g.dimension, g.bucket;

REVOKE ALL ON public.win_loss_summary FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.win_loss_summary TO authenticated;

COMMENT ON VIEW public.win_loss_summary IS 'Win/loss aggregates by overall / competitor / reason / quarter / stage. security_invoker: staff only through the table RLS.';
