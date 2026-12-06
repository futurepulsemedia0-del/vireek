# EU Digital Services Act (Regulation (EU) 2022/2065): applicability and notice-and-action

Status: DRAFT working document. **Not legal advice.** Every conclusion below is preliminary and marked TODO(counsel).
Code: `supabase/migrations/20290312000100_dsa_notice_and_action.sql`, `src/lib/dsaReports*.ts`,
`src/components/ReportContentButton.tsx`, `src/pages/admin/StaffContentReportsPage.tsx` (`/staff/content-reports`).

## 1. Facts we still need (TODO(owner))
| Fact | Why it matters | Value |
|---|---|---|
| Offered to recipients in the EU? (Art. 2, "substantial connection") | Scope | TODO(owner) |
| Established in the EU? Which member state? | Legal representative (Art. 13), competent authority | TODO(owner) |
| Headcount and turnover/balance sheet (micro/small enterprise test) | Exemptions from the online-platform and transparency chapters | TODO(owner) |
| Is the Community forum open to anyone who can sign up? | Whether it counts as "dissemination to the public" | TODO(owner) |

## 2. Surfaces that host user content (from the repository, verified unless marked)
| Surface | Route | Audience | Preliminary classification | Report button |
|---|---|---|---|---|
| Talent job board postings | `/talent`, `/talent/jobs/:slug` | **Public, no login** | Hosting service; likely online platform (stored at a business's request, shown to the public) | **Added** (`talent_posting`) |
| Community forum threads/replies | `/dashboard/community*` | All signed-in accounts (cross-tenant) | Hosting service; online platform if sign-up is open (see 1) | **Added** (`community_thread`, `community_reply`) |
| Talent ratings and comments | engagement pages | Counterpart only (double-blind) | Hosting, not public | Existing dispute flow: `docs/policies/talent-ratings-moderation.md` (not changed) |
| Win Cards | `/win/:token` | Anyone with the link | Hosting; public by link. NOT VERIFIED whether owner content can be illegal here | **Missing**, TODO |
| Website/review widgets (`websiteWidgets`, `TrustBadgeSettingsPage`) | customer sites | Public on third-party sites | NOT VERIFIED what user text is shown | **Missing**, TODO |
| Customer review submission | `/review/:token` | Business only (verify whether shown publicly) | NOT VERIFIED | **Missing**, TODO |
| Tenant business data (customers, jobs, invoices, files) | dashboard | Tenant only | Hosting service (storage) but not public | Account-level contact (section 5) |
| `/marketplace` | `/marketplace` | Public | Static marketing page in this repo: no user content found | Not needed |
| Other marketplaces (parts, skills, labor, leads, agents) | various | NOT VERIFIED | If consumers can contract with traders, trader-traceability duties (Art. 30) could apply | TODO(counsel) |

Preliminary view, TODO(counsel): all tenant storage is a hosting service; Art. 16 (notice and action) applies to every hosting service.
The online-platform chapter (internal complaints Art. 20, out-of-court bodies Art. 21, trusted flaggers Art. 22, misuse Art. 23,
transparency Art. 24, dark patterns Art. 25) applies only to surfaces that publish to the public, and may not apply at all if Vireek
is a micro or small enterprise. Counsel to confirm both questions and whether an EU legal representative is required.

## 3. Obligations and status
| Duty | Status | Next step |
|---|---|---|
| Art. 11/12 points of contact (authorities / users) | **Not done** | Publish an electronic contact point and the languages accepted. TODO(owner) address, TODO(counsel) wording |
| Art. 13 legal representative (non-EU provider) | Unknown | TODO(counsel) |
| Art. 14 terms: content restrictions, moderation, complaint system | Not verified in the Terms and Acceptable Use pages | TODO(counsel) review |
| Art. 16 notice mechanism, electronic, elements checked | **Done in code** (SQL not executed here) | Verify, then publish the policy page |
| Art. 16(4) acknowledgement of receipt | In-app reference number only. **No e-mail sent** | Add e-mail via the existing mail path. TODO(owner) |
| Art. 16(5) tell the notifier the decision + redress | **Not done** (decision stored, nobody notified) | Same mail path |
| Art. 17 statement of reasons to the affected author | Stored and readable via `dsa_my_decisions()`. **No screen and no e-mail yet** | Add a screen in the author's account |
| Art. 18 report suspected criminal offences | Not done | TODO(counsel): process and authority |
| Art. 20 internal complaint handling (appeal) | **Not done** | Only if online platform |
| Art. 15/24 transparency reports | Not done; the log table supports counting | Only if required |
| Orders from authorities (Art. 9/10) | Covered by `docs/compliance/legal-request-process.md` (confirm it names DSA orders) | TODO(counsel) |

## 4. Notice-and-action flow (as implemented)
1. A visitor opens **Report** on a thread, reply or job post (no account needed) and gives: category, explanation (20 to 3000 chars),
   name and e-mail (optional only for the child-sexual-abuse category), and a good-faith statement. The exact URL is captured automatically.
2. `dsa_submit_report` validates, records a hash of the content as reported (no copy), returns a reference `DSA-XXXXXXXXXXXX`.
   Limits: 20/24 h per signed-in user, 5/h per e-mail, 200/h anonymous in total; a repeat by the same person for the same content returns the same reference.
3. Staff open `/staff/content-reports`, take the report (a staff member cannot take or decide a report they filed or one about their own content), review the current content.
4. Decision: remove or no action, with a ground (illegal content / our rules), a category, and a note. Removal hides community content (author still sees it)
   or closes the job post. The statement of reasons is stored with the decision.
5. Not yet: messages to notifier and author, appeal. Response-time targets: TODO(owner), none invented here.
Child-sexual-abuse category: staff UI does not display the content. Escalation procedure: TODO(counsel).

## 5. Contact point template (fill in, then publish on a public page and link it from the footer)
- Electronic contact for authorities (Art. 11): TODO(owner)
- Electronic contact for recipients (Art. 12): TODO(owner)
- Languages accepted: TODO(owner)
- Legal representative in the EU (Art. 13), if required: TODO(counsel)

## 6. Data handling
Notifier name/e-mail are personal data held in `dsa_content_reports`, visible to staff only. Retention period, privacy-notice text and what happens
on notifier erasure: TODO(counsel). The reports table is not tenant-keyed, so it is not in the tenant export or the account-erasure sweep; decide whether that is right.
