# Insurance register (fill-in template)

> **Blank by design. This file does NOT state that Vireek holds, has bound, has applied for, or has been quoted any insurance.** Nothing in the repository evidences a policy, declarations page, binder, certificate, broker engagement or claims history. No limits, retentions, premiums or carrier names appear here; every one is `TODO(owner)` until a declarations page is in hand.
>
> Not legal, financial or insurance advice. Coverage wording, adequacy and contract interplay are `TODO(counsel)` / broker questions.

Owner of this register: `TODO(owner)` (name and deputy) · Last reviewed: `TODO(owner)` · Next review: at each renewal and after any material change (new entity, new data class, new region, major incident, new AI feature).

Related, existing, not repeated here: `docs/compliance/insurance-program.md` (broker discussion pack, underwriting answer sheet, gaps list), `docs/compliance/soc2/READINESS_REPORT.md`, `docs/security/partner-security-questionnaire.md`.

**Do not confuse** the customer-facing insurance-claims feature (`src/pages/InsuranceClaimsPage.tsx`) with Vireek's own insurance. It is product functionality, not coverage held by Vireek.

---

## 1. Policy register (fill only from the declarations page)

| Line | Carrier | Policy no. | Claims-made / occurrence | Retro date | Period start | Period end | Limit | Retention | Broker | Declarations page (repo-relative path or vault link) |
|---|---|---|---|---|---|---|---|---|---|---|
| Cyber | — | — | — | — | — | — | — | — | — | — |
| Tech E&O | — | — | — | — | — | — | — | — | — | — |
| GL | — | — | — | — | — | — | — | — | — | — |
| D&O | — | — | — | — | — | — | — | — | — | — |

Rules: never fill a cell from memory, a quote, a proposal or marketing material. Keep the declarations page in a controlled location, not in this repository if it contains confidential terms `TODO(owner)`. For claims-made lines, record the retroactive date: losing it at renewal is a coverage event `TODO(counsel)`.

## 2. Renewal calendar

| Line | Renewal date | Submission starts (days before) | Application signed by (officer) | Evidence refreshed (date) | Status |
|---|---|---|---|---|---|
| Cyber | — | — | — | — | — |
| Tech E&O | — | — | — | — | — |
| GL | — | — | — | — | — |
| D&O | — | — | — | — | — |

Before every submission re-run the evidence check described in `docs/compliance/insurance-program.md` section 5. An officer signs the application; an inaccurate answer can have coverage consequences `TODO(counsel)`.

## 3. Broker and contacts

| Role | Name / firm | Email / phone | Engagement documented (path or link) |
|---|---|---|---|
| Broker | — | — | — |
| Carrier claims line (cyber) | — | — | — |
| Carrier claims line (E&O) | — | — | — |
| Breach counsel / forensics panel named in policy | — | — | — |

## 4. Notices and claims log

| Date | Line | Event or circumstance | Notice given to carrier (date, by whom) | Carrier reference | Status |
|---|---|---|---|---|---|
| — | — | — | — | — | — |

Notice deadlines and "circumstance" reporting rules differ by policy: `TODO(counsel)`. Align with `docs/security/breach-notification.md` and `docs/incident/incident-management.md` so the incident owner knows when to call the carrier.

---

## 5. Exposure checklist (derived from the repository)

Each row states what the code or docs show, which line it may touch, and the question to take to the broker. "Lines" are prompts for discussion, not conclusions. Tick **Raised** when the question has gone to the broker, and record the answer in section 4 or the broker file, never here as a coverage claim.

### 5.1 Voice AI

| # | Exposure (repository evidence) | Lines to raise | Question for the broker | Raised |
|---|---|---|---|---|
| V1 | AI agent answers and places calls for customers: `supabase/functions/call-bridge-voice`, `supabase/functions/pbx-voice`; risk tiers in `docs/security/voice-risk-tiers.md`. Mishearing or wrong output can cost a customer a job or revenue. | Tech E&O | Does the policy respond to AI-generated errors and to failure to perform? Any AI exclusion or sub-limit? | [ ] |
| V2 | Emergency handling is a known boundary: `docs/compliance/emergency-policy.md`. | Tech E&O, GL | How does the policy treat bodily injury or property damage that follows a missed or mishandled emergency call? | [ ] |
| V3 | Call audio and transcripts are stored: `docs/compliance/data-map.md` (D1 and neighbouring rows), `docs/compliance/call-recording-vendor-capability.md`. | Cyber | Is a breach of recordings covered, and are regulatory fines and wrongful-collection claims in scope? | [ ] |
| V4 | Recording consent, AI disclosure and automated-calling rules vary by state: `docs/compliance/voice-consent-and-ai-disclosure.md`, `docs/compliance/state-ai-laws.md`, `docs/compliance/state-dnc.md`, `docs/compliance/dpia-voice-ai.md`. | Cyber (privacy liability), Tech E&O | Are wiretap, TCPA-type and state privacy claims covered, excluded or sub-limited? | [ ] |
| V5 | Voice cloning: `supabase/functions/clone-voice` sends samples to ElevenLabs (`docs/compliance/data-map.md` D9); deletion path `supabase/functions/delete-cloned-voice`; handling in `docs/compliance/voice-clone-data.md`. | Tech E&O (media / IP), Cyber | Does the policy cover right-of-publicity, impersonation and biometric-privacy claims? | [ ] |
| V6 | Voice-specific attack and incident handling is documented: `docs/security/voice-threat-model.md`, `docs/security/voice-incident-response.md`. | Cyber | Does the policy's incident-response panel and notice process fit this runbook? | [ ] |
| V7 | AI liability allocation between Vireek, customers and providers: `docs/compliance/ai-liability-matrix.md`. | Tech E&O | Does the contractual-liability exclusion remove cover for liabilities Vireek assumes by contract? | [ ] |

### 5.2 Payments and money movement

| # | Exposure (repository evidence) | Lines to raise | Question for the broker | Raised |
|---|---|---|---|---|
| P1 | Card payments and subscription billing run through Stripe: `src/lib/subprocessors.ts`; Connect onboarding `supabase/functions/stripe-connect-onboarding`; disputes `supabase/functions/stripe-dispute-webhook`. Vireek holds no PCI DSS attestation of its own (`src/lib/complianceStatus.ts`) `TODO(owner)` confirm. | Cyber, Tech E&O | Are payment-card-industry fines and assessments covered? Does the policy ask for a PCI status Vireek cannot show? | [ ] |
| P2 | Pay by phone: card data is captured on calls: `docs/pci-pay-by-phone.md`, `supabase/functions/phone-payment-control`. | Cyber | Is a card-data exposure through the voice path inside the cyber definition? | [ ] |
| P3 | Bank links through Plaid and bank data in the control plane: `supabase/functions/bank-connect`, `docs/compliance/data-map.md` D7. | Cyber | Are bank-credential and transaction-data breaches covered, including at the provider? | [ ] |
| P4 | Funds-movement features: `supabase/functions/instant-payouts`, `supabase/functions/pay-by-bank-actions`, `supabase/functions/trust-bank-alerts`, `supabase/functions/payment-protection`; design in `docs/payments/homeowner-payment-protection.md`. | Crime / social engineering, Tech E&O | Is there cover for funds-transfer fraud and for losses of money held on behalf of others? Does it apply to customer funds at all? | [ ] |
| P5 | Financing, partner lending and insurance referrals are inventoried as licensing questions, not answered: `docs/compliance/licensing-audit-financing-payments.md`. | Tech E&O, D&O | Are regulatory-licensing claims excluded? Does referral activity need its own cover? `TODO(counsel)` | [ ] |
| P6 | No payment-approval control is documented in the repository `TODO(owner)` confirm. | Crime | Which controls (dual approval, call-back) does the carrier require before cover applies? | [ ] |

### 5.3 Customer and tenant data

| # | Exposure (repository evidence) | Lines to raise | Question for the broker | Raised |
|---|---|---|---|---|
| D1 | Multi-tenant data in one Postgres with row-level security: `docs/security/rls-audit.md`, `docs/compliance/cross-tenant-data-flows.md`. A cross-tenant exposure is one incident with many affected customers. | Cyber, Tech E&O | Is one tenant-isolation failure one claim or many? How does the aggregate limit behave? | [ ] |
| D2 | Data classes and where they live: `docs/compliance/data-map.md`; sub-processors in `src/lib/subprocessors.ts` and `docs/compliance/subprocessor-reconciliation.md`. | Cyber | Is a breach at a sub-processor covered, and is the sub-processor list the underwriter sees complete? | [ ] |
| D3 | Notification duties and owner: `docs/security/breach-notification.md`, `docs/security/breach-notification-rules.json`. | Cyber | Are notification costs sub-limited by jurisdiction, and is the notification vendor pre-approved by the carrier? | [ ] |
| D4 | Recovery and continuity: `docs/DB_BACKUP_RESTORE.md`, `docs/SLO.md`. Whether backups were ever restored is unverified `TODO(owner)`. | Cyber (business interruption, restoration) | What waiting period and proof of loss does business-interruption cover require? | [ ] |
| D5 | Contract terms that set the loss ceiling and carve-outs are in `src/components/sections/MsaContent.tsx` and summarised in `docs/compliance/insurance-program.md` section 1.1. | Cyber, Tech E&O | Do the uncapped carve-outs (confidentiality, indemnity) fit the limits being considered? `TODO(counsel)` | [ ] |
| D6 | Security posture an underwriter will ask about (MFA, backups, incident roster, SOC 2 status): `docs/compliance/soc2/READINESS_REPORT.md`. | Cyber | Which controls move price or availability? Which can be fixed before renewal? | [ ] |

### 5.4 Corporate lines (D&O, GL)

| # | Exposure (repository evidence) | Lines to raise | Question for the broker | Raised |
|---|---|---|---|---|
| C1 | Entity structure and any restructure change who is insured: `docs/brand/RESTRUCTURE_RUNBOOK.md`, `docs/compliance/transfers-and-contracts.md`. | D&O, all lines | Do named insureds, subsidiaries and change-of-control terms match the entity plan? `TODO(counsel)` | [ ] |
| C2 | Public compliance and performance claims create misrepresentation risk: `docs/compliance/PUBLIC_CLAIMS_INVENTORY.md`, `docs/compliance/claims-gate.md`. | D&O, Tech E&O | Is misrepresentation in marketing or contracts covered? | [ ] |
| C3 | GL: premises, events and certificate-of-insurance requests from customers. None are evidenced in the repository `TODO(owner)`. | GL | Which customer or vendor contracts require a certificate and what wording? | [ ] |

---

## 6. What the owner must supply

- Whether any policy exists, plus declarations pages: `TODO(owner)`
- Broker choice and engagement: `TODO(owner)` / `TODO(counsel)`
- Entity, headcount, jurisdictions, revenue and record counts for the application: `TODO(owner)`
- Limits, retentions and sub-limits to request: `TODO(counsel)` with the broker
- Customer-required certificates and contract insurance clauses: `TODO(owner)` / `TODO(counsel)`
- Claims and incident history for the application: `TODO(owner)`
- Confirmation of the items marked `confirm` above (PCI status, payment-approval control, restore test): `TODO(owner)`

## 7. Change log

| Date | Change | Author |
|---|---|---|
| 2026-12-05 | Initial blank template and exposure checklist from the `vireek-main` snapshot. Nothing executed. | Claude (draft for owner review) |
