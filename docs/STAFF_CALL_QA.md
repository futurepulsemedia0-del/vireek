# Staff call QA (human calls)

Rule-based scoring of calls answered by a team member. No model call, no per-call cost.

## What it scores
Greeting, discovery, booking ask, price handling, empathy, compliance (rubric `rules_v2`).
Each score keeps the transcript turns that earned it; the panel shows those turns next to the score.

## What it never scores
- AI turns. Lines labelled `AI`, `Assistant`, `Bot`, `Vireek`, `Sarah` or `System` are excluded. After a handoff only the turns after the last AI turn are scored, and the recording-notice check does not apply to the person who picked up.
- Calls with no two-sided human dialogue (reason `no_human_dialogue`).
- Non-English calls (`detected_language_code` other than `en`, or text that does not look English; reason `unsupported_language`). The checklist is English-only, so scoring would penalise the language.

## Who can see what
- Account owner: settings, all reviews, scoring, confirmation.
- Team member with `can_view_csr_qa`: all reviews of the account they belong to, scoring, confirmation of reviews that are not their own.
- Any other team member: their own reviews only, and only when "transparency" is on.
Access is resolved against the account the user belongs to (`get_account_owner_id()`), never from `profiles.role`.

## Turning it on
Owner enables it and accepts the policy. The database refuses `enabled = true` without `policy_ack_at`. Every settings save and every confirmation is written to the audit log (`csr_qa.settings_saved`, `csr_qa.review_confirmed`).
Turning it off stops scoring immediately; existing reviews are removed after `retention_days` by `purge_csr_qa_expired()` (daily, 03:35 UTC via pg_cron).

## Rule for use
Scores are a coaching aid. They must not drive discipline, pay or termination unless a person listened to the call and confirmed the review.

## Operations
- Deploy order: `supabase db push`, then `supabase functions deploy csr-call-qa`.
- Old `rules_v1` scores that nobody confirmed are hidden (`superseded_at`), not deleted. Confirmed v1 reviews stay visible with a warning.
- Erasure: `csr_qa_reviews` cascades from `profiles` and `calls`; `agent_id` is set to null when a team member is removed.
- Known limit: the call's `assigned_to` is used as the person scored. It can be a follow-up assignee rather than the person who spoke, so confirm by listening before acting on a score.
