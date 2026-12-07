# CSM model

**Purpose.** Decide which customers get a named person, which share a pool, and what moves an account from one to the other.
**Status:** DRAFT. Owner: `TODO(owner): role/name`. Last reviewed: `TODO(owner): date`.
**Not in scope:** playbook steps (see [customer-success](../customer-success/README.md)), support tiers T1-T3 (see [tier-model](../support/tier-model.md)), pricing.

Everything marked `TODO(owner)` or `TODO(counsel)` is a decision or fact the repo cannot supply. Everything else was checked against the code at the paths shown; `src/lib/csmModel.docs.test.ts` fails if those references drift.

---

## 1. What is already promised in public (do not contradict)

| Plan (`id` in `src/lib/pricing.ts`) | Display name | Support / success line shown on the pricing page |
|---|---|---|
| `free` | Trial | Community support |
| `starter` | Starter | Standard email support |
| `professional` | Professional | Priority support |
| `business` | Business | Dedicated Slack channel support |
| `enterprise` | Enterprise | Dedicated account manager; onboarding from $2,500 |

- `src/pages/EnterprisePage.tsx` says Enterprise gets a **named Customer Success Manager** and a **dedicated CSM** onboarding call (`CSMOnboardingBookingCalendar`, table `onboarding_bookings`).
- Pricing says "account manager"; the Enterprise page says "Customer Success Manager". `TODO(owner)`: pick one title and align both. `TODO(counsel)`: confirm whether this wording is a contractual commitment in the Enterprise paper.
- No other plan is promised a named person. Keep it that way unless pricing copy changes first (pricing changes go through `docs/pricing/change-control.md`).

## 2. Segments and coverage

Coverage model definitions:

| Model | Meaning |
|---|---|
| **Pooled** | Shared queue. No customer has a named owner. Work arrives from signals, tasks and inbound requests; any pool member may act. |
| **Dedicated** | One named person is accountable for the account. Customer is told who. Hand-off between people is written. |

Proposed assignment (a proposal for the owner to confirm, not a current fact; no assignment mechanism exists in the repo, see section 5):

| Segment | Plans | Coverage | Proactive touch | Accounts per person |
|---|---|---|---|---|
| S0 Trial | `free` | Pooled, digital-first (onboarding playbook) | `TODO(owner)` | `TODO(owner)` |
| S1 Core self-serve | `starter` | Pooled | `TODO(owner)` | `TODO(owner)` |
| S2 Growth | `professional` | Pooled, priority queue | `TODO(owner)` | `TODO(owner)` |
| S3 Business | `business` | Pooled pod that also staffs the dedicated Slack channel | `TODO(owner)` | `TODO(owner)` |
| S4 Enterprise | `enterprise` | **Dedicated** (matches the public promise) | `TODO(owner)` | `TODO(owner)` |

Capacity check (fill in before hiring or re-cutting segments):

```
people needed (segment) = accounts in segment / accounts per person (section above)
accounts in segment     = TODO(owner): take from the current account list, not from this document
```

Overlay (applies to any segment): an account in an escalation state below is worked even if its segment would not normally get proactive contact.

## 3. Escalation triggers

Signals are computed by existing code; this model only says what each one triggers. Thresholds are quoted from code and are guarded by the test.

| # | Trigger | Source (verified) | Code-defined condition | Coverage change | Respond within | Owner |
|---|---|---|---|---|---|---|
| E1 | High success risk | `computeSuccessRisk()` in `src/lib/successTools.ts` | level `high` (band `critical`, blended score < 40, or fresh detractor with score < 60) | Pool member takes it; Enterprise: the named CSM | 2 business days (matches the task due date in the [at-risk playbook](../customer-success/at-risk.md)) | `TODO(owner)` |
| E2 | Medium success risk | same | level `medium` (band `at_risk`, score < 60, stalled adoption, or fresh detractor) | Pool check-in | 5 business days (same source) | `TODO(owner)` |
| E3 | NPS detractor | `nps_responses`; `NPS_FRESH_DAYS = 90`, detractor = score <= 6 | fresh detractor | Personal call, not a message | 2 business days (code action text) | `TODO(owner)` |
| E4 | Billing trouble | `profiles.dunning_stage`, `subscription_status` | `dunning_stage` > 0 | Switch to churn-save; billing owner first | `TODO(owner)` | `TODO(owner)` |
| E5 | Cancel intent | table `subscription_cancellations`, edge function `manage-subscription-cancellation` | a `subscription_cancellations` row with `action` = `cancel_scheduled` or `paused` that has not been followed by `resumed` | Churn-save; offer a named contact even on pooled plans | `TODO(owner)` | `TODO(owner)` |
| E6 | Integration or support pressure | `staff_customer_health()`: `integrations_in_error`, `escalations_open`, `tickets_open`; `customerHealth.ts` adds a reason at `tickets_open >= 3` | see source | Route to support T2 (see [tier-model](../support/tier-model.md)), CSM informed | `TODO(owner)` | `TODO(owner)` |
| E7 | Pooled account outgrows pooled care | no code signal | `TODO(owner)`: e.g. plan change toward Enterprise, multi-location rollout, sales handoff | Candidate for **Dedicated**; needs a named person and a written hand-off | `TODO(owner)` | `TODO(owner)` |
| E8 | Dedicated account has no owner | no code signal (no assignment exists) | Enterprise account without a named person | Assign within `TODO(owner)` days; until then the pool covers it | `TODO(owner)` | `TODO(owner)` |

Moving between models:
- Pooled to dedicated and back are decided by `TODO(owner): role`, recorded in `TODO(owner): where` (no system of record exists yet).
- Every move includes a hand-off note written for someone who has not read the thread.
- De-escalation: an account leaves E1/E2 when the code-computed level is no longer `high`/`medium`. The code does not store history, so record the date manually (see gaps).

## 4. Customer-health data this model reads

| Need | Where it lives | Notes |
|---|---|---|
| Health score and band (healthy >= 75, watch 50-74, at_risk 25-49, critical < 25) | `computeHealth()` in `supabase/functions/_shared/staff/accountExplorer.ts`, fed by `staff_account_overview()` | Staff only, audited |
| Blended risk level | `computeSuccessRisk()` in `src/lib/successTools.ts` | Computed in the browser, not stored |
| Second health scorer | `src/lib/customerHealth.ts` via `staff_customer_health()`, page `/staff/customer-health` | Different formula and labels (`high` below 50 or `past_due`, `medium` below 75) |
| At-risk list and task list | `AtRiskAccountsPanel`, `CsTasksPanel` on `/staff/customers`; table `staff_cs_tasks` | Tasks created only when flag `cs_auto_tasks` is on (default off) |
| Adoption, NPS, TTV | `staff_success_overview()`, `nps_responses`, `account_ttv_v` | See the playbooks |

## 5. Known gaps (honest list)

1. **Two health scorers disagree** (`computeHealth` vs `customerHealth.ts`). This model uses the first because the playbooks do. `TODO(owner)`: confirm which one is canonical or retire one.
2. **No account-to-CSM assignment** exists in the repo (no table, column or UI). Section 2 describes intent only. If you want it, that is a separate build.
3. **No risk history**: the level is not stored, so "time in escalation" cannot be measured yet.
4. **No CS role**: staff access is `profiles.is_staff`; "owner" columns above are functions, not permissions.
5. `docs/customer-success/README.md` links onboarding, ttv, churn-save and expansion playbooks; only `at-risk.md` and `migration-playbook.md` were present in the files reviewed. Check your working tree before relying on those links.

## 6. What I need from you

- [ ] Final title: "account manager" or "Customer Success Manager" (section 1)
- [ ] Coverage model per segment and accounts-per-person ratios (section 2)
- [ ] Touch cadence per segment (section 2)
- [ ] Response times and owners for E4-E8 (section 3)
- [ ] Which health scorer is canonical (gap 1)
- [ ] Where assignments and hand-off notes are recorded (section 3)
- [ ] Counsel: is "dedicated account manager" contractual (section 1)

## 7. Review log

| Date | Reviewer | Change |
|---|---|---|
| `TODO(owner)` | `TODO(owner)` | Initial draft |
