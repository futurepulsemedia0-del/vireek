# Pilot program

A **pilot** is a time-boxed engagement on a customer's **real production account**, tracked in `/staff/pilots`. It is not the 14-day synthetic-data trial; that is the [POC playbook](./poc-playbook.md).

Markers: **TODO(owner)** = a Vireek decision or fact nobody has recorded in the repo. **TODO(counsel)** = a lawyer must decide or write it. Nothing marked either way may be promised to a customer. Nothing in this file is a validated benchmark.

Contract paper: [pilot-agreement template](../legal/templates/pilot-agreement.md). Renewal after conversion: [renewal playbook](../customer-success/renewal-playbook.md).

## 1. POC or pilot?

| | POC | Pilot |
|---|---|---|
| Data | Synthetic only, demo tenant, auto-expires | The customer's real data, real account |
| Tracked in | `npm run demo:provision -- list` | `/staff/pilots` (`pilot_customers`) |
| Needs a data-processing agreement first | No (no real data) | Yes **TODO(counsel)** |
| Use when | The prospect must see the product work | The prospect must see it work **on their own calls and jobs** |

Rule: run a POC first unless the prospect cannot judge the product without their own data.

## 2. Entry gate (all recorded in the deal note)

| # | Gate | Evidence |
|---|---|---|
| 1 | Pilot agreement signed (scope, data use, conversion terms) | Signed copy **TODO(counsel)** |
| 2 | Named champion and a decision maker who attends the end review | Names + roles |
| 3 | Baseline captured (section 4) | Values + source in `/staff/pilots` |
| 4 | Success criteria agreed in writing (section 5) | Email sign-off |
| 5 | Planned end date set on the pilot (section 3) | `planned_end_on` filled |
| 6 | Production account exists and the pilot row is created | `/staff/pilots` > New pilot |

## 3. Scope and duration

| Item | Value |
|---|---|
| Modules and features in scope | TODO(owner): list per pilot. Anything not listed is out of scope. |
| Default duration | TODO(owner) |
| Maximum extension | TODO(owner) |
| Pilot fee | TODO(owner) (none is defined in the repo) |
| Support during the pilot | TODO(owner) |
| Out of scope | Outbound messages to the customer's own customers unless the agreement allows it **TODO(counsel)** |

**Dates in the product.** `started_on` is week 1, day 1. `planned_end_on` (optional, added in `20290314000001_pilot_planned_end.sql`) is the date the pilot is meant to end. `ended_on` is set automatically only when the status moves to completed or churned. Dates are UTC.

**Pilot flag.** An open row in `pilot_customers` (status `onboarding` or `active`, at most one per tenant) is the pilot flag. There is no separate flag on `profiles`.

**End-date reminder.** `/staff/pilots` shows a banner and a pill on each card when an open pilot is overdue, ends today, or ends within 14 days (`PILOT_END_REMINDER_DAYS` in `src/lib/pilotEndReminder.ts`; 14 is a starting point, **TODO(owner)** to confirm). It is computed when staff open the page. **No e-mail, push or scheduled job exists**, so someone must open the page. TODO(owner): name who checks it and how often.

## 4. Baseline

The baseline is entered by staff because pre-Vireek numbers are not in the database. Record the source honestly (`baseline_source`):

| Value | Meaning |
|---|---|
| `pre_pilot_data` | Measured from the customer's records before the pilot |
| `self_reported` | The customer's own numbers |
| `estimated` | Vireek's estimate |

Leave unknown fields empty. Empty shows as "no data", never zero. Do not use an `estimated` baseline in any external statement **TODO(counsel)**.

## 5. Success criteria linked to measurable outcomes

Each criterion uses a metric the product already computes. Definitions live in `supabase/migrations/20270610000000_pilot_management.sql`; the live window is the last 28 days of the pilot, and weeks are 7-day buckets from `started_on`.

| Outcome | Product metric (baseline vs live) | Definition |
|---|---|---|
| Fewer missed calls | `missed_call_pct` | `calls.status = 'missed'` or voicemail, divided by calls |
| More calls turned into bookings | `booking_rate_pct` | booked / (booked + not booked) |
| More call volume handled | `weekly_calls` | calls per 7 days |
| More revenue | `weekly_revenue_cents`, `avg_job_value_cents` | jobs with invoice status paid, not cancelled |
| Revenue won back from missed opportunities | `recovered_cents`, `recovered_count` | `revenue_recovery_events` with status recovered |
| Call quality is acceptable | `flagged_calls` | flags from `pilot_call_flags()` (low score, negative sentiment, price mismatch, emergency not booked, objection unresolved) |

Rules:
- Between 3 and 5 criteria, each with metric, threshold, owner. Thresholds are agreed with the customer **before** the pilot starts: TODO(owner) per pilot.
- A criterion needs a baseline. No baseline, no criterion.
- Check the data is there first: `live.days` and calls are shown on the pilot card; with too few calls a rate is not meaningful.
- Do not promise ROI, uptime, response time or accuracy. Only the metrics above are measured for a pilot.

Template (copy into the deal note):

| # | Outcome | Metric | Baseline | Threshold | Owner |
|---|---|---|---|---|---|
| 1 | | | | TODO(owner) | |

## 6. Cadence

| When | What | Output |
|---|---|---|
| Start | Kickoff, confirm baseline and criteria | Notes |
| Weekly | Review the weekly trend and flagged calls on `/staff/pilots` | Action list |
| Reminder window | Book the end review (the banner appears) | Invite |
| End | End review with the decision maker | Decision record (section 8) |

TODO(owner): exact intervals and the end-review length.

## 7. Data use

| Question | Answer in the product today |
|---|---|
| Who sees pilot metrics | Staff only. Tenants have no access to the pilot tables. |
| Customer data in quality flags | None: no caller name, phone, transcript or summary |
| Using results externally | Needs recorded consent: `consent_status = granted`, a scope, and written evidence |
| Consent scopes | `company_name`, `metrics`, `quote`, `logo` |
| Case-study export | Refused unless consent is granted and the scope includes `metrics`. The company name appears only with `company_name`. Every export is audited. |
| Revoking consent | Set status to revoked in `/staff/pilots`. TODO(counsel): what happens to material already published. |
| Retention and deletion after the pilot | TODO(counsel) and TODO(owner). Verify the real deletion path for the account before promising anything. |

Consent is a separate decision from signing the pilot. Do not bundle it silently.

## 8. End review and conversion

Record within one business day:

```
Pilot: <customer> · started: <date> · planned end: <date>
Criteria: 1 <met|partly|not> ...
Decision: <Convert | Extend | End>
Conditions and actions (owner, date):
Consent for case study: <not requested | requested | granted | declined>
```

| Outcome | Next step |
|---|---|
| Convert | Order form and plan: TODO(owner) price, term, start date. Auto-renewal wording and disclosures follow `docs/compliance/renewal-disclosure.md` **TODO(counsel)**. |
| Extend | Written extension with a new `planned_end_on` and reason. Limits: TODO(owner). |
| End | Status completed or churned, access and data handling per the agreement **TODO(counsel)**, run a [loss interview](./win-loss-interview-guide.md). |

**Conversion terms:** TODO(owner) and TODO(counsel): price and discount, term length, what happens on the day after the planned end if nothing is signed (access, data, billing). Until decided, no one may tell a customer that access continues or stops.

## 9. What staff must supply

1. Default pilot length and extension limit.
2. Pilot fee policy (free, paid, credited).
3. Conversion price and term policy.
4. Who checks the reminder banner and how often.
5. Approved agreement from counsel, including data processing, retention and deletion.
6. Owners for the roles: AE, solutions engineer, CS owner.
