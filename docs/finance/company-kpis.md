# Company KPIs and per-account unit economics (staff only)

Pages: `/staff/company-kpis`, `/staff/unit-economics`. Formulas live in `src/lib/companyKpis.ts` and `src/lib/accountUnitEconomics.ts` (unit-tested); SQL only selects.

## Sources
- Revenue: `subscription_mrr_events` (Stripe webhook ledger). List price x quantity, normalised to a month. No discounts, no overage, no tax; currency is not tracked, so one currency (USD) is assumed. TODO(owner): confirm all Stripe prices are USD.
- Cost: `cost_ledger` (append-only, micro-USD). Each row has a basis: `estimated`, `provider_reported` or `invoiced`. Corrections are included as posted. Fixed/shared costs (phone numbers, hosting, support, payment fees) are NOT in the ledger and are excluded, so margins are variable-cost margins.

## Definitions (UTC calendar month [start, end))
- MRR: sum of account MRR at month end. New MRR: accounts not paying at start, paying at end. Churned MRR: start MRR of accounts paying at start and not at end.
- Logo churn: churned logos / logos paying at start. Active accounts: paying at end.
- Trial -> paid: first `trialing` event of an account inside the month; converted = later positive MRR, lost = canceled/deleted/unpaid/incomplete_expired, pending = neither. Rate = converted / (converted + lost). Accounts already paying before the trial are excluded.
- AI cost per account: `llm_tokens` cost / active paying accounts.
- Gross margin: (MRR - variable cost) / MRR. Per account: (month-end MRR - month cost) / MRR.
- A figure that cannot be computed is "No data" with a reason, never 0. If the ledger starts after the month began, new/churned/logo churn are "No data".
- In-progress month: cost is month to date, margin is provisional.

## Account revenue basis
`stripe_mrr` (ledger events exist) > `list_price_estimate` (Stripe subscription id but no events; ESTIMATE) > `unbilled` (0) > `unpriced` (quoted/override, unknown).

## Flags
negative (< 0), below_threshold (< configured minimum, strict), no_revenue (cost with revenue 0). Threshold = `unit_economics_settings.min_gross_margin_pct`, empty by default. TODO(owner): choose the minimum acceptable gross margin.

## Which costs are estimated
Shown live on the page from each ledger row's basis (resource x provider x basis). Typically LLM and SMS rows are estimates; Vapi call components are provider-reported. Verify on /staff/margins reconciliation.

## Limits
`staff_company_kpi_events` refuses above 100,000 events (the page errors instead of showing wrong numbers). Account table returns the 1,000 highest-cost accounts.
