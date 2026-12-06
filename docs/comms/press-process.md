# Press process

Status: DRAFT operating process. Nothing here publishes anything. Legal review points are `TODO(counsel)`; names, mailboxes and timings Vireek has not decided are `TODO(owner)`. Do not fill either from memory.

Covers every statement made for the press: releases, pitches, quotes, interviews, briefing decks, press-page changes, and social posts that announce news. Release text template: [press-release-template.md](press-release-template.md).

Not covered here (use these instead):

| Situation | Use |
| --- | --- |
| Outage or customer-impacting incident | [../runbooks/incident-comms.md](../runbooks/incident-comms.md) |
| Breach or personal-data incident | [../runbooks/breach-notification.md](../runbooks/breach-notification.md) and `SECURITY.md` |
| Subpoena, regulator or law-enforcement contact | [../compliance/legal-request-process.md](../compliance/legal-request-process.md) |
| Industry analysts | [../brand/analyst-plan.md](../brand/analyst-plan.md) |

## 1. Roles

Roles come from `BRAND_GOVERNANCE.md` §1; until a name is filled in there, the Brand owner is accountable. Names live in [../OWNERS.md](../OWNERS.md), not here.

| Role | Owns | Name |
| --- | --- | --- |
| Spokesperson | Speaks on the record; final approver of quotes. Gap G6 in `analyst-plan.md` is still open | TODO(owner) |
| Brand owner | Narrative, boilerplate, press-page assets | TODO(owner) |
| Content/i18n owner | Copy and voice (`docs/voice-and-tone.md`) | TODO(owner) |
| Trust owner | `docs/claims-register.json`, customer consent, legal sign-off routing | TODO(owner) |
| Technical reviewer | Accuracy of product and capability statements | TODO(owner) |
| Counsel | Items in the "counsel required" list below | TODO(counsel) |
| Corrections owner | Handles errors after publication (section 8) | TODO(owner) |

## 2. Approval chain

A release, quote or page change does not go out until every row that applies is signed in the approval record (template file, part C). **The person who drafted it cannot be its only approver**, the same rule as `incident-comms.md`.

| # | Stage | Who | What they check | Output |
| --- | --- | --- | --- | --- |
| 1 | Brief | Requester | Audience, news, date, who is quoted | One-paragraph brief |
| 2 | Draft | Author | Follows the template; every factual statement listed in the claim sheet | Draft + claim sheet |
| 3 | Fact-check | Trust owner | Section 5 below | Claim sheet marked |
| 4 | Technical check | Technical reviewer | Product behaviour, integrations, dates, limits | Signed line |
| 5 | Brand and voice | Brand owner + Content owner | Name and ™ use, plain English, no absolutes, AI disclosure | Signed line |
| 6 | Counsel (when required) | Counsel | See list below | Written ok, dated |
| 7 | Third-party text | Each named person or company | Written approval of the exact words | Saved reply |
| 8 | Final approval | Spokesperson | Whole package read once, after all changes | Signed line, time |
| 9 | Release and log | Brand owner | Send or publish exactly the approved text; log it (section 7) | Log entry |

**Counsel required** (stage 6) if the text contains any of: a regulatory, legal, privacy or security statement; a certification; a competitor comparison; a named customer, partner or vendor; a financing, valuation, revenue or headcount statement; a forward-looking statement; a trademark-status statement; or anything about an incident. Final list and wording: TODO(counsel).

Any edit after stage 8 sends the text back to stage 3 for the changed sentence and to stage 8 for re-approval.

## 3. Embargo

An embargo is an agreement, not a stamp on a document. Operational rules (legal wording TODO(counsel)):

1. Offer embargoed material only to a named journalist who has agreed to the exact release time **in writing before** they receive anything.
2. Every embargoed send carries: release date, time and timezone (TODO(owner): choose a standard timezone), the headline, and one line stating the material is under embargo until then.
3. Keep an embargo list per release: name, outlet, date agreed, copy of the agreement.
4. Do not commit embargoed text, drafts or unreleased numbers to this repository or any branch. Keep them in the private comms folder (TODO(owner): location). The template stays blank here.
5. The press page, blog and social posts go live at or after the embargo time, never before. Page changes are prepared as a PR but not merged until then.
6. If an embargo is broken: Spokesperson decides within TODO(owner) hours whether to release early; record what happened in the log. No retaliation messages to the outlet.
7. Without a signed-off embargo, treat everything sent as public.

## 4. Boilerplate

One source of truth: `BOILERPLATE` in `src/pages/PressPage.tsx`. The release template points to it with a placeholder; paste the live text verbatim at send time. Do not keep a separate copy in this folder, because a third copy would drift.

**Known drift (snapshot reviewed):** `BRAND.description` in `src/lib/brand/brandConfig.ts` also says it is reused by the press kit, but its wording differs from `BOILERPLATE`. Decision needed: which is canonical (TODO(owner)). Until then, the press page version is the one journalists see.

Fact-check the boilerplate like any other text. Phrases that need a source or softer wording before the next release: "every call", "24/7", "syncs with the CRM tools contractors already use", and "a missed call never becomes a lost job". `BRAND_GOVERNANCE.md` §3 treats absolutes as copy problems: qualify with scope, date and source, or drop. The industries listed must match `src/lib/industries.ts`. If the persona is named, say it is AI (rule in `brandConfig.ts`).

## 5. Fact-check against the claims register

Register: `docs/claims-register.json`. Rules: [../compliance/claims-gate.md](../compliance/claims-gate.md). **In the snapshot reviewed the register has no entries**, so any figure, comparison, certification, customer count, rating or superlative is unmapped and cannot go in a release until real evidence is filed. Reword to what you can prove, or remove it.

1. **List every factual statement** in the claim sheet (template part B): numbers, dates, comparisons, "first/only/best", capabilities, integrations, customers, quotes, forward-looking statements.
2. **Run the detector** on the draft. It finds numeric and comparative patterns only:
   ```bash
   node -e "import('./scripts/claims-gate/detect.mjs').then(m=>{const t=require('fs').readFileSync(process.argv[1],'utf8');for(const h of m.scanText(t,'.md'))console.log(h.line,h.kind,h.token)})" path/to/draft.md
   ```
   Every hit needs a register entry or a reworded sentence. **No hits does not mean no claims**: "24/7", "every call" and "never miss" are not caught. Check those by hand.
3. **Map each statement** to one of: a register entry id (https evidence, named owner, dated, within 540 days, not expired); a documented not-a-claim exemption (Trust owner approves); or a primary internal source the Technical reviewer confirms (product behaviour only).
4. **Certifications** (SOC 2, ISO, HIPAA, PCI, GDPR, WCAG) only with the matching `cert:*` entry and wording allowed by `src/lib/trust/claims.ts`. Run `npm run claims:check` and `npm run claims:gate` before any press-page PR.
5. **Customers and quotes:** a named customer, logo or quote needs written, dated consent for that use. Advisory-board membership is not consent (`docs/customer-advisory/README.md`); public stories follow `src/lib/customerStories.ts` (illustrative until permission is recorded).
6. **Third-party marks and logos:** descriptive use only, per `/trademark-policy`. Trademark status of Vireek's own marks: see [../ip/trademark-clearance.md](../ip/trademark-clearance.md); say nothing beyond ™.
7. **Do not cite the press page, a prior release, or a competitor's claim as the source.** Sources are primary: data export, report, signed document, product behaviour you observed.
8. The Trust owner marks the claim sheet complete. An unresolved row blocks stage 8.

## 6. Connection to the existing Press page (no publishing)

The page is `src/pages/PressPage.tsx`, route `/press` (listed in `docs/ROUTES.md`, wired in `src/App.tsx`, linked from `src/components/Footer.tsx`). Founder details come from `src/lib/founder.ts`. This process edits none of it. Page changes are ordinary PRs reviewed by the Brand owner and Trust owner; run `npm run claims:gate` and `npm run claims:check` on them.

| Page section | Source in code | Update when | Check before it changes |
| --- | --- | --- | --- |
| Company boilerplate | `BOILERPLATE` | Positioning or capability changes | Section 5 |
| Quick facts | `QUICK_FACTS` ("Team: Remote-first, early-stage", industries, website, contact) | Facts change | Technical reviewer; industries vs `src/lib/industries.ts` |
| Brand assets (4 downloads) | `BRAND_ASSETS` | Logo or OG image changes | Brand owner; files exist in `public/` |
| Screenshots (6) | `SCREENSHOTS` | UI changes | No customer data visible; Brand owner |
| Founder | `src/lib/founder.ts` | Bio or role changes | Spokesperson approves the text |
| Press contact | `PRESS_EMAIL` | Mailbox changes | A monitored mailbox exists |
| In the news | Empty-state card in the page | Coverage appears | Link verified; the "has not yet been covered" sentence becomes false and must be removed in the same PR |
| Releases (none today) | Not in the page | First approved release | Add a section by PR only after stage 8; use the release headline, date and link, not a copy |

**Findings from the snapshot** (verified by reading the repo; for the owner to decide, not fixed here):

1. `BRAND_ASSETS` links `/assets/logos/logo-dark.png` and `/assets/logos/logo-light.png`. Neither file exists under `public/` in the snapshot, so both downloads would fail. The other asset and screenshot files exist. Confirm on the live site.
2. `FOUNDER_NAME` in `src/lib/founder.ts` is the placeholder `'Founder & CEO'` and its own comment says to replace it before publishing.
3. `PRESS_EMAIL`, `FOUNDER_EMAIL` and `LEGAL_ENTITY.email` are the same personal address. Decide on a monitored role mailbox (TODO(owner)); do not assume one exists.
4. The page promises replies "usually the same day" and says there is "No PR agency". Confirm both are true or change the wording, and set the response target in section 7.

## 7. Inbound inquiries and log

1. Acknowledge every press inquiry within TODO(owner) hours. The page says "usually the same day"; keep the target consistent with it.
2. Brand owner triages: product or founder questions go to the Spokesperson; incidents, legal, security, customers, financials, or any request for comment on a third party go to the owner in the table above and are not answered ad hoc.
3. No "off the record" or background conversations until the Spokesperson has agreed rules per journalist (TODO(owner)).
4. Never confirm a customer, partner or investor relationship without their written consent.
5. Do not speculate, and do not promise features, dates or numbers.

Log (private folder; retention TODO(counsel)). One row per inquiry or release:

| Date | Outlet / journalist | Topic | Handled by | Approvals (stages) | Embargo? | Sent text (file) | Outcome / coverage link |
| --- | --- | --- | --- | --- | --- | --- | --- |
| TODO | TODO | TODO | TODO | TODO | TODO | TODO | TODO |

## 8. Corrections

If published text is wrong: the Corrections owner confirms the error against the primary source, fixes Vireek's own page the same day, and asks the outlet to correct in writing. Record in the log. If the error was a claim that lacked evidence, add the cause to the claim sheet and fix the missing step before the next release.

## 9. Open items for the owner

- Name the roles in section 1 (`docs/OWNERS.md`) and fill the TODOs above.
- Decide the canonical boilerplate (section 4) and resolve the findings in section 6.
- Engage counsel for stage 6 and the embargo wording.
- Decide where the private comms folder lives.
- The register is empty: no release can carry a number, comparison or certification until evidence exists.
