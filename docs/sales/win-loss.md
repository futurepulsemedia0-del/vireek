# Win / loss process

Owner: **TODO(owner)** (nobody is named in `docs/OWNERS.md`). Status: DRAFT process. This is internal sales data: Vireek staff only, never shown to customers.

## 1. What exists

| Need | Where |
|---|---|
| Closed-deal record (outcome, competitor, reason codes, notes, stage) | table `win_loss_records` (`20290305000000_win_loss_records.sql`, stage added by `20290315000100_win_loss_stage.sql`) |
| Aggregates (overall, competitor, reason, stage, quarter) | view `win_loss_summary` (staff only, caller's rights) |
| Staff form, reason-code and stage charts, summary table | `/staff/win-loss` (`StaffWinLossPage`) |
| Buyer interview guide | `docs/sales/win-loss-interview-guide.md` |
| Pipeline (open deals) | `docs/sales/pipeline.md`, tables `crm_deals`, `crm_pipeline_stages` |

There is **one** closed-deal table. A separate `deal_outcomes` table was not created: it would duplicate `win_loss_records`.

## 2. How a deal is recorded

1. Within **TODO(owner): N working days** of close (suggested 5, **[VERIFY]**), open `/staff/win-loss` and fill the form.
2. **Outcome:** won, lost, or no decision (the buyer did nothing; not a loss to a competitor).
3. **Competitor:** required for a lost deal. Use `status quo` when no vendor was chosen.
4. **Stage at close:** the pipeline stage the deal was in when it closed (qualified, discovery_demo, proposal, negotiation, contract_sent), or unknown.
5. **Reasons:** 1 to 5 codes, the reasons **the buyer gave**, not the ones we assume.
6. **Notes:** facts and short buyer quotes only. No personal data, contact details or secrets.
7. Offer a buyer interview (guide above) and record its status.

## 3. Reason codes

| Code | Use it when the buyer said |
|---|---|
| `price` | cost, packaging or contract terms decided it |
| `features` | product fit or a missing capability |
| `voice_quality` | call quality, voice naturalness or latency |
| `integrations` | a needed integration was present or missing |
| `trust_compliance` | trust, security, privacy or compliance concerns |
| `onboarding_effort` | effort or time to get started |
| `support` | support quality or availability |
| `brand_awareness` | familiarity or reputation |
| `timing_budget` | timing or budget cycle |
| `champion_left` | our internal champion left or changed role |
| `status_quo` | they kept doing what they did before |
| `other` | none of the above (explain in notes) |

The list is enforced by a database constraint. Adding a code needs a migration, an i18n label and a test; keep it short on purpose.

## 4. Reading the charts

- Bars are **won / lost / no decision** per bucket, scaled to the busiest bucket. The numbers are always shown as text.
- A deal counts once under **each** of its reasons, so reason bars do not add up to the total.
- A bucket with fewer than 5 decided deals is **anecdote, not signal** (the page says so). Do not set pricing or roadmap from one bucket.
- Stage shows where deals end. Records created before the stage column have an unknown stage.

## 5. Review

- Review the page **TODO(owner): monthly / quarterly** with sales and product; write decisions in `docs/sales/` and link the evidence.
- Use competitor names exactly as the competitor writes them; the page groups case-insensitively.

## 6. Pipeline link

Stage keys reuse the default `crm_pipeline_stages.stage_key` values. There is **no foreign key**: the pipeline tables are tenant data in Vireek's own sales account and staff have no access to them through RLS. Copy the stage by hand. An automatic hand-off from a closed pipeline deal is an open decision.

## 7. Open decisions

- Who owns the process, and the recording deadline (**TODO(owner)**).
- Whether to import closed deals from `crm_deals` automatically (needs a staff-safe read path).
- Retention for notes and buyer quotes (**TODO(counsel)**; see `docs/compliance/policies/data-classification-retention.md`).
