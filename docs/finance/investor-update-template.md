# Investor update — template and rules

Draft builder: `/staff/investor-update` (`src/pages/StaffInvestorUpdatePage.tsx`, logic in `src/lib/investorUpdate.ts`, tests in `src/lib/investorUpdate.test.ts`).
Related generator for the board: `scripts/reporting/board-pack.mjs` ([guide](board-pack-template.md)). Metric definitions: [metrics-definitions.md](metrics-definitions.md).

## Rules

1. **Never auto-sent.** The page copies or downloads text on a person's click. There is no send, schedule or email integration. Keep it that way.
2. **A figure is computed or `not available`.** Source: `staff_growth_mrr_bridge` (the subscription ledger). No estimate, forecast, interpolation, currency conversion or default zero.
3. **Closed months only** (UTC). If the MRR bridge fails its identity check, the page blocks copy and download.
4. **Commentary is written by a person.** The tool never writes highlights, targets or forecasts.
5. **Not in the data, so hand-sourced:** cash, burn, runway, headcount, pipeline, cap table. Type them from finance records or leave `[TO WRITE]`.

## What the page computes

Per currency: opening / new / reactivation / expansion / contraction / churn / closing MRR, ARR (closing MRR × 12, a run-rate), NRR, GRR and logo churn over the opening cohort for the month (not annualised), paying accounts at start. Small cohorts are labelled `low sample`.

## Template (what the draft contains)

```
# Vireek — Investor update: <Month YYYY>
Period, generated-at, DRAFT label, [RECONCILIATION FAILED banner if applicable]
> Disclosure and confidentiality wording: TODO(counsel)

## Headline                         [TO WRITE]
## Revenue (measured)               tables per currency, "not available" where unsupported
## Highlights                       [TO WRITE]  cite a table row for each claim
## Lowlights and risks              [TO WRITE]  explain every "not available"
## Cash, runway, team (hand-sourced)[TO WRITE]
## Asks                             [TO WRITE]
```

## Review checklist before it leaves the company

- [ ] No reconciliation banner; if there was one, it is explained and resolved.
- [ ] Every `not available` is acceptable or explained in Lowlights.
- [ ] Every claim in Highlights points to a table row; no forward-looking statement unless counsel has approved wording TODO(counsel).
- [ ] Hand-sourced numbers match finance records TODO(owner: who signs off).
- [ ] Recipients, confidentiality terms and what may be disclosed confirmed TODO(counsel).
- [ ] Sent by a person from the company's own email, outside this tool.

## What the owner must supply

| Item | Owner |
|---|---|
| Who may generate and approve updates (staff roles) | TODO(owner) |
| Recipient list and cadence | TODO(owner) |
| Disclosure / forward-looking-statement wording | TODO(counsel) |
| Source for cash, runway, headcount | TODO(owner) |

## Known limits

- MRR is a run-rate from Stripe events, not recognised revenue ([revenue recognition](revenue-recognition.md)).
- The ledger starts when `subscription_facts` started; if not backfilled, opening MRR is understated and "new" overstated.
- Unresolved subscription discounts can overstate MRR (`discount_unresolved`); the page does not estimate the amount.
- English only; amounts use the ISO 4217 exponent (special-case Stripe currencies: VERIFY).
