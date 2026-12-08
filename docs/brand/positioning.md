# Vireek positioning

Status: template, not copy · Owner: `TODO(owner)` · Claims: Trust owner · Wording that needs a lawyer: `TODO(counsel)`
Related: [category-narrative.md](category-narrative.md), [architecture.md](architecture.md), [../compliance/claims-gate.md](../compliance/claims-gate.md), [../../BRAND_GOVERNANCE.md](../../BRAND_GOVERNANCE.md), [../voice-and-tone.md](../voice-and-tone.md).

This page does two things: it gives the owner a fill-in positioning statement, and it ties every claim the statement leans on to evidence. A positioning statement is a way to decide what to say. It is not evidence, and it does not change a claim's status.

## 0. What may be stated as fact today

Checked against the repository, not from notes:

- `docs/claims-register.json` has `"claims": []` and `"exemptions": []`. **No numeric or comparative claim has dated evidence on file.**
- `src/lib/trust/claims.ts` holds the wording rules. Only `sla.uptime-commitment` is `verified`, and it is a commitment, not measured performance. Everything else is `not_held`, `planned` or `in_progress`.

So the statement in §2 may use product behaviour that a demo shows, the verified SLA commitment, and plain negatives. It may not use a number, a ranking, a customer name or a comparison until the register holds a current entry for it.

## 1. Positioning statement template

Fill each slot. Delete a slot you cannot support rather than softening it.

```text
For      <who>                    TODO(owner)
who      <need or situation>      TODO(owner)
Vireek is a <category>            TODO(owner): pick from category-narrative.md §2 (A or C), or write your own
that     <main benefit>           TODO(owner)
unlike   <alternative>            TODO(owner)
because  <reason to believe>      TODO(owner)
```

| Slot | Rule | Check before it ships |
|---|---|---|
| for / who | Name a segment the business really serves, in the customer's words (job, customer, quote). No market size. | Segment matches `docs/customer-advisory/selection-criteria.md` or another owner-approved list |
| category | One of the frames in `category-narrative.md` §2. Never "new category" in public copy. | Owner decision recorded |
| benefit | A verb the product performs today and a demo shows. No number, no "always", no "never". | Row P3 in §3, with a demo path |
| unlike | Describe the alternative by what it is (a kind of tool or way of working), not by how it performs. No competitor names, no "better than". | `TODO(counsel)` for any named competitor or comparison. Comparative wording is also scanned by `npm run claims:gate` |
| because | Must point to a row in §3 that is cleared. If no row is cleared, remove the slot. | §3 "Cleared" column is Yes |

## 2. Draft options (only from supported claims)

Each option uses only rows in §3. `[VERIFY]` means the owner must confirm before use. These are drafting aids, not approved copy.

| Option | Draft | Rows used |
|---|---|---|
| 1. Answer first | For home-service owners who lose work when calls go unanswered, Vireek is an AI receptionist that answers, qualifies and books the job. Unlike `TODO(owner)`, because what is learned on the call becomes the job record in the same system. | P3 |
| 2. Answer to paid | For home-service owners who run answering, booking and getting paid in separate tools, Vireek is an answer-to-paid system that keeps them in one place, with a person in control **[VERIFY]**. Unlike `TODO(owner)`, because the call, job, quote and invoice share one record. | P3, P4 |
| 3. Trust-led | Same as option 1 or 2, then: "The Service Level Agreement commits to 99.9% monthly uptime, with service credits when it is missed." Unlike `TODO(owner)`, because the commitment is written in the SLA. | P1 (see note), P2 |

Note on option 3: `claims.ts` clears the wording, but `99.9%` is a figure. In public copy it also needs an entry in `docs/claims-register.json` before `npm run claims:gate` passes. Until the owner adds one, use option 1 or 2.

Do not draft: speed, savings, revenue or booking-rate figures; "trusted by"; review ratings; certification or compliance wording beyond the plain negatives in P2; "#1", "best", "industry-leading"; any claim about repair outcomes, technician reliability or dispatch effectiveness (all `not_held`).

## 3. Proof-points table

A row is **cleared** only when both hold: `claims.ts` allows the wording for its status, and, if the wording contains a figure or comparison, the register entry is current (`evidence.url`, `evidence.owner`, and either `expiresAt` in the future or `issuedAt` within 18 months).

| ID | Claim (exact wording) | `claims.ts` id and status | Register entry (`claims-register.json` id) | Evidence URL | Evidence owner | Issued / expires | Cleared |
|---|---|---|---|---|---|---|---|
| P1 | The Service Level Agreement commits to 99.9% monthly uptime, with service credits when it is missed. | `sla.uptime-commitment`, verified (commitment) | none today. `TODO(owner)`: add one only if the evidence exists | `TODO(owner)` (internal page: `/sla`) | `TODO(owner)` | `TODO(owner)` | Wording yes. Figure no, until a register entry exists |
| P2 | Plain negatives: no SOC 2, HIPAA, PCI DSS or ISO 27001 status; no end-to-end encryption; one US hosting region; no customer counts; no review ratings. | `cert.soc2`, `cert.hipaa`, `cert.pci`, `cert.iso27001`, `security.e2e-encryption`, `infra.multi-region`, `customers.counts`, `social.review-sites`, all not_held | not needed (no figure to evidence) | n/a | n/a | n/a | Yes, as plain negatives only. Never imply progress |
| P3 | Vireek answers calls, qualifies the caller and books the job. | none (product behaviour, not a risky claim) | not needed if no number appears | `TODO(owner)`: path to a recorded or scripted demo | `TODO(owner)` | `TODO(owner)` | `[VERIFY]` until the demo path is linked. What it can do depends on each business's own setup |
| P4 | What is learned on the call becomes the job, customer record, quote and invoice without re-typing. | none (product behaviour) | not needed if no number appears | `TODO(owner)`: demo path through call, job, quote, invoice | `TODO(owner)` | `TODO(owner)` | `[VERIFY]` until the demo path is linked |
| P5 | "With a person in control" (AI actions are reviewable and bounded). | none | not needed | `TODO(owner)`: check against `docs/ai-governance/*` for every flow | `TODO(owner)` | `TODO(owner)` | No. Held back until checked flow by flow |
| P6 | `TODO(owner)`: any customer outcome with a number | `TODO(owner)` | `TODO(owner)` | `TODO(owner)` | `TODO(owner)` | `TODO(owner)` | No. Needs a register entry and written customer consent `TODO(counsel)` |

Add a row only when the evidence exists. Leave P6 and any new rows uncleared until the evidence is linked.

## 4. What the owner must supply

1. The target segment in one line, and the category choice (A or C in `category-narrative.md`).
2. For P1: whether to register the 99.9% figure, and the evidence URL, owner and dates.
3. For P3 and P4: demo paths that show each behaviour end to end on non-production data.
4. For P5: the outcome of the flow-by-flow check, or a decision to drop the phrase.
5. Which alternatives the "unlike" slot may name, if any, with counsel's view `TODO(counsel)`.

## 5. Keeping it true

- Re-read this page whenever `claims.ts` or the register changes, and at least every 180 days (the same limit as `MAX_REVIEW_AGE_DAYS` in `claims.ts`).
- When a register entry expires, set the row's Cleared column to No the same day and pull the wording that depends on it.
- Before publishing any copy built from this page, run `npm run claims:check` and `npm run claims:gate`, and read `docs/compliance/PUBLIC_CLAIMS_INVENTORY.md` for the live list of public claims.
