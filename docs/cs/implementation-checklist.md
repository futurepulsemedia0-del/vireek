# Customer implementation checklist

Per-account template for CS. It adds **no new UI and no new data**: the steps, the detection rules and the permissions are the ones the in-app Getting Started page already uses. Source of truth:

- Steps and visibility: `STEPS` in `src/lib/gettingStarted.ts`
- Detection queries: `fetchSignals()` in `src/lib/gettingStartedApi.ts` (scoped to the account **owner's** id)
- Page the customer sees: `/dashboard/getting-started` (`GettingStartedPage`)

A step is **done** only when its detector returns a row. A skip never counts as done. A source that fails to load shows as `unknown`, never as "not done".

`src/lib/implementationChecklist.docs.test.ts` fails if a step, table or gap row here drifts from the code.

## Account

| Field | Value |
|---|---|
| Account (owner id / company) | TODO(owner) |
| CS owner | TODO(owner) |
| Kick-off date | TODO(owner) |
| Target go-live date | TODO(owner) |

## Steps and the measurable state behind each

"Measurable state" is what staff can verify in the database or in the staff account view. Target dates are filled in per customer; this document sets none.

| Step key | Measurable state (detector) | Visible to | Skippable | Target date | Done on | Gap |
|---|---|---|---|---|---|---|
| `business_profile` | `business_profile` row for the owner with non-empty `business_hours` AND (a non-blank entry in `services_offered` OR non-blank `service_area`) | Owner, or member with `can_edit_business_profile` | No | TODO(owner) | TODO(owner) | GAP-3 |
| `phone_number` | `phone_numbers` row with `account_id` = owner and `status` in (`active`, `porting_in`) | Owner only | Yes | TODO(owner) | TODO(owner) | GAP-4 |
| `team` | `team_members` row with `account_owner_id` = owner (any row) | Owner, or member with `can_manage_team` | Yes | TODO(owner) | TODO(owner) | GAP-5 |
| `customer` | `customers` row with `user_id` = owner (any row) | Everyone | No | TODO(owner) | TODO(owner) | GAP-6 |
| `job` | `jobs` row with `user_id` = owner (any row) | Everyone | No | TODO(owner) | TODO(owner) | GAP-6 |
| `price_book` | `price_book_items` row with `user_id` = owner | Owner only | Yes | TODO(owner) | TODO(owner) | none found |
| `quote` | `quotes` row with `user_id` = owner | Owner only | Yes | TODO(owner) | TODO(owner) | none found |
| `invoice` | `invoices` row with `user_id` = owner | Owner, or member with `can_view_billing` | Yes | TODO(owner) | TODO(owner) | none found |
| `integrations` | `integrations` row with `user_id` = owner and `status` = `connected` | Everyone | Yes | TODO(owner) | TODO(owner) | GAP-7 |
| `first_call` | `calls` row with `user_id` = owner (any row) | Everyone | Yes | TODO(owner) | TODO(owner) | GAP-8 |

Progress shown to the customer = steps `done` / steps visible to that viewer. Skipped steps do not raise the percentage. The page is complete when every visible step is done or skipped and none is `unknown`.

## Gaps (honest list)

Each gap is verified from the code named in it. None is fixed by this document.

1. **GAP-1: no completion timestamps.** Steps are detected as "a row exists". No step stores when it became true. "Done on" above must be read from the earliest `created_at` of the detecting row, or left blank. Only `setup_completed` and `number_connected` have timestamps (table `account_milestone_events`, see `supabase/migrations/20290305000000_onboarding_ttv.sql`), and those are different definitions from the steps here.
2. **GAP-2: staff cannot see checklist state.** Skips, dismissal and tour state live in `getting_started_progress` (per person, `user_id`) and in `localStorage`. No staff RPC or screen reads them. Staff can only re-run the detector queries by hand or use the account detail view. **[VERIFY]** that no staff view exists outside the files searched.
3. **GAP-3: profile completeness is a minimum, not "ready for calls".** It ignores greeting, voice and every other profile field.
4. **GAP-4: `phone_number` counts `porting_in` as done.** A number mid-port cannot receive calls yet. This also differs from the `number_connected` milestone, which requires both `vapi_phone_number_id` and `vapi_assistant_id` on `business_profile`.
5. **GAP-5: `team` counts any `team_members` row.** `team_members.invite_status` defaults to `pending` and the detector does not filter on it, so an unaccepted invite completes the step.
6. **GAP-6: `customer` and `job` count any row.** There is no filter for imported, practice or seeded rows. The step text itself allows a "practice job".
7. **GAP-7: `integrations` reads only the `integrations` table.** Accounting connections live in `acct_connections` (used by `staff_customer_health`) and are not read, so a customer with only an accounting connection can show as not done. **[VERIFY]**
8. **GAP-8: `first_call` counts any `calls` row.** The time-to-value milestone uses a stricter definition (answered, 20 seconds or longer, not the guided test call). The two can disagree.
9. **GAP-9: the percentage depends on the viewer.** Owner-only and permission-gated steps are hidden from members, so a member sees a different total than the owner. CS should always quote the **owner's** view.
10. **GAP-10: detection has no history.** Progress is recomputed on load and on tab focus. If a row is deleted, the step reverts to not done and nothing records that it was ever done.

## How CS uses this

1. Fill the **Account** table.
2. Agree a target date per step with the customer and write it in the table. Do not copy dates from another customer.
3. Open the customer's account detail in staff and re-check each state against the detector column. For a state that needs a database read, use the audited staff functions; do not query tenant tables directly.
4. Where a gap applies, confirm the state by hand before telling the customer a step is done.
5. Record the go-live decision and any step left skipped on purpose: TODO(owner).

## Open decisions (owner)

- Who the "CS owner" role is (the repo has `profiles.is_staff` only). TODO(owner)
- Whether to fix GAP-1 and GAP-2 (a staff-readable, timestamped view of checklist state). TODO(owner)
- Whether `phone_number`, `team` and `first_call` should use the stricter definitions in GAP-4, GAP-5 and GAP-8. TODO(owner)
