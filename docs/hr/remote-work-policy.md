# Remote work policy

> **DRAFT TEMPLATE, not approved, not legal advice.** Owner: `TODO(owner)` · Approved by: _pending_ · Last review: _pending_.
> `TODO(owner)` marks a company decision. `TODO(counsel)` marks text that needs legal review before use.
> It makes no compliance claim (see `src/lib/trust/claims.ts`). Security controls named below are only those the repository shows; anything else is labelled **proposed**.
> This file is under `docs/hr/`, so the policy-approval workflow (`../compliance/policies/README.md`, which reads only `docs/compliance/policies/`) does **not** track it. Decision: `TODO(owner)` (keep it here, or move a copy there to get hash-bound approval).

## 1. Scope

| Item | Decision |
|---|---|
| Applies to | `TODO(owner)` (employees; contractors and agency staff too?) · `TODO(counsel)` for classification |
| Work locations allowed | `TODO(owner)` list of countries or regions; others need written approval |
| Who approves a remote arrangement | `TODO(owner)` (role, not a person) |
| Exceptions | `TODO(owner)`: who may grant one, where it is recorded, how long it lasts |

## 2. Equipment

| Item | Provided by | Owned by | Returned on leaving |
|---|---|---|---|
| Laptop | `TODO(owner)` | `TODO(owner)` | Yes, per `../compliance/policies/onboarding-offboarding.md` |
| Phone / MFA device | `TODO(owner)` (company, or personal with a rule) | `TODO(owner)` | `TODO(owner)` |
| Peripherals and furniture | `TODO(owner)` | `TODO(owner)` | `TODO(owner)` |
| Internet and phone costs | `TODO(owner)` allowance or none (amounts only in the signed arrangement) | n/a | n/a |

- Personal devices for work (BYOD): allowed or not, and under what limits: `TODO(owner)`. Follow `../compliance/policies/acceptable-use.md` meanwhile.
- Expense reimbursement and its tax treatment by country: `TODO(counsel)`.
- Loss, theft or suspected compromise of any device or account: report **immediately** through `../compliance/policies/incident-response.md`. Do not wait to confirm. The notification clock for a personal-data breach can start when Vireek becomes aware (`../security/breach-notification.md`). Internal reporting deadline: `TODO(owner)`.

## 3. Security baseline

Taken from `../compliance/policies/access-control.md`. That policy is itself a draft, so each line is a requirement **once adopted**, not a control that exists today.

| Baseline | Source | Status in this repository |
|---|---|---|
| MFA on every workforce account (GitHub, Vercel, Supabase, Stripe, Twilio, Vapi) | listed as a gap in `access-control.md` | **Gap.** Enforced in provider dashboards, not in code. Evidence location: `TODO(owner)` |
| Staff-console access only through the staff gate and in-app MFA (AAL2) when enrolled | `is_vireek_staff()`, `src/components/ProtectedRoute.tsx` | Existing |
| Customer-account access by impersonation only, with a reason, limited in length and number | `../security/staff-impersonation-limits.md` | Existing |
| Staff and customer-data reads leave an audit trail; do not try to avoid it | `audit_log`, `staff_audit_log`, `../compliance/insider-risk-monitoring.md` | Existing |
| Periodic access review that includes remote staff | `access-control.md`; report: `scripts/compliance/access-review-report.mjs` | Procedure and evidence location are a gap: `TODO(owner)` |
| Secrets never kept in personal accounts, chat or local files | `../compliance/policies/secrets-key-rotation.md` | Policy draft |
| Annual security awareness training | `../compliance/policies/security-training.md`; completion facts are recorded via `src/lib/compliance/workforce.ts` | Policy draft |

**Proposed device baseline** (not in `access-control.md`, not enforced anywhere in this repository; confirm or change each): full-disk encryption on; automatic screen lock with a timeout of `TODO(owner)`; operating system and browser kept on supported, patched versions; a password manager for all work credentials; no work on shared or public computers; company-managed device inventory and remote-wipe ability: `TODO(owner)`.

**Network:** rules for public or shared Wi-Fi, VPN or zero-trust access, and home-router hygiene: `TODO(owner)`. Nothing in the repository requires a VPN.

## 4. Data handling

- Work with customer data only inside production systems and the staff console. No local copies, screenshots, or exports to personal storage or personal AI tools. Exports go through the audited paths.
- Classes and retention: `../compliance/policies/data-classification-retention.md` and `../compliance/data-map.md`. Customer recordings, transcripts and contact data are personal data: treat them as the most restricted class (`TODO(owner)` to confirm the label).
- AI tools: only those allowed by `../compliance/policies/acceptable-use.md`. Never paste customer data into others. List of approved tools: `TODO(owner)`.
- Calls and screens in shared spaces: keep customer information out of earshot and sight. Printing customer data: `TODO(owner)` (default: do not).
- Home-office paper and devices: store securely and destroy per `TODO(owner)`.
- Vendors and subprocessors reached from remote locations: `../compliance/policies/vendor-management.md`.

## 5. Working time and time zones

| Item | Decision |
|---|---|
| Core overlap window (time zone) | `TODO(owner)` |
| Expected response times | `TODO(owner)` |
| On-call and incident coverage across zones | `TODO(owner)`; incident contacts are in `../compliance/policies/incident-response.md` |
| Meeting norms (recording, notes, no-meeting blocks) | `TODO(owner)` |
| Time recording, overtime and rest periods | `TODO(counsel)` per jurisdiction |

Known limit: the staff off-hours alert rule uses a window of 22:00 to 06:00 **UTC** by default, so people working in other zones may trigger or miss alerts (`../compliance/insider-risk-monitoring.md`). Either adjust the window or tell affected staff what to expect: `TODO(owner)`.

## 6. Jurisdiction notes

One row per place where someone works. Remove rows that do not apply. Everything here is `TODO(counsel)`.

| Region | Employment status / permanent-establishment risk | Working time and right to disconnect | Home-office costs | Monitoring and employee-data rules | Export or sanctions limits on access |
|---|---|---|---|---|---|
| EU/EEA | TODO(counsel) | TODO(counsel) | TODO(counsel) | TODO(counsel) | TODO(counsel) |
| UK | TODO(counsel) | TODO(counsel) | TODO(counsel) | TODO(counsel) | TODO(counsel) |
| US (per state) | TODO(counsel) | TODO(counsel) | TODO(counsel) | TODO(counsel) | TODO(counsel) |
| Canada | TODO(counsel) | TODO(counsel) | TODO(counsel) | TODO(counsel) | TODO(counsel) |
| Other | TODO(owner) | | | | |

Also for counsel: health and safety duties for home workplaces, cross-border transfer when customer data is accessed from outside its storage region, and whether staff monitoring in `insider-risk-monitoring.md` needs notice or consultation where remote staff work.

## 7. Leaving and consequences

- Equipment return, access removal and the offboarding checklist: `../compliance/policies/onboarding-offboarding.md`. Departure feedback: `exit-interview.md`.
- Breach of this policy: consequences and process `TODO(counsel)`.
- Concerns about how this policy is applied: `../compliance/ethics-channel.md`.

## 8. Linked policies

| Policy | File |
|---|---|
| Information security | `../compliance/policies/information-security.md` |
| Access control and review | `../compliance/policies/access-control.md` |
| Acceptable use | `../compliance/policies/acceptable-use.md` |
| Secrets and key rotation | `../compliance/policies/secrets-key-rotation.md` |
| Data classification and retention | `../compliance/policies/data-classification-retention.md` |
| Incident response | `../compliance/policies/incident-response.md` |
| Logging and monitoring | `../compliance/policies/logging-monitoring.md` |
| Onboarding and offboarding | `../compliance/policies/onboarding-offboarding.md` |
| Security awareness training | `../compliance/policies/security-training.md` |
| Vendor management | `../compliance/policies/vendor-management.md` |

## 9. What the owner must supply

- [ ] Scope, allowed locations, approver and exception process (section 1)
- [ ] Equipment model, BYOD stance and any allowance (section 2)
- [ ] Evidence location for workforce MFA and the access-review procedure (section 3)
- [ ] Confirmation of each proposed device-baseline item and the network rules (section 3)
- [ ] Approved AI tools, printing and home-office paper rules (section 4)
- [ ] Core hours, response times and on-call coverage; decision on the UTC off-hours window (section 5)
- [ ] Counsel review of sections 2, 5, 6 and 7
- [ ] Decision whether this file should move under `docs/compliance/policies/` for approval tracking
