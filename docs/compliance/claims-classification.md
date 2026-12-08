---
owner: TBD
kind: reference
area: compliance
last_tested: n/a
next_test: n/a
---

# Claims classification (task 20)

> Reviewed against the repository snapshot, not against the 2026-11-03 inventory. **Not legal advice.** Wording marked `[COUNSEL]` needs a lawyer. Nothing here is evidence: `docs/claims-register.json` is unchanged and still has `claims: []`.

## What the 44 rows turned out to be

`PUBLIC_CLAIMS_INVENTORY.md` lists mentions of compliance terms, not claims. Reviewing each row in context (current text, not the old line numbers, which have drifted) gives:

| Class | Meaning | Rows |
|---|---|---|
| **A** | Positive claim, supporting material exists in the repo → draft register entry (evidence fields `TODO(owner)`) | 5 |
| **B** | Positive claim that nothing in the repo supports → softer or removed wording | 0 of the 44 (2 found outside the list, fixed below) |
| **C** | Not a positive claim: an explicit "we do NOT hold this" statement, a code comment, a definition, a UI label | 39 |

Three rows no longer exist in the old form because the copy was already corrected after the inventory was generated: `SecurityPrivacy.tsx:29` and `TrustBar.tsx:6` (were "End-to-End Encryption/Encrypted", now "in transit and at rest") and `TrustBar.tsx:9` (was "Multi-Region", now "Audit Log"). They match the registry statements `security.e2e-encryption` and `infra.multi-region` in `src/lib/trust/claims.ts`. They are counted in class C.

The two examples in the brief (an annual third-party penetration test, uptime guarantees) are **not present in public copy** in this snapshot. The registry already says the pentest is only "planned" (`security.pentest`, status `planned`, no completed report), and the SLA text is a commitment, not a guarantee of measured uptime.

## Row by row

Paths are current. "Gate" = whether `npm run claims:gate` would flag it (it only detects numeric/comparative wording).

| # | File:line (inventory) | Current text, short | Class | Gate | Action |
|---|---|---|---|---|---|
| 1 | `SecurityPrivacy.tsx:29` | title "Encryption in transit and at rest" | C | no | Already reworded. Matches registry `security.e2e-encryption`. None |
| 2 | `SecurityPrivacy.tsx:45` | "targeting 99.9% monthly uptime under our published SLA" | A | yes | Draft `sla.uptime-99-9` |
| 3 | `SecurityPrivacy.tsx:62` | badge "Uptime SLA: 99.9% Target" | A | yes | Same draft. See open question on "Target" vs "commitment" |
| 4 | `SlaContent.tsx:187` | "Vireek targets a 99.9% monthly uptime" | A | yes | Same draft. **[COUNSEL]** wording |
| 5 | `SlaContent.tsx:227` | credit tier "Below 99.9% but at or above 99.0% — 10%" | A | not detected today | Same draft covers the figure; credit schedule is legal text, not edited |
| 6 | `TrustBar.tsx:6` | "Encrypted in Transit & at Rest" | C | no | Already reworded. None |
| 7 | `TrustBar.tsx:7` | "99.9% Uptime SLA" | A | yes | Same draft |
| 8 | `TrustBar.tsx:9` | "Audit Log" | C | no | Was "Multi-Region"; fixed. None |
| 9 | `brandFacts.ts:96` | guardrail: page does NOT claim SOC 2 / HIPAA / PCI / ISO | C | no | None |
| 10–11 | `complianceStatus.ts:4–5` | header comment: holds NO SOC 2 / HIPAA BAA / PCI attestation | C | no | None |
| 12–13 | `complianceStatus.ts:27,29` | type id and doc comment | C | no | None |
| 14–16 | `complianceStatus.ts:44–46` | id, name, `heldLabel` for SOC 2 | C | no | None |
| 17 | `complianceStatus.ts:50` | "has not completed a SOC 2 audit … does not hold a SOC 2 report" | C | no | Negative statement, matches `cert.soc2` |
| 18 | `complianceStatus.ts:52` | "There is no SOC 2 report to share" | C | no | None |
| 19–22 | `complianceStatus.ts:55–58` | HIPAA id, name, `heldLabel`, definition | C | no | None |
| 23–24 | `complianceStatus.ts:61,63` | "does not claim HIPAA compliance … no BAA" | C | no | Matches `cert.hipaa` |
| 25–26 | `complianceStatus.ts:67–68` | PCI DSS name, `heldLabel` | C | no | None |
| 27–28 | `complianceStatus.ts:73,75` | "does not hold its own PCI DSS attestation"; Stripe's attestation is Stripe's | C | no | Matches `cert.pci` |
| 29–32 | `evidenceRequest.ts:17,22–24` | request-form option labels | C | no | Labels for a question form, not claims |
| 33–34 | `glossary.ts:722,725` | glossary definition of SOC 2 (generic) | C | no | Generic definition; does not say Vireek holds it |
| 35–36 | `glossary.ts:750,751` | glossary definition of PCI DSS (generic) | C | no | Same |
| 37 | `outcomePricing.ts:285` | input validation bound 99.99 | C | not scanned | Not public copy; the file is not in the gate's sources |
| 38 | `securityWhitepaper.ts:9` | comment: never add a certification claim | C | no | Guarded by `securityWhitepaper.test.ts` |
| 39–40 | `ComplianceStatusPage.tsx:34,349` | page description / heading "where Vireek stands" | C | no | Neutral wording |
| 41–42 | `SecurityPage.tsx` (comment, now lines 21–22) | comment: do not imply a certification | C | no | None |
| 43 | `TrustCenterPage.tsx` (comment, now line 29) | comment: no "SOC 2 certified" badge | C | no | None |
| 44 | `TrustCenterPage.tsx` (now line 390) | "SOC 2 report … here as soon as they're formally completed" | C | no | Forward-looking, conditional. Keep reviewing: "as soon as" reads as a promise; **[COUNSEL]** if you want it softer |

## Found during review, outside the 44 (class B, applied)

Both are in `src/components/sections/SecurityPrivacy.tsx` (public Security section). Each is contradicted by something else in the repo.

| Was | Why it is unsupported | Now |
|---|---|---|
| "Every call and message is encrypted in transit and at rest. Customer data never sits exposed." | Absolute wording. The registry statement for this topic is narrower: data is protected in transit and at rest **on the hosting platform** (`security.e2e-encryption`). "Never exposed" cannot be shown. | "Data is protected in transit and at rest on our hosting platform." |
| "…your data is never sold or shared with third parties." | `src/lib/subprocessors.ts` lists call audio and transcripts going to voice, AI, telephony and email providers. "Never shared with third parties" contradicts that list. "Not sold" is supported by `PrivacyContent.tsx`. | "Your data is not sold. It is processed by the service providers that help run Vireek, listed on our sub-processor page." |

## Left unchanged, for your decision (not clearly unsupported)

| Where | Wording | Why it is only a flag |
|---|---|---|
| `TrustBar.tsx:26` | "Bank-grade infrastructure…" | Vague comparative with no defined meaning. Not contradicted by the repo, so not rewritten. Suggest removing; your call |
| `SecurityPrivacy.tsx:45` | "enterprise-grade cloud infrastructure" | Same kind of wording |
| `SecurityPrivacy.tsx:61` | badge "GDPR: Aligned" | "Aligned" is soft, and a DPA page and DPIA draft exist, but there is no register entry and no counsel sign-off. **[COUNSEL]** |
| `TrustBar.tsx:8` | "24/7 Availability" | Describes the voice agent answering; not an uptime claim, but check it against the SLA exclusions |
| `SlaContent.tsx` s.2 vs s.5 | "targets" vs "commitment" | Section 2 says "targets"; section 5 pays credits against "the commitment in Section 2"; the registry calls it a commitment. **[COUNSEL]** must pick one |
| `OutcomePricingPage.tsx:221` | default name "N% uptime guarantee" | A tenant's own proposal to its customer, generated in the dashboard; not Vireek's claim. Mentioned so nobody mistakes it for one |

## Inventory drift to know about

The inventory reports 44 matches generated on 2026-11-03; the method is not in the repo. My own grep for the same terms (end-to-end encrypt, 99.9, 99.99, multi-region, SOC 2, HIPAA, PCI DSS) over `src/**/*.ts(x)`, tests excluded, finds 76 lines on this snapshot. Part of the gap is multiple matches per row and new files since November. Regenerate the inventory against your live repo before relying on the count of 44.

## Files in this change

| File | Purpose |
|---|---|
| `docs/compliance/claims-classification.md` | this document |
| `docs/compliance/claims-register.drafts.json` | draft entry `sla.uptime-99-9`, all evidence fields `TODO(owner)`, deliberately **not** in the live register |
| `scripts/claims-gate/drafts.test.mjs` | keeps drafts from becoming fake evidence |
| `src/components/sections/SecurityPrivacy.tsx` | the two wording fixes above |

## What the owner must supply to activate the draft

1. A real `https://` URL for the proof you accept for the SLA commitment (e.g. the published SLA).
2. Owner name, `issuedAt`, and `expiresAt` (max 540 days after `issuedAt`).
3. **[COUNSEL]** decision on "targets" vs "commitment", then update the three public places to match.
4. Then move the entry into `docs/claims-register.json` and run `npm run claims:gate`.
