# Account segmentation

Status: v1 · Owner: `TODO(owner)` (role, not a name) · **This document contains no figures.** Every count comes from the live database through `staff_segment_counts()`. The SQL and the pgTAP test were **NOT RUN** when this was written (no database was available); run the checklist in section 8 before relying on any output.

Code: `supabase/migrations/20290315000000_account_segmentation.sql`. Test: `supabase/tests/database/account_segmentation.test.sql` (pgTAP), `scripts/docs/segmentation-doc.test.mjs` (keeps this page honest against the migrations). Same read pattern as `docs/strategy/moat-metrics.md` and `docs/analytics/north-star.md`.

## 1. Scheme

A **segment** is one value on each of four dimensions: **trade × size × tech stack × call volume**. An **account** is a `profiles` row that is neither platform staff (`is_staff`) nor a synthetic probe tenant (`is_synthetic_tenant`); the RPC defaults to `status = 'active'`.

| Dimension | Values | Source (first non-empty wins) | Self-reported or observed |
| --- | --- | --- | --- |
| Trade | `hvac`, `plumbing`, `electrical`, `roofing`, `septic`, `tree_care`, `property_maintenance`, `water_treatment`, `windows_glass`, `security_alarm`, `towing_roadside`, `remodeling`, `snow_removal`, `fire_protection`, `chimney`, `insulation`, `exterior_cleaning`, `fencing_deck`, `junk_removal`, `moving`, `concrete_masonry`, `siding`, `drywall_tile`, `paving`, `excavation`, `irrigation`, `elevator`, `general_home_services`, `other` | `business_profile.primary_industry`, then `signup_qualification.trade` | Self-reported |
| Size | `solo`, `2-5`, `6-15`, `16+` (people) | `business_profile.team_size`, then `signup_qualification.team_size` | Self-reported |
| Tech stack | `service_titan`, `housecall_pro`, `jobber`, `other`, `none` (scheduling tool) | `business_profile.scheduling_tool` (no fallback) | Self-reported |
| Call volume | `none`, `low`, `mid`, `high` | Handled calls in the last 30 days, `north_star_calls_v` | Observed |

Two more values appear in every self-reported dimension so nothing is silently dropped: `unknown` (never answered) and `unrecognised` (a value outside the option list; `business_profile` columns are free text, so drift is possible). `other` only ever means the customer chose it.

**Call-volume cut-offs are not set.** `TODO(owner)`: choose `p_calls_low` and `p_calls_high` (handled calls per 30 days; `low` = 1 to low, `mid` = above low up to high, `high` = above high). Run the RPC without them first: it returns `calls_30d_distribution` so the cut-offs can be chosen from real data, and reports `call_band = 'unbanded'`.

## 2. Tables and columns used

<!-- columns:start -->
| Table | Column | Used for |
| --- | --- | --- |
| `profiles` | `status` | Active-only filter |
| `profiles` | `is_staff` | Eligibility (via `moat_accounts_v`) |
| `profiles` | `is_synthetic_tenant` | Eligibility (via `moat_accounts_v`) |
| `business_profile` | `primary_industry` | Trade |
| `business_profile` | `team_size` | Size |
| `business_profile` | `scheduling_tool` | Tech stack |
| `signup_qualification` | `trade` | Trade fallback |
| `signup_qualification` | `team_size` | Size fallback |
| `calls` | `call_datetime` | 30-day window (via `north_star_calls_v`) |
| `calls` | `vapi_call_id` | Handled-call definition (via `north_star_calls_v`) |
| `team_members` | `account_owner_id` | Technician cross-check |
| `team_members` | `role` | Technician cross-check |
| `team_members` | `invite_status` | Technician cross-check |
<!-- columns:end -->

Views reused, not duplicated: `moat_accounts_v` and `moat_integrations_v` (`20290311000000_moat_metrics.sql`), `north_star_calls_v` (`20290305000000_north_star_metric_tree.sql`). If the definition of a handled call changes there, it changes here.

## 3. Staff view

`public.staff_segment_counts(p_calls_low int default null, p_calls_high int default null, p_active_only boolean default true) returns jsonb`. Staff only (`is_vireek_staff(auth.uid())`, else `42501`); aggregates only, no account ids, names, e-mails or free text. The underlying view `segment_accounts_v` is cross-tenant, so every client privilege on it is revoked.

```sql
-- 1) distribution first, to choose cut-offs
select public.staff_segment_counts();
-- 2) then the real segmentation (replace with the owner's decision)
select public.staff_segment_counts(<low>, <high>);
```

| Output key | Meaning |
| --- | --- |
| `accounts_n` | Eligible accounts counted |
| `segments[]` | One entry per non-empty combination: `trade`, `size`, `tech_stack`, `call_band`, `accounts_n`, largest first. Entries add up to `accounts_n` |
| `by_trade`, `by_size`, `by_tech_stack`, `by_call_band` | Single-dimension counts (the four-way table is sparse; read these first) |
| `calls_30d_distribution` | p25, p50, p75, p90, max of handled calls per 30 days across counted accounts, plus how many have any |
| `data_quality` | `unknown` / `unrecognised` per dimension, how many answers came from the signup fallback, accounts whose self-reported size is below their observed active technicians, accounts with at least one connected integration |

No UI card exists yet: this is an SQL/RPC view. See open decision 3.

## 4. Counts to record (fill from the RPC; do not estimate)

| Segment (trade / size / tech stack / call band) | Accounts | Date read | Read by |
| --- | --- | --- | --- |
| `TODO(owner)` | | | |

## 5. Caveats

1. **Three of four dimensions are self-reported** and can be stale or wrong. Onboarding asks once; nothing re-asks. `data_quality.size_below_observed_technicians_n` is the only automatic cross-check.
2. **Tech stack means scheduling tool only.** CRM, accounting, payroll, calendar and telephony stacks are not in this dimension. `integrations_n` (connected providers) is on `segment_accounts_v` but is a lower bound (see `moat-metrics.md` §3) and does not cut segments.
3. **Size is people, not revenue.** There is no revenue or headcount field in the sources above. Active technicians (`team_members`, role `technician`, `invite_status = 'active'`) are a cross-check, not a size.
4. **Call volume is handled voice calls only** (`calls` with `vapi_call_id`, not spam, not voicemail). `pbx_calls`, `outbound_calls` and other call tables are not counted. Whether hand-offs keep the same `vapi_call_id` is `TODO(owner)` to verify (same caveat as `north-star.md` §4.1).
5. **A new account has a short history.** An account created 10 days ago has at most 10 days of calls and will look `low` for the wrong reason; the 30-day window is a fixed definition, not a tenure adjustment.
6. **Segments move.** An account changes call band as volume changes. Record the date with every count.
7. **Small cells.** Staff can already see individual accounts; this RPC adds no suppression. Do not publish segment counts externally. `TODO(counsel)`: if counts are ever shared outside the company.

## 6. Not available from existing data

Finer trade than the six options (the free-text `business_profile.services_offered` is not normalised); revenue or job value per account for segmenting (`business_profile.avg_job_value` exists but is optional and self-reported, not used here); region (`business_profile.service_area` is free text and `business_profile.timezone` is a timezone, not a state or country; neither is used here); any segment-level outcome, retention or margin figure (join `segment_accounts_v` inside a new staff function when needed, never expose the view).

## 7. Supply this (I did not and cannot)

1. `TODO(owner)`: call-volume cut-offs, chosen from `calls_30d_distribution`.
2. `TODO(owner)`: who reads the counts, how often, and which decision they feed.
3. `TODO(owner)`: whether `unknown` accounts get a one-time prompt to complete the three questions.

## 8. How to verify

1. `supabase test db` runs `account_segmentation.test.sql` (needs the dependencies in the migration header). **NOT RUN** at the time of writing.
2. `node --test scripts/docs/segmentation-doc.test.mjs` checks every table and column in §2 exists in the migrations, and that the value lists in §1 match the onboarding options and the `signup_qualification` constraints.
3. As a staff user in the SQL editor with a real JWT, run the two queries in §3; confirm `sum(segments[].accounts_n) = accounts_n`.
4. As a non-staff user, confirm the RPC raises `forbidden`.
5. `EXPLAIN (ANALYZE, BUFFERS) select public.staff_segment_counts();` on production-sized data. **NOT MEASURED.**

## 9. Open decisions

1. Call-volume cut-offs (§7.1).
2. Should tech stack be widened beyond the scheduling tool (for example "has accounting connected")? Default: no, until the first read shows whether the single dimension is enough.
3. Does staff need a card in `/staff/growth` (like `NorthStarTreeCard`)? Default: not built; it needs a `growthApi.ts` parser, i18n keys in the growth namespace and a Vitest file.
4. Should the signup question be extended (revenue band, region)? Product decision; changes `signup_qualification` constraints.
