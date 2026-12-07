# Executive sponsor program

Fill-in template. Every `TODO(owner)` is a decision only the company can make; nothing here is a commitment to customers until an owner completes it.

Related: [Customer success playbooks](../customer-success/README.md) · [At-risk playbook](../customer-success/at-risk.md)

## 1. Purpose
A named Vireek executive stays in touch with selected accounts so the customer has a senior contact and Vireek hears problems early.
TODO(owner): one-sentence goal in your words.

## 2. Which accounts get a sponsor
| Criterion | Value |
|---|---|
| Eligibility rule (plan, revenue band, strategic value, …) | TODO(owner) |
| Maximum accounts per executive | TODO(owner) |
| Who decides, and how often the list is reviewed | TODO(owner) |

The app does not enforce eligibility. Any staff user can assign a sponsor.

## 3. Sponsor roster
| Executive (name) | Role | Accounts (max) | Backup |
|---|---|---|---|
| TODO(owner) | TODO(owner) | TODO(owner) | TODO(owner) |

The sponsor is free text, so an executive does not need an app login.

## 4. Touchpoint rule
- **Cadence:** one touchpoint per account per quarter. The app uses **90 days** after the last touch (or after assignment if none yet): `_exec_sponsor_cadence_days()` in `supabase/migrations/20290315000000_exec_sponsor.sql`, mirrored by `EXEC_SPONSOR_CADENCE_DAYS` in `src/lib/execSponsor.ts` (a test fails if they differ). TODO(owner): confirm 90 days or change both.
- **Due soon:** within 14 days of the due date. **Overdue:** past it.
- **What counts as a touch:** TODO(owner) (call, meeting, personal email, on-site visit, …). Automated or bulk messages should not count.
- **Replacing a sponsor** restarts the clock from the change; the previous sponsor's last touch is cleared.

## 5. How staff use it
1. Open `/staff/customers`, select the account, find **Executive sponsor** in the detail panel.
2. **Assign** or **Change**: name and role.
3. After a touchpoint: **Log touchpoint** with an optional note (max 500 characters). Do not put customer secrets or payment data in the note.
4. Reminders: the **At-risk** tab starts with **Executive touchpoints due** (overdue and due within 14 days). Selecting a row opens the account.

Reminders are an in-app list. Nothing is emailed, texted or pushed. TODO(owner): decide whether a push or email nudge is wanted (needs a staff notification channel; none was found in the repo).

## 6. Touchpoint agenda (suggested)
- Anything not working as expected, and any open support issue.
- Recent results from the account's own data.
- What would make Vireek more useful in the next quarter.
- Any renewal or plan change on the horizon.

TODO(owner): edit.

## 7. Escalation
| Situation | Who | Within |
|---|---|---|
| Customer raises a serious complaint | TODO(owner) | TODO(owner) |
| Sponsor is unavailable (leave, departure) | Backup from §3; reassign in the app | TODO(owner) |

## 8. Measuring the program
Counts the app can give today: sponsored accounts, overdue touchpoints. It does **not** store outcomes, so no retention or expansion effect can be claimed yet. TODO(owner): choose the metric and the baseline before judging the program.

## 9. Data handling
Stored in the staff-only table `staff_account_sponsors`, never in `profiles`, and never visible to the customer. Changes are recorded in `staff_audit_log`. TODO(counsel): confirm whether internal relationship notes need a retention period.

## 10. Open decisions
1. Eligibility rule and executive roster (§2, §3).
2. Cadence (90 days proposed) and what counts as a touch (§4).
3. Whether to add push or email reminders (§5).
4. Success metric and baseline (§8).
5. Retention of touch notes (§9).
