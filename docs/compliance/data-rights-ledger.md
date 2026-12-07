# Customer data-rights ledger (staff view)

Status: engineering note. Built from a static read of the repository; **no SQL was run against a database**. Legal items are **[COUNSEL]**. Not legal advice. No legal text is introduced here: the programme wording is the DRAFT in `docs/state-of-calls/TOS_DPA_DRAFT_CLAUSES.md`.

## What already existed (reused, not duplicated)

| Need | Existing record |
| --- | --- |
| Terms version accepted per account | `legal_acceptances` (+ `account_owner_id`, content hash, source) joined to `legal_document_versions` |
| Aggregate-statistics opt-in / opt-out with timestamps | `report_contribution_settings` (state) + `report_consent_events` (append-only ledger), written by `set_report_contribution()`; owner/admin only |
| Other programmes | `sde_consents` + `sde_consent_events`; flows mapped to them in `cross_tenant_flows`, enforced by `xtl_contributes()` |
| Effect of opt-out on future aggregates | `report_eligible_orgs()` and `xtl_contributors()` read consent live on every build; published editions are not recalculated (draft clause 5) |

## The gap and what was added

All of the above is readable only by the account owner (RLS). Staff had no per-account view. `supabase/migrations/20290401000002_data_rights_ledger.sql` adds **no table**, only two read-only staff RPCs (audited, staff re-checked in the function): `staff_account_data_rights(account_id | email)` and `staff_data_rights_summary()`. UI: `/staff/data-rights`. A team member's id resolves to the account owner.

## Tests

`supabase/tests/database/data_rights_ledger.test.sql` (pgTAP) covers access control, the default (nothing permitted), opt-in, opt-out, that the next `report_build_raw_cells()` drops the opted-out account (2 orgs then 1; events 100), the SDE gate before and after opt-out, terms accepted, and the audit row. `src/lib/dataRights.test.ts` covers the parsing.

## Not covered yet (open)

- Opt-in flags in other tables are not shown: failure atlas, evidence marketplace, `outcome_learning_settings.share_cross_tenant`, `voice_autopilot_settings.pooled_priors_opt_in`, and the legacy per-feature flags. They are listed in `docs/compliance/cross-tenant-data-flows.md` section 3b. The doc notes two generations of the failure-atlas objects **[VERIFY]**, so they were left out rather than guessed.
- Flows with no mapped consent wording (`vertical_intelligence`, `causal_cohorts`, `rebate_realization`) show as off for everyone until product and counsel map them **[COUNSEL]**.
- Retention of consent evidence after account erasure is unchanged (`report_consent_events` rows cascade-delete with the account) **[COUNSEL]**.
