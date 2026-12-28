-- One live SLA credit per breach (blocks double clicks and concurrent approvals).
-- Fails without changing data if duplicates already exist; find them with:
--   SELECT breach_id, count(*) FROM public.agreement_claims
--   WHERE claim_type = 'sla_credit' AND status <> 'denied' AND breach_id IS NOT NULL
--   GROUP BY breach_id HAVING count(*) > 1;
-- Rollback: DROP INDEX IF EXISTS public.agreement_claims_one_sla_credit_per_breach;
CREATE UNIQUE INDEX IF NOT EXISTS agreement_claims_one_sla_credit_per_breach
  ON public.agreement_claims (breach_id)
  WHERE claim_type = 'sla_credit' AND status <> 'denied' AND breach_id IS NOT NULL;
