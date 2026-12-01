# Community program

> Fill-in template for the in-app customer community (`/dashboard/community`). Nothing here is a legal text or a published policy.
> `TODO(owner)` = a business decision I must make. `TODO(counsel)` = needs legal review before it is shown to customers.
> Numbers marked **PROPOSED** are starting targets, not commitments.

## 1. What exists today

| Capability | State | Where |
|---|---|---|
| Categories, threads, replies, votes, accepted answer | live | `src/lib/community.ts`, `supabase/migrations/20261203000000_customer_community.sql` |
| Report abuse on a thread or reply | built in this change | `src/components/community/ReportContentDialog.tsx`, `src/pages/CommunityThreadPage.tsx` |
| Moderation queue (staff) | built in this change | `/staff/community-moderation`, `src/pages/CommunityModerationPage.tsx` |
| Hide / unhide content, append-only audit | built in this change | `supabase/migrations/20290313000000_community_moderation.sql` |
| Moderation metrics | built in this change | RPC `community_moderation_metrics` (shown on the queue page) |
| Public community landing | unchanged | `/community` → `src/pages/CommunityPage.tsx` |
| User suspension / posting bans | **not built** | `TODO(owner)` decide before launch of a larger community |
| Notifications to reporter/author on resolution | **not built** | `TODO(owner)` |

## 2. Roles

| Role | Who | Can | Implemented as |
|---|---|---|---|
| Member | any signed-in customer | post, reply, vote, report others' content | `authenticated` + `auth.uid()` checks |
| Moderator | Vireek staff | see all reports, hide/unhide, resolve or dismiss reports, see hidden content | `profiles.is_staff` via `public.is_vireek_staff()` — checked inside every staff RPC |
| Community manager | `TODO(owner)` (name a person) | owns rules, reviews metrics monthly, handles appeals and escalations, decides bans | **not a database role yet**; today a manager is a moderator. Add a role only if the person is not staff `TODO(owner)` |
| Escalation contact (legal/privacy) | `TODO(counsel)` | decides on takedown requests, legal threats, personal-data removal | process only |

Add the manager and moderator names to `docs/OWNERS.md` (`TODO(owner)`).

## 3. Rules (draft guidelines for members — counsel reviews before publishing)

1. Be respectful. No harassment, hate, or personal attacks.
2. No spam, advertising, or recruiting for other products.
3. Stay on topic: running a home-service business on Vireek.
4. Never post other people's private data (customer names, phone numbers, addresses, job photos showing a home) or your own credentials/API keys.
5. No illegal content or advice that asks others to break the law or safety regulations.
6. Support requests that need account access go to Support, not the forum.
7. Moderators may hide content that breaks these rules; authors can still see it and why it was hidden.

`TODO(counsel)`: wording of the published rules, terms-of-use hook, and the legal basis/retention for report data (reporter identity, notes).

## 4. Enforcement ladder

| Step | When | Action | Who |
|---|---|---|---|
| 1 | first minor issue | hide content if needed; no penalty | moderator |
| 2 | repeat or clear violation | hide + direct message/email warning (manual, outside the app today) | moderator |
| 3 | serious or repeated violation | restrict posting | manager decision; **tooling not built** `TODO(owner)` |
| 4 | illegal content, threats, private-data exposure | hide immediately, preserve evidence, escalate | moderator → escalation contact |

Reports from the same person cannot be repeated on one item, and the server caps reports at 20 per hour per user to limit abuse of the report button. No automatic hiding on N reports (brigading risk) — `TODO(owner)` confirm.

## 5. Escalation

| Trigger | First response (PROPOSED) | Escalate to |
|---|---|---|
| Private data / credentials posted | hide immediately, within `TODO(owner)` hours | security (`docs/OWNERS.md`) and privacy; rotate any exposed credential |
| Threat of harm or self-harm | hide, same day | `TODO(owner)` named person; emergency guidance `TODO(counsel)` |
| Legal complaint or takedown notice | do not reply publicly | `TODO(counsel)` |
| Moderator disagreement or appeal | manager reviews | manager decision is final unless legal is involved |
| Report volume spike (> `TODO(owner)` open) | add a moderator for the week | manager |

Review targets (PROPOSED, adjust once there is data): first review of a report within 1 business day; sensitive-data reports within 4 hours during business hours. Out-of-hours coverage: `TODO(owner)`.

## 6. Metrics

Source: RPC `community_moderation_metrics(p_days)` (staff only). Review monthly; owner `TODO(owner)`.

| Metric | Definition | Use |
|---|---|---|
| Open reports | reports with status `open` | queue health; should trend to zero |
| Oldest open (hours) | age of the oldest open report | SLA breach early warning |
| Median time to resolve | median(resolved_at − created_at) for resolved reports in the window | responsiveness |
| Actioned vs dismissed | counts in the window | rule clarity; many dismissals = unclear rules or over-reporting |
| Reports per 100 posts | reports_in_window ÷ posts_in_window × 100 | community health trend |
| Hidden items | currently hidden threads + replies | moderation load |
| Community-health inputs not measured yet | accepted-answer rate, time to first reply, active members | `TODO(owner)` add if useful |

## 7. Verify

```
node --test scripts/community/community-program-doc.test.mjs     # this doc's guard
npx vitest run src/lib/communityModeration.test.ts src/lib/communityModerationApi.test.ts \
  src/components/community/ReportContentDialog.test.tsx src/pages/CommunityModerationPage.test.tsx
supabase test db                                                  # includes supabase/tests/database/community_moderation.test.sql
```

Manual: (1) as a member, open someone else's reply → Report → pick a reason → send; (2) as staff, open `/staff/community-moderation` → Hide content; (3) as the original member, confirm the content is gone for you but visible to its author with a "Hidden" note; (4) as staff, unhide from the thread.

## 8. Rollback

The migration is additive. To undo (run only after exporting `community_reports` if you need the data):

```sql
drop function if exists public.community_moderation_metrics(integer);
drop function if exists public.resolve_community_report(uuid, text, boolean, text);
drop function if exists public.set_community_content_hidden(text, uuid, boolean, text);
drop function if exists public.community_moderation_queue(text, integer, timestamptz);
drop function if exists public.report_community_content(text, uuid, text, text);
drop table if exists public.community_reports cascade;
drop table if exists public.community_moderation_actions cascade;
drop policy if exists "Users view visible community threads" on public.community_threads;
drop policy if exists "Users view visible community replies" on public.community_replies;
create policy "Authenticated users view community threads" on public.community_threads for select to authenticated using (true);
create policy "Authenticated users view community replies" on public.community_replies for select to authenticated using (true);
-- optional: alter table ... drop column is_hidden, hidden_reason, hidden_at, hidden_by (threads and replies)
-- create_community_reply: re-apply the original body from 20261203000000_customer_community.sql
```

## 9. Open decisions (owner)

1. Name the community manager and moderators; add to `docs/OWNERS.md`.
2. Posting restriction / ban tooling: build now or wait for volume?
3. Notify reporter and author on resolution? (needs wording `TODO(counsel)`)
4. Report data retention and who may see reporter identity `TODO(counsel)`.
5. Auto-hide threshold: keep "never automatic"?
6. Review targets and out-of-hours coverage.
