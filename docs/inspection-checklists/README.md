# Inspection checklists

Template builder (`/dashboard/inspection-checklists`) → attach to a job (Jobs → job details → "Inspection checklists") → results and photos feed the job's inspection report (`create` action of `inspection-reports`).

- Migration: `supabase/migrations/20290312000101_inspection_checklists.sql` (apply once; idempotent).
- Pure rules (shared client/edge): `supabase/functions/_shared/inspection/checklistEngine.ts`.
- Tests: `npm run test:scripts:inspection-checklists`.
- Deploy: redeploy the `inspection-reports` edge function (it now imports `checklistEngine.ts`).

## Behaviour to know
- Attaching copies the template (snapshot). Editing a template later never changes a checklist already on a job.
- A report is compiled when it is created. A checklist completed AFTER the report exists is not added; void the draft report and create it again.
- A failed item suggests overall result "Fail" (staff can change it before sharing).

## Manual verification (needs a real Supabase project; NOT executed by the automated tests)
1. As owner: create a template with 2 sections, one item `photo = always`, one `on_fail`, one without N/A.
2. As a team member WITHOUT `can_edit_business_profile`: saving a template must fail with "permission".
3. Attach to a job twice: second call returns the same row (no duplicate).
4. Mark an `on_fail` item Fail with no photo: "Complete" must be refused. Add a photo, complete: accepted.
5. Save an answer whose photo path starts with ANOTHER user's id: must be refused ("not in your upload folder").
6. Edit the template afterwards: the job's checklist is unchanged.
7. Create the inspection report for that job: failed item, note, section and its photo appear in the detail view, public link and PDF.
8. Log in as an owner of a different account: no rows from either table are visible.

## Open decisions
- Whether failed items should also pre-fill a Findings Package (not done: separate feature, `findings_packages`).
- Trades list in the builder is the same short list the form builder uses; `TODO(owner)` if you want more trades.
