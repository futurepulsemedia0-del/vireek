# Code of Ethics

> **DRAFT: not approved.** Owner: `TODO(owner)` · Approved by: `TODO(owner)` · Approval date: `TODO(owner)` · Next review: `TODO(owner)`.
> Principles for the people who build, run, sell or speak for Vireek. They state what we intend to do, **not** what has been audited, certified or already achieved. This is not legal advice (`TODO(counsel)`). Do not quote it publicly before section 7 is satisfied.

## 1. How this differs from the other documents

| Document | Answers |
|---|---|
| `CODE_OF_CONDUCT.md` | How we treat each other in the repository, reviews and channels |
| This code | What we will and will not do with **AI voice**, **customer data** and **public claims**, whoever asks us to |
| `docs/hr/anti-harassment-policy.md` | How harassment is prevented, reported and investigated |
| `docs/compliance/ethics-channel.md` | How anyone raises a concern about any of the above |

## 2. Who it applies to

Founders, employees, contractors, freelancers, interns, and anyone with access to Vireek systems or speaking in Vireek's name.
Open items: how it binds contractors and partners (contract clause) `TODO(counsel)`; how and when people acknowledge it (`docs/compliance/policies/onboarding-offboarding.md`) `TODO(owner)`.

## 3. Principles

### 3.1 We say what is true about Vireek
- We say where we stand. If we are early, we say we are early (About page, Manifesto tenet 04).
- No invented customer counts, testimonials, ratings, certifications or SLAs. A claim is written as fact only while it is `verified` in `src/lib/trust/claims.ts`; otherwise the copy says "in progress", "planned" or that we do not hold it.
- A number or a comparison needs dated evidence on file (`docs/claims-register.json`, `docs/compliance/claims-gate.md`). If we cannot prove it, we change the copy. We do not invent the proof.
- No manufactured urgency, no hidden pricing, no fake empathy to sound human (Manifesto).
- AI-written marketing follows the same rules, and a person reads it before it is published.
- If we find a public statement is wrong, we fix or remove it and tell the claim's owner.

### 3.2 Our AI voice is honest and knows its limits
- It never tells a person it is human. Asked directly, it says it is an AI. The disclosure comes first, before anything is recorded (`docs/ai-governance/ai-policy.md`, `docs/VOICE_PERSONA_BIBLE.md`).
- It hands over to a person instead of guessing: no invented prices, no promises or guarantees, no diagnosis by phone.
- It does not replace emergency services. Where life may be at risk, it says to leave and call 911 first (wording `TODO(counsel)`).
- It records or transcribes only as the consent profile for that region allows. Wording and rules per jurisdiction are `TODO(counsel)` (`docs/compliance/voice-consent-and-ai-disclosure.md`).
- A cloned voice needs the written consent of its owner (`docs/compliance/voice-clone-data.md`).
- The AI proposes; people or governed code decide. Customer-facing or money-moving actions go through the governed path, and AI-initiated contact beyond it needs the policy owner's approval (`docs/ai-governance/ai-policy.md`).
- Every AI feature can be switched off without a deploy. Scope of the current switches: `TODO(owner)`.

### 3.3 Customer data is the customer's
- We touch customer or caller data only for a business reason, and only what the task needs. Staff access to customer content is meant to leave a reviewable trail (`docs/compliance/insider-risk-monitoring.md`).
- One account's data never reaches another account's prompt, search index, model tuning, export or report. Tenant scoping (`accountOwnerId`, RLS) applies to everything we build.
- No secrets, credentials, full card numbers or government ID numbers in prompts, issues, PRs, logs or chats.
- No training of models, ours or a vendor's, on customer data unless approved, disclosed and confirmed in the vendor contract `TODO(counsel)`.
- Recordings and transcripts are kept only as long as needed. Retention periods: `TODO(owner)` / `TODO(counsel)` (`docs/compliance/policies/data-classification-retention.md`).
- When customer data may have been affected, we tell the customer. Timing and legal duties: `TODO(counsel)` (`docs/security/breach-notification.md`).
- Position on selling or sharing customer data with third parties: `TODO(owner)` `TODO(counsel)`. Not decided in this repository (`docs/compliance/data-broker-assessment.md`).

### 3.4 We treat people fairly
- No discrimination in hiring or in how we treat customers (Culture page). Candidates for a role are judged on the same criteria, tied to the work.
- Harassment and retaliation are not tolerated (`docs/hr/anti-harassment-policy.md`).

### 3.5 We speak up, and we protect those who do
- Anyone can raise a concern without going through the person it is about (`docs/compliance/ethics-channel.md`; the channel is not live yet).
- Retaliation against someone who raises a concern in good faith is itself a violation.
- Until counsel has reviewed it, nobody promises anonymity or legal protection in writing.
- When honesty and revenue conflict, honesty wins. We would rather lose a sale than keep it by misleading someone.

## 4. When the rules do not cover it

Ask, in this order: Is it true? Would the customer or caller be comfortable seeing exactly what we did with their data or their call? Does a person stay in charge where it matters? Could we show this to the claim's owner, the customer or a regulator without editing the story? If any answer is no or unsure, stop and ask the owner, or use the concerns channel.

## 5. Breaches and consequences

Consequences for staff, contractors and partners: `TODO(counsel)` (employment and contract law differ by location) and `TODO(owner)` (who decides). Process for investigating: see `docs/compliance/ethics-channel.md` section 4.

## 6. Where each principle comes from

| Principle | Source in this repository |
|---|---|
| 3.1 | `src/lib/deepContent/about.ts`, `src/pages/ManifestoPage.tsx`, `src/lib/trust/claims.ts`, `docs/compliance/claims-gate.md` |
| 3.2 | `docs/ai-governance/ai-policy.md`, `docs/VOICE_PERSONA_BIBLE.md`, `docs/compliance/voice-consent-and-ai-disclosure.md` |
| 3.3 | `docs/ai-governance/ai-policy.md`, `docs/compliance/insider-risk-monitoring.md`, `CODE_OF_CONDUCT.md` |
| 3.4 | `src/pages/CulturePage.tsx` |
| 3.5 | `docs/compliance/ethics-channel.md` |

## 7. Before any public use

"Vireek has a code of ethics" is itself a claim. Do not put it on a public page, in a sales deck or in a questionnaire until the owner has approved this document and the statement is covered by the claims rules (`src/lib/trust/claims.ts`, `npm run claims:check`).

## 8. What the owner must supply

- [ ] Owner, approver and review date (`docs/OWNERS.md`) `TODO(owner)`
- [ ] Acknowledgement process at onboarding and yearly `TODO(owner)`
- [ ] Contractor and partner wording `TODO(counsel)`
- [ ] Consequences section `TODO(counsel)`
- [ ] Decision on selling or sharing customer data, and on retention periods `TODO(owner)` `TODO(counsel)`
- [ ] Scope of AI kill switches `TODO(owner)`
- [ ] Concerns channel live and tested (`docs/compliance/ethics-channel.md`)
