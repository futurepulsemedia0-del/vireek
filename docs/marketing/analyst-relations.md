# Analyst relations: working template

Status: template v1 · Owner: `TODO(owner)` (role, not a name) · Evidence owner: `TODO(owner)` · Legal review: `TODO(counsel)`

This page is the fill-in sheet. The strategy, readiness gates G1 to G6, rules of engagement and the question bank already exist in `docs/brand/analyst-plan.md`; this page does not repeat them. It adds four things: target categories (§1), a briefing deck outline (§2), an evidence list checked against the repo (§3) and a cadence (§4). **No analyst firm, individual, program, price or inclusion criterion is named or stated here.** Every such cell is `TODO(owner)` until someone reads the firm's current published material.

Do not brief anyone until the gates in `docs/brand/analyst-plan.md` §3 are met. Today G1 to G3 and G6 are recorded there as not met.

## 1. Targets (fill from primary sources, then date every row)

Categories come from `docs/brand/analyst-plan.md` §4. They are audience types, not a target list.

| Category | Firm or publication | Individual | Evidence they cover this category (URL, date read) | Program / inclusion criteria (their page, date read) | Fit for Vireek today | Status |
| --- | --- | --- | --- | --- | --- | --- |
| Field-service software specialists | `TODO(owner)` | `TODO(owner)` | `TODO(owner)` | `TODO(owner)` | `TODO(owner)` | not contacted |
| Voice AI / conversational AI | `TODO(owner)` | `TODO(owner)` | `TODO(owner)` | `TODO(owner)` | `TODO(owner)` | not contacted |
| Large generalist research | `TODO(owner)` | `TODO(owner)` | `TODO(owner)` | `TODO(owner)` | `TODO(owner)` | not contacted |
| Independent reviewers / newsletters | `TODO(owner)` | `TODO(owner)` | `TODO(owner)` | `TODO(owner)` | `TODO(owner)` | not contacted |
| Trade associations (related, not analysts) | `TODO(owner)` | `TODO(owner)` | `TODO(owner)` | `TODO(owner)` | `TODO(owner)` | not contacted |

Rule for adding a row: the firm's own published page must show the category and, where one exists, the program. Never add a firm from memory or from a third-party list.

## 2. Briefing deck outline

One short deck per briefing; the one-page brief goes first (`docs/brand/analyst-plan.md` §7). Each slide names its source so nothing is stated without a place to point to. Order and wording follow `docs/brand/category-narrative.md`.

| # | Slide | Content | Source in repo | Leave blank until |
| --- | --- | --- | --- | --- |
| 1 | Who it is for | Home-service businesses that miss calls; the trades served | `docs/brand/category-narrative.md` §1 to §3 | Trade list confirmed by `TODO(owner)` |
| 2 | The problem, without invented statistics | The operational problem in plain terms | `docs/brand/category-narrative.md` §3 | A cited, dated statistic exists in `docs/claims-register.json` |
| 3 | What the product does | Pillar by pillar, one demo path each | `docs/product-surface.md` | Demo path recorded and reviewed (gate G5) |
| 4 | What it is not | Plain limits, stated early | `docs/brand/category-narrative.md` §5 | none |
| 5 | How the voice agent is evaluated | Method, data sets, limits. No headline percentage | `eval/vertical-ai/cases.holdout.json`, `eval/vertical-ai/baseline.json` | Method write-up reviewed by `TODO(owner)` |
| 6 | Trust and security | What is committed, what is not held, what is planned | `src/lib/trust/claims.ts`, §3 below | Register is the single source (gate G1) |
| 7 | AI governance | Policies and responsible-AI approach | `docs/ai-governance/ai-policy.md`, `/responsible-ai` | Counsel review of external wording `TODO(counsel)` |
| 8 | Customer evidence | Consented outcomes only | `docs/proof/roi-method.md` | At least one consenting customer (gate G3) |
| 9 | Open questions we cannot yet answer | Stated plainly | `docs/brand/analyst-plan.md` §8 | none |
| 10 | Corrections and contact | Who corrects facts, how | `docs/brand/analyst-plan.md` §9 | Named owner (gate G6) |

Excluded from every deck: market sizing, competitor comparisons, customer counts, benchmark numbers, roadmap dates, quotes outside the outcome kit.

## 3. Evidence list (checked against the repo on 2026-11-26)

Three kinds of row. Only the first is a claim Vireek can make today.

### 3a. Claim registered as verified

<!-- claims:start -->
| Claim id (`src/lib/trust/claims.ts`) | Status | What may be said |
| --- | --- | --- |
| `sla.uptime-commitment` | verified | The Service Level Agreement commits to 99.9% monthly uptime, with service credits when it is missed. A commitment, not measured performance. Public page `/sla` |
<!-- claims:end -->

### 3b. Plain statuses the register holds (say these exactly, nothing more)

<!-- statuses:start -->
| Claim id | Status | Honest statement |
| --- | --- | --- |
| `cert.soc2` | not_held | No SOC 2 report is held. Readiness work only (`docs/compliance/SOC2_READINESS.md`) |
| `cert.hipaa` | not_held | Not held |
| `cert.pci` | not_held | Not held |
| `cert.iso27001` | not_held | Not held (a gap assessment exists in `docs/ai-governance/iso42001-gap.md`; it is not a certification) |
| `security.pentest` | planned | Planned. Never "tested" |
| `uptime.measured-history` | in_progress | In progress. No percentage until the status page has enough samples |
| `customers.counts` | not_held | No customer count is published |
| `social.review-sites` | not_held | No review-site ratings are shown |
| `security.e2e-encryption` | not_held | Not offered |
| `infra.multi-region` | not_held | Not held |
<!-- statuses:end -->

`docs/claims-register.json` has an empty `claims` array in this snapshot, so the evidence register behind `npm run claims:gate` holds no entries yet.

### 3c. Artifacts that exist (existence checked; content not reviewed for this page)

Existence is not endorsement: each needs the Trust owner's review before it is shared, under NDA where confidential `TODO(counsel)`.

<!-- artifacts:start -->
| Artifact | Path or route | Notes |
| --- | --- | --- |
| Product surface (generated) | `docs/product-surface.md` | Check it is current before use |
| Security whitepaper | `src/lib/securityWhitepaper.ts` | Review against §3a and §3b first |
| Policies | `docs/compliance/policies/information-security.md` | Folder also holds access control, incident response, change management and others |
| AI policy and fairness audit | `docs/ai-governance/ai-policy.md` | Also `docs/ai-governance/fairness-audit.md` |
| Voice AI data-protection assessment | `docs/compliance/dpia-voice-ai.md` | Internal |
| Sub-processors | `/subprocessors` | Public page; reconciliation in `docs/compliance/subprocessor-reconciliation.md` |
| Cross-tenant data flows | `docs/compliance/cross-tenant-data-flows.md` | Counsel-reviewed wording needed before external use `TODO(counsel)` |
| Voice evaluation data | `eval/vertical-ai/cases.holdout.json` | Test sets and a baseline file exist (also `eval/vertical-ai/baseline.json`, `eval/vertical-ai/known-gaps/gaps.json`); no method write-up exists in the folder, so results need one before sharing |
| Plan enforcement matrix | `docs/plan-enforcement-matrix.md` | Generated |
| Service levels and objectives | `docs/SLO.md` | Check whether it states targets or measured results before use |
| Backup and restore | `docs/DB_BACKUP_RESTORE.md` | Check what it says about tested restores before use |
| Accessibility conformance | `docs/accessibility/acr-draft.md` | Draft; independent audit not held |
| Public pages | `/security`, `/responsible-ai`, `/accessibility/conformance`, `/status`, `/trust` | Routes exist in `src/App.tsx`; their wording is not reviewed here |
<!-- artifacts:end -->

**Do not share:** `docs/state-of-calls/DRAFT_REPORT_SYNTHETIC.md` (its name says synthetic) and `docs/audit/` (internal adversarial audits) without explicit review.

### 3d. Drift found while checking

1. `docs/brand/analyst-plan.md` §1 and `docs/brand/category-narrative.md` §0 say `claims.ts` has ten entries; it holds fifteen. Update those counts or remove them.
2. The same files say one claim is verified; that is still true (§3a).

## 4. Cadence

Defaults below are proposals for the owner to confirm; none is a commitment to an analyst.

| Cadence | What | Owner | Trigger or condition |
| --- | --- | --- | --- |
| Weekly while gates are open | Close gate items G1 to G6 and binder gaps | `TODO(owner)` | Gates not yet met |
| Before every briefing | Re-run §3 against the repo; refresh the dated rows in §1 | Evidence owner | Briefing booked |
| After every briefing (within `TODO(owner)` working days) | Written follow-up; log unanswered questions and fact corrections | Briefing lead | Briefing held |
| Quarterly (phase 2 only) | Update to engaged analysts: register differences since last time | `TODO(owner)` | Gates met, at least one briefing held |
| Twice a year | Review narrative against analyst feedback | Brand owner | Feedback exists |
| Response time to an evidence request | `TODO(owner)` | Evidence owner | Set only after capacity is known |

## 5. Supply this (not in the repo)

1. Target firms, individuals and programs, from their own current pages (§1).
2. Spokesperson and corrections owner (gate G6).
3. Which customers may be referenced to analysts, under NDA or publicly `TODO(counsel)`.
4. Response-time commitment and follow-up window (§4).
5. Counsel wording for any statement about analyst relationships, paid access or endorsements `TODO(counsel)`.

## 6. How to verify

`node --test scripts/docs/analyst-relations-doc.test.mjs` checks that every path and route in §3 exists, that every claim id and status in §3a and §3b matches `src/lib/trust/claims.ts`, and that no analyst firm is named.
