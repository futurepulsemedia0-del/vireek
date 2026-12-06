# Speak-up policy (template)

> **DRAFT: not approved, not in force.** Owner: TODO(owner) · Approved by: TODO(owner) · Last review: TODO(owner). This is a fill-in template. It states no legal protection, no deadline and no guarantee of anonymity until `TODO(counsel)` items are resolved. The design behind it is `docs/compliance/ethics-channel.md` (scope, routes, process, conflicts); this file only adds the policy wording slots and the operating notes for the web channel. Do not cite it as proof of compliance with any law.

## 1. What this policy covers

Concerns about misconduct at or involving Vireek: misuse of data or privileged access, bypassing security controls or hiding incidents, fraud or false records, harassment or discrimination, retaliation, unsafe working conditions, breaches of law or customer commitments. Product security vulnerabilities go to `SECURITY.md`; customer support goes to `SUPPORT.md`.

Who may report: employees, contractors, partners, customers and their staff, anyone with a work-related concern. TODO(counsel): confirm the personal scope.

## 2. Routes

| Route | Status |
|---|---|
| Web form `/speak-up` (anonymous option, case reference + access code) | Built. Live only after section 6 is done. |
| Mailbox read by named recipients who are not the subject | TODO(owner) |
| External contact (lawyer / ombudsperson / advisory member) for concerns about the owner(s) | TODO(owner), TODO(counsel) |
| Meeting or call with a named recipient | TODO(owner) |

Publish routes on `/speak-up` (`SPEAK_UP_CONTENT.otherRoutes` in `src/lib/speakUp.ts`) only after each has been tested end to end.

## 3. Promises (blank until counsel signs off)

- No-retaliation statement: TODO(counsel). Page slot: `SPEAK_UP_CONTENT.noRetaliation`.
- Confidentiality and identity disclosure rules: TODO(counsel). Page slot: `SPEAK_UP_CONTENT.confidentiality`.
- Acknowledgement and feedback deadlines: TODO(counsel). Set in `ethics_channel_policy` (`ack_days`, `feedback_days`); empty means no deadline is shown or computed.
- Applicable laws and thresholds (for example EU Directive 2019/1937 and national law): TODO(counsel).
- Disciplinary consequences for retaliation or bad-faith reports: TODO(counsel).

## 4. How a report is handled

Statuses: `received` → `acknowledged` → `in_review` → `closed` (outcome: substantiated, partially substantiated, unsubstantiated, out of scope, referred external). A step cannot be skipped and a closed case cannot be reopened. Every step needs a note; every view by a handler is logged in `ethics_report_events` (append-only, no report text). Handlers can send the reporter one short message (readable with the access code) and can recuse themselves; a recused handler can no longer see the case.

If the last eligible handler recuses (the call returns 0), or the concern is about the owner or the only admin: use the external route (`ethics-channel.md` section 5).

## 5. Data protection

- What the form stores: category, description, optional people/when/relationship, and name + contact only if the reporter chose not to be anonymous. No IP address, no request body in logs. Access code: only its SHA-256.
- Access: only active handlers who are also staff (`ethics_report_handlers`), through RPCs. No client has table access.
- Retention and deletion: TODO(counsel). `ethics_purge_report(id)` (service_role, closed cases only, leaves a tombstone with the case reference) exists; nothing runs it automatically.
- Information duties to people named in a report, access requests, lawful basis: TODO(counsel).
- Hosting and subprocessors for the web form (database, email): reconcile with `docs/compliance/subprocessor-reconciliation.md`. TODO(owner).

## 6. Go-live checklist (all must be true before linking the page publicly)

- [ ] Owner and deputy named (`docs/OWNERS.md`). TODO(owner)
- [ ] At least two handlers inserted (see below); none is likely to be the subject of a report. TODO(owner)
- [ ] `ETHICS_ALLOWED_ORIGINS` set if the site is served from origins other than `https://vireek.com` / `https://www.vireek.com`.
- [ ] Migration `20290315000000_ethics_reports.sql` applied; `supabase functions deploy ethics-report --no-verify-jwt`.
- [ ] Handler notice email tested (needs the email provider configured for `sendEmail`).
- [ ] Section 3 wording supplied by counsel and put into `SPEAK_UP_CONTENT`.
- [ ] One test report sent anonymously and one identified, acknowledged, answered and closed; reporter status check confirmed with the access code.
- [ ] Routes in section 2 tested; onboarding checklist updated (`docs/compliance/policies/onboarding-offboarding.md`).

## 7. Operating notes

Add a handler (SQL editor, service role; the user must have `profiles.is_staff = true`):

```sql
INSERT INTO public.ethics_report_handlers (user_id, note) VALUES ('<auth user id>', 'TODO(owner)')
ON CONFLICT (user_id) DO UPDATE SET is_active = true;
```

Handlers use these RPCs while signed in: `ethics_list_reports`, `ethics_get_report`, `ethics_transition_report`, `ethics_message_reporter`, `ethics_recuse_self`. There is no staff screen yet (open decision). With zero active handlers the web form closes itself and shows the other routes.

Quarterly: review counts by category, time to close and open cases together with the access review (`docs/compliance/insider-risk-monitoring.md`); with no reports, test the routes before concluding nothing is wrong.
