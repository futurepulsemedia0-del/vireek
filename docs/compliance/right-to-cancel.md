# Right to cancel (rescission): window tracking, notice delivery, cancellation

> Owner: TODO(owner). Reviewer of legal wording: TODO(counsel). Not legal advice.
> Code: `supabase/functions/_shared/rescission/`, `supabase/functions/rescission/`, `supabase/migrations/20290312000000_right_to_cancel.sql`, `src/pages/RescissionPage.tsx`.

## What the system does

| Step | Who decides | Where |
|---|---|---|
| Does a window apply, and until what date? | Rules engine (`kind: rescission`, counsel-approved packs) | `compliance-rules/engine.ts` |
| Store the verdict (rule version, deadline, closing instant, work hold) | Edge function `rescission` action `open` | `contract_rescission_windows` |
| Show the required notice text | **Counsel**, as data | `rescission_notice_texts` (empty until supplied) |
| Prove the notice was delivered (method, copies, time, exact text hash) | Office staff | `rescission_notice_deliveries` (append-only) |
| Customer cancels | Customer link, or staff records mail/email/in person | `rescission_cancel_by_token`, `rescission_record_cancellation` |
| Late request | Recorded and flagged, never discarded | `late_request_at`, event `cancellation_late` |

## Conservative defaults built in (counsel must confirm or change)

1. A cancellation is **timely** if sent before the window closes, **or** if the required notice had not been delivered by then.
2. A window becomes `open` only when the required number of notice copies is recorded. Until then it stays `pending_notice` and the work hold stays on.
3. The window closes at the start of the day after the deadline date, in the customer's timezone (else the business timezone, else `America/New_York`, the engine's own fallback).
4. The customer link keeps working for 90 days after the window closes so a late request is still recorded.
5. A notice recorded after the window closed leaves the window `open` and flagged (`notice_late`). Nothing closes it automatically.

## What you must supply

| Item | Owner | Status |
|---|---|---|
| Approved notice wording per jurisdiction (federal and each state you sell in) with number of copies required | TODO(counsel) | Not supplied. No wording is seeded. |
| Cancellation form wording, if separate from the notice | TODO(counsel) | Not supplied |
| Whether mailing date or receipt date controls timeliness, per state | TODO(counsel) | Assumed: the sent date controls |
| What happens when the notice is delivered late (fresh window?) | TODO(counsel) | Assumed: right stays open, flagged |
| Whether staff may waive for emergency repairs and the exact waiver text | TODO(counsel) | The engine skips the window when a waiver is signed; the waiver form is yours |
| Customer-facing wording on `/cancel-contract` | TODO(counsel) | Neutral placeholder text in `src/locales/rescission/en.json` (`public.*`) |
| Translations (`src/locales/rescission/<lang>.json`) | TODO(owner) | English only; other languages fall back to English |
| Daily sweep schedule for `rescission_close_expired()` | TODO(owner) | Not scheduled. See below. |

## How to add approved notice wording (staff with `compliance_staff` role)

1. An author inserts a row into `rescission_notice_texts` (status `draft` or `in_review`). Allowed placeholders: `business_name`, `business_address`, `business_phone`, `business_email`, `license_number`, `customer_name`, `sale_date`, `deadline_date`, `cancel_url`. Anything else is rejected at render time.
2. A different person with the `reviewer` or `admin` role sets `status = 'approved'`, `legal_reviewer`, `legal_reviewed_at`. Self-approval is blocked. Approved rows cannot change; publish a new `version` instead.
3. Until a text is approved the dashboard offers only "our own form" (the owner names the form their counsel supplied).

## Operations

- Deploy: `supabase functions deploy rescission --no-verify-jwt` (auth is enforced in the function).
- Schedule once a day (service role): `select public.rescission_close_expired();`
- Moving a job to `in_progress` is blocked by the database while a work hold is in force (`20290415000000_rescission_work_hold_enforcement.sql`).

## Verification checklist

- [ ] Open a window for a customer-home sale in a state with a seeded rule; deadline matches the Compliance Rules simulator.
- [ ] Record notice with fewer copies than required: window stays `pending_notice`.
- [ ] Record the full notice: window `open`, event `notice_delivered`.
- [ ] Create a customer link, open it in a private window (nothing happens), press the button: window `cancelled`, owner notification created.
- [ ] Repeat the press: no second event.
- [ ] Record a cancellation dated after the window closed (notice delivered in time): flagged `late_recorded`, status unchanged.
