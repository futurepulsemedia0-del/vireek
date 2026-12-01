# Patent strategy: one-page decision template

Status: DRAFT template. **Not legal advice and no legal conclusion.** Whether anything below is novel, non-obvious, patentable, or protectable, and which jurisdictions or deadlines apply, is **[COUNSEL]**. Nothing here says Vireek owns, has filed, or may file any patent. Contents are pointers (paths, one-line descriptions), never the protected detail. Hand-offs use `01-invention-disclosure-template.md`; secrecy uses `02-trade-secret-register.md`; publish-only uses `05-defensive-publication-criteria.md`.

Owner: `TODO(owner)` (name in `docs/OWNERS.md`; it is still TBD there). Counsel: `TODO(counsel)`. Last reviewed: `TODO(owner)`.

## 1. Candidate inventions (from a repo scan; candidates only)

"Described in" = where the header comment or document says what the code does. Paths were checked to exist on the scanned snapshot. The last three columns are for counsel and the owner; leave blank until decided.

| ID | Repo area | Described in | What the code says it does (as written there) | Disclosure `INV-` | Route |
| --- | --- | --- | --- | --- | --- |
| C1 | Repair outcome ledger | `supabase/migrations/20290312000000_repair_outcome_ledger.sql`, `scripts/ledger/evaluate.mjs` | Reliability-weighted repair labels (root cause, part, delayed outcome in 14/30/60-day right-censored windows); randomized dispatch used as an unconfounded validation subset. Shadow mode, default off. Its migration cites `docs/ledger/README.md`, which is not in the snapshot. | | |
| C2 | Adaptive diagnostic (technician network) | `supabase/functions/_shared/adaptive-diagnostics/engine.ts`, `src/lib/adaptiveDiagnostics.ts`, `supabase/migrations/20270315000000_adaptive_diagnostic_network.sql` | Naive-Bayes cause reasoner; next question chosen by expected information gain divided by effort; Dirichlet-smoothed counts updated from verified outcomes (account plus optional anonymous network). | | |
| C3 | Adaptive diagnostic (customer-facing) | `supabase/functions/_shared/adaptive-diagnostic/engine.ts`, `src/lib/adaptiveDiagnostic.ts`, `supabase/migrations/20270301000000_adaptive_customer_diagnostic.sql` | Session flow ending in `completed`, `hazard` or `unsupported`. Relation to C2: `TODO(owner)` (same idea or separate). | | |
| C4 | Home / equipment intelligence graph | `src/lib/homeIntelligenceGraph.ts`, `src/lib/homeGenome.ts`, `src/lib/equipmentPassport.ts` | Deterministic graph HOME, system, component; Weibull wear-out hazard adjusted by climate, property, repair history and overdue service. (No file is named "equipment graph"; this is the nearest area.) | | |
| C5 | Failure genome / global failure atlas | `src/lib/failureGenome.ts`, `supabase/migrations/20270301000000_global_failure_atlas.sql` | Ten-strand failure "DNA" per equipment unit; cross-tenant layer is aggregate-only via RPCs. Customer-data limits: `docs/compliance/cross-tenant-data-flows.md`. | | |
| C6 | Predictive failure engine | `supabase/functions/_shared/predictive-failure/engine.ts` | Conditional Weibull failure probability using component age (resets on part replacement), blended with network-observed age at failure. | | |
| C7 | Causal dispatch loop | `docs/causal-dispatch-loop.md`, `docs/causal-dispatch-network.md` | Randomizes only among technicians the rules treat as interchangeable, logs true assignment probability, later estimates technician x job-type causal effects. Off by default per account. | | |
| C8 | Remote resolution engine | `src/lib/remoteResolution.ts`, `src/lib/remoteResolutionApi.ts` | Resolve a job remotely before dispatch; status flow from intake to `resolved_remotely` or `dispatch_required`. | | |
| C9 | Photo provenance / job evidence chain | `supabase/migrations/20281103000000_photo_provenance.sql`, `supabase/functions/_shared/photo-provenance/core.ts` | Immutable capture records, location gates, job-time window, hash chain, public verification. Extends the existing job evidence chain. | | |
| C10 | Truth gate for agent actions | `supabase/functions/_shared/truth/gate.ts` | `requireFreshTruth`: an agent must pass a server-side freshness check on an operational fact before acting. | | |
| C11 | Outcome proof / ROI method | `src/lib/outcomeProof/method.ts`, `docs/proof/roi-method.md`, `supabase/migrations/20290309000000_outcome_proof_kit.sql` | Database freezes the ledger events of a case with a hash; client re-verifies the hash and gates "publishable" on minimum events and period. | | |
| C12 | Home service passport | `src/lib/homeServicePassport.ts` | Facts derived server-side and sealed at transfer; client cannot type a fact in; projections labelled estimates. | | |

Not scanned for: mobile apps, `services/`, `packages/`, `chrome-extension/`, and ideas that exist only in `docs/`. `TODO(owner)`: add rows for anything missing.

## 2. Novelty and prior-art checklist (copy once per candidate; the answers go to counsel)

- [ ] Inventors and contributors listed, with employer or contractor status at the time **[COUNSEL]**
- [ ] First public disclosure (blog, demo, talk, pitch deck, open repo, customer pilot, sales material): date or "none" ____
- [ ] First offer for sale, launch, or customer use: date or "none" ____
- [ ] Is the code public or shared outside the company, and under what terms? ____
- [ ] What each of ServiceTitan, Jobber, Housecall Pro, Workiz and others already ship in this area (named, dated sources only; "unknown" if not looked) ____
- [ ] Papers or open-source projects the inventor knows of ____
- [ ] Prior-art search commissioned? scope, who, date, cost ____ **[COUNSEL]**
- [ ] Third-party or customer data, model, or vendor terms that could limit ownership or use **[COUNSEL]**

## 3. Keep secret or file

Fill per candidate after counsel triage. This table records the decision; it does not make it.

| ID | Value is mostly in: code / data / process / method | Visible from outside (product behaviour, API, UI)? | Others could reverse-engineer it? | Route chosen (patent / trade secret / defensive publication / no action) | Decided by, date |
| --- | --- | --- | --- | --- | --- |
| C1 | | | | | |

`TODO(counsel)`: criteria the owner should weigh (visibility of the method in shipped behaviour, jurisdictions that matter for the customer base, cost against the benefit).

## 4. Budget

| Item | Amount | Source of estimate |
| --- | --- | --- |
| Prior-art search per candidate | `TODO(owner)` | quote from counsel |
| Drafting and filing per candidate | `TODO(owner)` | quote from counsel |
| Foreign filings, if any | `TODO(owner)` | `TODO(counsel)` |
| Annual cap for IP spend | `TODO(owner)` | decision |

## 5. Deadlines

Enter dates only from counsel. Do not compute any statutory period in this file.

| Event | Date | Set by |
| --- | --- | --- |
| Earliest planned public disclosure or launch of any candidate above | `TODO(owner)` | owner |
| Any filing or grace-period date that follows from the first disclosure | `TODO(counsel)` | counsel |
| Next review of this table | `TODO(owner)` | owner |

## 6. Decision record

| Date | Decision | Candidates | Reason | Approved by |
| --- | --- | --- | --- | --- |
| | | | | |

## 7. Open items (not closable by engineering)

1. Name the legal contact and backup (`docs/OWNERS.md`). **[COUNSEL]**
2. Engage IP counsel and record scope and date in `docs/ip/README.md`. **[COUNSEL]**
3. Confirm invention-assignment and confidentiality terms for every contributor. **[COUNSEL] [VERIFY]**
4. Confirm the legal entity that would own any filing (`LEGAL_ENTITY` in `src/lib/legalEntity.ts` is empty). **[COUNSEL] [VERIFY]**
5. Freeze public statements about C1-C12 until counsel has triaged them (`docs/ip/README.md`, rule 2).
