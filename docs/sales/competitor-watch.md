# Competitor watch (public pricing and changelog pages)

Owner: **TODO(owner)** (nobody is named in `docs/OWNERS.md`). Status: DRAFT process. Items marked **TODO(counsel)** need review by qualified counsel; nothing here is legal advice.

## 1. What it is

A staff-only list of **public** competitor pages (pricing, changelog) that we check on demand and diff against the last copy.

| Piece | Where |
|---|---|
| Watched pages (`competitor`, `source_url`, `last_checked_at`, `change_summary`, state) | table `competitor_watch` |
| Change history (hashes, capped line diff, summary) | table `competitor_watch_snapshots` |
| The check (fetch, robots.txt, diff, store) | edge function `competitor-watch-run`; logic in `supabase/functions/_shared/competitor-watch/` |
| Staff page | `/staff/competitor-watch` (`src/pages/StaffCompetitorWatchPage.tsx`) |
| Tests | `diff.test.ts`, `check.test.ts`, `src/lib/competitorWatch.test.ts`, `supabase/tests/database/competitor_watch.test.sql` |

Vireek-internal data, **not tenant data**: staff only through RLS, never visible to customer accounts.

## 2. Rules the code enforces

- Public pages only: `https://`, no credentials, no private or internal addresses (checked again at fetch time), redirects only within the same site. Never add a page behind a login.
- `robots.txt` is respected and fails closed: if it cannot be read, nothing is fetched. A page the site disallows for `VireekCompetitorWatch` (or `*`) is skipped and shown as "Blocked by robots.txt".
- One identified user agent: `VireekCompetitorWatch/1.0`.
- A source is checked at most once per 10 minutes; at most 25 sources per "Check all"; at most 100 sources in the list.
- A page that returns almost no text (usually client-rendered) keeps the previous copy and shows an error instead of recording "everything removed".
- A page's URL cannot be edited. To change it, remove the row and add a new one (history belongs to one URL).

## 3. Setup

1. Apply `supabase/migrations/20290315000000_competitor_watch.sql` (idempotent; stops with a clear message if `is_vireek_staff` is missing). **Review on staging first.**
2. Deploy: `supabase functions deploy competitor-watch-run` (JWT verification stays on). No third-party key is needed.
3. Open `/staff/competitor-watch`, add the pages you want, press **Check now** once per page to record the baseline.
4. **TODO(owner):** the bot's user agent points to `https://vireek.com/bot`. Make sure that page describes this bot (what it reads, how a site owner opts out) before the first real run.
5. **TODO(owner):** decide which competitors and pages are in scope and who reads the changes (suggested: review weekly, **[VERIFY]**).

## 4. Day to day

- **Check all due** runs every enabled source not checked in the last 10 minutes. Nothing runs on a timer: this is deliberate (no new scheduled job to own). If you want it scheduled, that is a separate change (cron + `job_heartbeats`, see `docs/runbooks/scheduled-jobs.md`).
- Read the summary on each row, open **Change history** for the added and removed lines.
- A row not checked for 30 days is flagged as stale.

## 5. Known limits (honest list)

- The diff compares lines of visible text, ignoring order. It will not see prices that are loaded by JavaScript, images, or content behind a login.
- Pages with rotating content (dates, "last updated", banners) can show small false changes.
- A site's terms of service may restrict automated access even where robots.txt allows it. **TODO(counsel):** review the terms of each competitor page before adding it, and the policy for quoting competitor text internally (summaries and diffs hold short excerpts).
- The fetcher cannot render JavaScript. It does not log in, solve challenges, or evade blocks, by design.
- Diffs are kept for the newest 100 changes per page.
- Under concurrent edits the 100-page cap is best effort.

## 6. Verification status (this change)

See the delivery report for the PASSED / FAILED / BLOCKED / NOT RUN table. The database test and the edge function were **not run against a live database or the network**.

## 7. Rollback

The migration header lists the manual, destructive rollback (drop the two tables and the trigger function). Export `competitor_watch_snapshots` first if you want to keep the history.
