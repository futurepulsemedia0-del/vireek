# EU cyber regimes: NIS2, DORA, CRA - applicability and control mapping

Owner: TODO(owner) (security lead + legal contact, to be named).
Status: **DRAFT engineering mapping. Not legal advice. It makes no claim that Vireek or any customer complies with, or is certified under, any regime.**
Basis: static read of the `vireek-main` archive. Nothing was built, run or deployed to write this file. Statuses below are copied from `docs/compliance/soc2/controls.json` (basis date 2026-11-02) and are checked by `scripts/compliance/eu-cyber-mapping.test.mjs`.

Markers: **[COUNSEL]** a legal conclusion that counsel must make. **[VERIFY]** a fact or date not confirmed against the primary text (EUR-Lex or the national transposition law); the article numbers and time limits below are from secondary knowledge and must be checked.

## 1. Applicability screen (fill in, then have counsel decide)

| Regime | Who it is reported to cover **[VERIFY]** | Vireek itself (working hypothesis) | Vireek's customers (working hypothesis) | Decision **[COUNSEL]** |
|---|---|---|---|---|
| NIS2 (Directive (EU) 2022/2555) | Medium and large entities (about 50+ staff or over EUR 10M turnover) in the Annex I and II sectors, plus some entities regardless of size. National transposition varies | Possible fit as a cloud-computing or managed-service provider if the SaaS counts as such. Depends on size, EU establishment and sector reading | Most customers are small trades, so likely outside direct scope. Customers that serve in-scope entities (commercial sites, public bodies, health facilities) may pass supply-chain requirements down by contract | _pending_ |
| DORA (Regulation (EU) 2022/2554) | Financial entities (banks, insurers, payment and similar firms) and, by contract, their ICT third-party providers | Not a financial entity on current facts. Could be an ICT third-party provider if it supplies ICT services to a financial entity | Repo shows financial counterparties: financing partners (`supabase/functions/financing-partner-offer/`, `supabase/functions/financing-partner-webhook/`) and insurers as consumers of the Evidence Marketplace (`supabase/functions/evidence-marketplace-api/`) | _pending_ |
| CRA (Regulation (EU) 2024/2847) | Products with digital elements made available in the EU. Reporting duties reported to apply from 2026-09-11, main duties from 2027-12-11 | Full artifact inventory and classification already drafted in `docs/compliance/cra-scoping.md`; vulnerability process in `docs/compliance/cra-vulnerability-handling.md` | Not applicable to customers as such | _pending_ (see CRA file, section 4) |

Facts only the owner can supply (each blocks the decision above):

- TODO(owner): headcount and annual turnover / balance sheet of the contracting entity.
- TODO(owner): contracting entity, EU establishment and member states where services are offered (also needed for `docs/compliance/gap-list.md` item L1).
- TODO(owner): list of customers or partners that are financial entities or essential or important entities (financing partners, insurers, public bodies).
- TODO(counsel): whether Vireek's service is a "cloud computing service" or "managed service provider" under the national NIS2 law, and whether DORA Art. 30 clauses are demanded by any customer.

## 2. NIS2 Art. 21(2) risk-management measures vs repository

Status words are those of `controls.json`: met = implemented in the repository and an automated evidence collector exists; partial = partly implemented or not provable from the repository; missing = nothing yet. "met" never means audited.

| Art. 21(2) | Measure | Existing controls | Other repo evidence | Gap |
|---|---|---|---|---|
| (a) | Risk analysis and information-system security policies | GOV-01 (missing), RSK-01 (missing) | Draft policies in `docs/compliance/policies/` (all DRAFT, none approved) | Approve the policy set, run and record an annual risk assessment |
| (b) | Incident handling | INC-01 (partial), INC-02 (met), LOG-02 (partial) | `docs/compliance/policies/incident-response.md`, `docs/runbooks/breach-notification.md`, `supabase/functions/_shared/breach/registry.ts` | No NIS2 "significant incident" test and no CSIRT / authority contact table (see section 3) |
| (c) | Business continuity, backup, disaster recovery, crisis management | AVL-02 (partial), AVL-03 (partial), AVL-04 (missing) | `docs/compliance/policies/business-continuity.md`, `docs/DB_BACKUP_RESTORE.md` | No approved continuity plan with RTO/RPO; restore drills not evidenced |
| (d) | Supply-chain security | VND-01 (partial) | `docs/compliance/policies/vendor-management.md`, `docs/compliance/subprocessor-reconciliation.md`, `scripts/compliance/gen-vendor-exit.mjs` | Public sub-processor list is incomplete (gap-list E6); no security clauses tracked per supplier |
| (e) | Security in acquisition, development and maintenance, incl. vulnerability handling and disclosure | SDL-01 (met), SDL-02 (partial), SDL-03 (met), SDL-04 (partial), COM-02 (met) | `docs/compliance/cra-vulnerability-handling.md`, `public/.well-known/security.txt`, `scripts/supply-chain/license-check.mjs` | Branch protection not provable from the repo; disclosure response targets differ between `SECURITY.md` and the public page (CRA file, open item 6) |
| (f) | Assessing the effectiveness of the measures | MON-01 (partial), PEN-01 (missing) | `docs/compliance/internal-audit-program.md`, `docs/security/pentest-program.md` | No independent penetration test performed; no recorded management review |
| (g) | Basic cyber hygiene and security training | GOV-02 (missing) | `docs/compliance/policies/security-training.md` (draft) | No training delivery or attendance record |
| (h) | Cryptography and encryption policies | none in `controls.json` | `scripts/security/crypto-inventory.mjs` (`npm run security:crypto:check`), `docs/compliance/policies/secrets-key-rotation.md`, ACC-06 (partial) covers secrets only | Candidate new control (encryption at rest / in transit, key management). Not added here |
| (i) | HR security, access control, asset management | ACC-01 (met), ACC-03 (partial), ACC-04 (met), GOV-02 (missing), PHY-01 (partial) | `docs/compliance/policies/access-control.md`, `docs/compliance/policies/onboarding-offboarding.md`, `scripts/security/rls-audit.mjs` | No asset-inventory control; periodic access review not evidenced |
| (j) | Multi-factor authentication, secured communications, emergency communications | ACC-02 (partial), ACC-05 (partial) | Security headers and IP allow-lists per ACC-05 | MFA enforcement for staff and for customers not provable from the repo |

Management accountability (NIS2 Art. 20: management approves the measures, oversees them and is trained) has no control in `controls.json`. Candidate new control, owner TODO(owner). **[COUNSEL] [VERIFY]**

## 3. Incident reporting clocks (NIS2 Art. 23, CRA Art. 14, GDPR Art. 33)

The three regimes can be triggered by the same event with different clocks and recipients. Reported NIS2 clocks: early warning within 24 hours, incident notification within 72 hours, final report within one month **[VERIFY]**. CRA clocks are in `docs/compliance/cra-vulnerability-handling.md`. GDPR is in `docs/runbooks/breach-notification.md`.

| Item | State in repo |
|---|---|
| One incident record that feeds all three regimes | Not present. Breach register (`supabase/functions/_shared/breach/registry.ts`) and `vulnerability_reports` (CRA) are separate |
| NIS2 significant-incident criteria | Not defined. TODO(counsel) |
| Authority / CSIRT contact per member state | Not recorded. TODO(owner) |
| Notification templates | CRA and GDPR templates exist; NIS2 template does not |

## 4. DORA (only if section 1 concludes Vireek is an ICT third-party provider to a financial entity)

DORA's five areas, against what exists: ICT risk management (Art. 5-16) maps to section 2 above; incident reporting (Art. 17-23) to section 3; resilience testing (Art. 24-27) to PEN-01 (missing) and AVL-03 (partial); third-party risk (Art. 28-44) to VND-01 (partial); information sharing (Art. 45) has nothing. **[VERIFY article numbers]**

Gaps specific to being a provider: contract clauses a financial-entity customer may require (service levels, audit and access rights, exit support, sub-contracting notice) are not collected in one template; `docs/compliance/switching-process.md` and `scripts/compliance/gen-vendor-exit.mjs` cover exit only. A customer's register of information would need Vireek's legal entity identifier, TODO(owner) if one exists. **[COUNSEL]**

## 5. CRA

Do not duplicate: use `docs/compliance/cra-scoping.md` (inventory, classification pending counsel) and `docs/compliance/cra-vulnerability-handling.md`. One item in the CRA file looks stale for this archive: its open item 4 says `scripts/supply-chain/sbom.mjs` is missing, but the file is present here. **[VERIFY against the live repository]**

## 6. Priority gaps (engineering view)

1. Approve the policy set and run the first risk assessment (GOV-01, RSK-01).
2. Continuity plan with RTO/RPO and a recorded restore drill (AVL-04, AVL-03).
3. Training record and MFA evidence (GOV-02, ACC-02).
4. One incident record with a regime tag, plus a NIS2 template (section 3).
5. Add controls for cryptography and management accountability to `controls.json` once the owner agrees the wording.
6. Independent penetration test (PEN-01).

## 7. Open decisions

| # | Decision | Owner |
|---|---|---|
| 1 | Section 1 facts and the applicability call for each regime | Owner, then counsel |
| 2 | Whether to add cryptography and management-accountability controls to `controls.json` | Security lead |
| 3 | Whether to build a single regime-tagged incident record | Platform + Legal |
| 4 | Whether a DORA-style contract rider is worth preparing before a customer asks | Legal |

Keep this file honest: when `controls.json` changes, run `npm run compliance:check` and `node --test scripts/compliance/eu-cyber-mapping.test.mjs`.
