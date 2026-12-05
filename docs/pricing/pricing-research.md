# Pricing research plan: interviews, Van Westendorp survey, question bank, sample size, path to the pricing page

> **Status: plan and fill-in template. PLAN ONLY: no data has been collected, no result exists, nothing here says
> what Vireek should charge.** No price, discount, customer, competitor or market number appears in this file on purpose:
> any number shown to a respondent anchors the answer, and any number written here could be mistaken for a finding.
> `TODO(owner)` = only the owner can supply it. `TODO(counsel)` = a lawyer must decide. `VERIFY` = a survey-practice
> convention not checked against a source while writing; confirm before relying on it.

## 1. How this fits with what already exists

The quantitative survey kit was already built. This document does not redo it; it adds the qualitative phase,
the question bank, the sample-size reasoning, and the route from findings to the live pricing page.

| Need | Where it lives | Status |
|---|---|---|
| Van Westendorp method, limits, exclusion rules, report table | [`wtp-study.md`](wtp-study.md) | Exists. Method and tooling only |
| Proposed first-wave defaults (segments, flags, gate before fielding) | [`wtp-study-plan.md`](wtp-study-plan.md) | Exists. Proposal, unapproved |
| Tool-neutral survey questionnaire (screener, stimulus, 4 price questions) | [`wtp-survey-instrument.md`](wtp-survey-instrument.md) | Exists. Template, not fielded |
| Analysis scripts | `scripts/pricing/van-westendorp.mjs`, `scripts/pricing/normalize-survey-export.mjs` | Exist, with tests. Fake fixture only |
| Pricing change approval, grandfathering, notice | [`change-control.md`](change-control.md), `pricing-changes.json`, `scripts/pricing/pricing-change-check.mjs` | Exists. Placeholders in the ledger are unfilled |
| Experiment standards (pre-registration, sample size, decision rule) | [`../analytics/experiments.md`](../analytics/experiments.md) | Exists |
| Personalized-pricing audit | [`../compliance/pricing-personalization.md`](../compliance/pricing-personalization.md) | Exists |
| **Interview plan, question bank, sample-size notes, results-to-page path** | **this file** | New |

Repository facts used (snapshot; may differ from live code, `TODO(owner): re-check`): plans in
`src/lib/pricing.ts` are `free` (named Trial), `starter`, `professional`, `business`, `enterprise`; they differ in included minutes,
seats and locations; plans can be billed monthly or annually; `PricingPage.tsx` renders `PRICING_PLANS` and `PRICING_FAQS`.

## 2. Decisions to freeze before any fieldwork

Copy to the study log and date it. Changing these after seeing data turns research into confirmation.

| # | Decision | Value |
|---|---|---|
| 1 | The decision the research informs, in one sentence | `TODO(owner)` |
| 2 | Outcomes you consider plausible, and what you would do for each (section 8 template) | `TODO(owner)` |
| 3 | Offer or package studied (see `wtp-study-plan.md` section 1) | `TODO(owner)` |
| 4 | Market, language and currency of each wave (one currency per wave) | `TODO(owner)` |
| 5 | Segments (at most three, declared now) | `TODO(owner)` |
| 6 | Calendar, budget, who runs interviews, who analyses, who approves | `TODO(owner)` |
| 7 | Incentives, if any | `TODO(owner)`, `TODO(counsel)` |
| 8 | Research repository: where recordings, transcripts and raw exports live (not this git repository) | `TODO(owner)` |

## 3. Choosing methods

| Question | Method | Output | Not answered by it |
|---|---|---|---|
| What problem is solved, how do buyers decide, which dimensions of value matter, which words do they use? | Interviews (phase 1) | Themes, value drivers, objections, packaging hypotheses | Prices at scale; frequencies |
| What range of prices do a defined group see as acceptable? | Van Westendorp survey (phase 3) | Range and four reference points with intervals | Demand, conversion, revenue, elasticity, feature value |
| Which of several named prices converts better? | Controlled live price test, a separate project per [`experiments.md`](../analytics/experiments.md) | Observed behaviour | Why |
| Purchase intent at set prices (Gabor-Granger or the Newton-Miller-Smith extension) | Optional, **not tooled** here; needs its own analysis code `VERIFY` | | |
| Value of individual features (conjoint, MaxDiff) | Not recommended for a first wave; needs a larger sample and specialist design `VERIFY` | | |

Stated opinions overstate and understate real behaviour. The survey narrows what to test; the live test decides.

## 4. Phase plan

| Phase | Work | Exit gate (all must be true) |
|---|---|---|
| 0. Prepare | Fill section 2; draft offer text; consent text; recruitment list; fix coding scheme | Gate in `wtp-study-plan.md` section 2 ticked for survey items; consent approved `TODO(counsel)` |
| 1. Interviews | Section 5, then synthesis | Themes recorded with evidence; offer text and band edges revised from findings, change logged |
| 2. Pilot | 5 to 10 cognitive interviews on the survey, then a soft launch (pilot data kept out of the real file) | Exclusion rate and speeder threshold known; export normalised and analysed end to end |
| 3. Survey wave | Field, export, normalise, analyse with the declared flags | Report table in `wtp-study.md` section 8 filled with real values only |
| 4. Synthesis and decision | Combine interview themes, survey range, cost and competitor evidence; apply section 8 | Decision memo signed by the approver named in section 2 |

Dates: `TODO(owner)`.

## 5. Interview plan

### 5.1 Who and how many

- Segments follow section 2, row 5. Quotas per segment `TODO(owner)`.
- Include people who evaluated and did **not** buy, and former customers, not only buyers. Buyers alone hide objections.
- Interviews are not statistical. A common practice is to continue within a segment until new interviews stop adding new themes, often within roughly five to ten per segment `VERIFY`; fix your stopping rule in advance.
- Interviewer is not the person who sells to or supports the respondent. Two people per session (lead and note-taker) where possible.
- Do not recruit people known to be competitors or their staff `TODO(counsel)` on any exchange of pricing information (`docs/compliance/antitrust-info-exchange-review.md`).

### 5.2 Consent and data handling `TODO(counsel)`

Purpose, recording, retention, who sees it, right to stop, incentive terms, how to withdraw. Store recordings and
transcripts in the research repository, never in git. Pseudonymise before sharing excerpts. A quote used outside the
research team needs its own consent; being interviewed is not consent to be named or quoted publicly.

### 5.3 Session guide (about `TODO(owner)` minutes)

| Block | Purpose | Notes |
|---|---|---|
| Opening | Consent, recording, no right answers | Say you are not selling |
| Context (Q-C) | Their business and how calls and jobs flow today | Past behaviour, specific recent examples |
| Problem and value (Q-V) | What missed calls, after-hours work or admin cost them, in their own terms | Do not name Vireek features yet |
| Current solutions and spend (Q-S) | What they use and how they decided | Spend questions only here, before any Vireek price |
| Buying process (Q-B) | Who decides, what approval and budget cycle apply | |
| Concept reaction (Q-K) | Show the neutral offer description from the survey (no price) | Same text as the survey so interview and survey describe one thing |
| Packaging (Q-P) | Minutes, seats, locations, trial, billing period | Probe which dimension they would expect to pay for |
| Price perception (Q-R) | Unaided expectations and reactions, last | Ask the four Van Westendorp questions on paper or in the survey tool for a comparable data point, **after** unaided questions |
| Close | Anything missed; permission for a follow-up | No promises about price or features |

### 5.4 Rules

1. Never state a Vireek price, a competitor price or an "example number" before the price block.
2. Ask what they did, not what they would do. Ask "tell me about the last time" before "would you".
3. Ask "why" after every price reaction; record the reason verbatim.
4. Do not defend, explain or negotiate. Silence is data.
5. Take notes in the respondent's words; separate observations from interpretations.
6. Anything a respondent says that could be a commitment from Vireek (discount, feature date) is out of bounds; redirect.

### 5.5 Coding and synthesis

Code transcripts against a scheme fixed in phase 0 (value driver, objection, packaging unit, buying role, trigger event),
count themes per segment with the number of respondents mentioning each (not mentions), and record disconfirming cases.
Report counts as counts of interviewees, never as percentages of a market.

## 6. Question bank

IDs let findings trace back to the question that produced them. Choose the questions the decision needs; delete the rest.
Wording is neutral; translate with a back-translation check `VERIFY`.

### 6.1 Interview questions

| ID | Question | Purpose |
|---|---|---|
| Q-C1 | Walk me through what happens when a customer calls your business, from first ring to booked job. | Process, pain points |
| Q-C2 | Who answers calls today, and what happens outside working hours? | Current coverage |
| Q-C3 | Tell me about the last call you think you lost. What happened? | Concrete cost of the problem |
| Q-V1 | What does a missed or late-answered call cost you, in your own estimate? How did you work that out? | Value, with the respondent's method |
| Q-V2 | If this problem disappeared, what would change in your week? | Outcome in their words |
| Q-V3 | What would make you stop using something like this after a month? | Churn drivers |
| Q-S1 | What do you use today for answering calls, scheduling or messages? | Alternatives |
| Q-S2 | What did you look at before choosing it, and why that one? | Decision criteria |
| Q-S3 | What do you spend on it per month or year? (ask only here) | Reference spend, after anchoring risk is gone |
| Q-S4 | When did you last change a tool like this, and what triggered it? | Trigger events |
| Q-B1 | Who else is involved in a decision like this? | Buying roles |
| Q-B2 | How do you approve a new recurring cost? Is there a limit above which someone else signs? | Approval thresholds in their business |
| Q-B3 | Do you prefer to pay monthly or yearly, and why? | Billing period |
| Q-K1 | In your own words, what is this and who is it for? | Comprehension of the offer text |
| Q-K2 | What is unclear, missing or hard to believe? | Offer text fixes |
| Q-P1 | What would you expect to be included, and what would you expect to pay extra for? | Pricing unit expectations |
| Q-P2 | Which would you expect to scale the price: number of calls, minutes, people, locations, something else? | Value metric |
| Q-P3 | How would you want to try it before paying? | Trial design |
| Q-R1 | Before seeing any number: what did you expect something like this to cost? | Unaided expectation |
| Q-R2 | Which price would feel like a bargain, which expensive, and which too expensive to consider? | Interview-format Van Westendorp (survey wording below) |
| Q-R3 | What would you compare this price to? | Reference frame |
| Q-R4 | What would have to be true for you to pay more than the price you called expensive? | Boundary reasons |
| Q-X1 | Is there anything you would worry about when the bill arrives? | Bill-shock concerns (overage, minutes) |

### 6.2 Survey questions

Use the screener (S1 to S5), offer description and the four price fields in [`wtp-survey-instrument.md`](wtp-survey-instrument.md)
unchanged; this file does not fork them. Optional background items, asked **after** the price page, only if the analysis uses them:

| ID | Question | Used for |
|---|---|---|
| B1 | Which best describes what you use today for answering customer calls? `TODO(owner): options` | Segment: current solution |
| B2 | Roughly what do you spend on it per month? `TODO(owner): bands or numeric` | Reference spend (never shown before price questions) |
| B3 | How soon are you likely to look for or change a solution like this? `TODO(owner): options` | Recency of need |
| B4 | Which would you expect to be charged by? `TODO(owner): minutes / seats / locations / flat` | Value metric |
| B5 | Preferred billing period: monthly / annual / no preference | Billing period |

### 6.3 What not to ask

Leading or loaded questions ("how much would you pay for our amazing assistant"); double-barrelled questions;
hypothetical questions about the distant future; any question that shows a price, a discount or a plan list before the price block;
questions about a competitor's confidential pricing; personal data not needed by the analysis.

## 7. Sample-size notes

These are planning notes. They set a recruitment target; they do not make a result true.

**Interviews.** Fix a per-segment target and a stopping rule in section 2. No formula applies.

**Survey wave (Van Westendorp).**

- The script analyses a group only with at least 10 valid respondents and warns below `--min-n` (default 100), per [`wtp-study.md`](wtp-study.md) section 4.3. The 100 figure is a practitioner rule of thumb `VERIFY`, not a derived requirement.
- Recruitment target per wave: `groups x valid per group / (1 - exclusion rate)`, rounded up. The exclusion rate comes from the pilot; until then it is unknown.
- The real test of adequacy is the bootstrap interval. Run `--bootstrap 1000 --seed 1` on the pilot and read the width of the PMC and PME intervals. Decide beforehand how narrow they must be for the decision in section 2, row 1 `TODO(owner)`.
- Every extra segment divides the sample. Keep to the declared three.
- Invitations needed: `target / (expected completion rate)`. Completion rate `TODO(owner)` from the pilot; do not assume one.

**Proportions inside the survey** (for example "share who prefer annual billing"). For a simple random sample, the planning formula is
`n = z^2 * p * (1 - p) / e^2`, using `p = 0.5` when unknown. With z = 1.96 (95% confidence):

| Margin of error (e) | n needed (p = 0.5) |
|---|---|
| ±5 points | 385 |
| ±7 points | 196 |
| ±10 points | 97 |

These assume random sampling from the defined population, which a convenience or panel sample is not; treat them as best-case. Margins apply per group, not to the total.

**Live price test (later).** Use `sampleSize()` and `minimumDetectableEffect()` in `src/lib/stats/experimentStandards.ts` as described in
[`experiments.md`](../analytics/experiments.md). The baseline conversion rate and the smallest effect worth acting on are `TODO(owner)`; the repository
contains no verified baseline for them.

## 8. From findings to pricing page changes

### 8.1 Decision rule template (write and date before fielding)

| If the study shows... | Then | Next step |
|---|---|---|
| `TODO(owner)`: for example, the tested price range lies wholly above or below the range of prices currently shown | Test a different range in a live experiment | Section 8.2, route A |
| Packaging confusion in interviews (what is included, what the unit is) | Change copy or layout only, no price | Route B |
| Strong disagreement between segments | Consider a plan or packaging change, not segment-specific prices | Route C; read `pricing-personalization.md` first |
| Intervals too wide to support the decision | Collect more data or stop; do not decide on the point estimates | Back to section 7 |
| No clear pattern | Record "no decision", keep current pricing | None |

### 8.2 Routes

| Route | Applies to | Steps |
|---|---|---|
| A. Price or allowance change | Anything in `src/lib/pricing.ts` or `supabase/functions/_shared/billing/pricingCatalog.ts` | 1) Pre-register a live test per `experiments.md`. 2) After a decision, `staff_pricing_change_propose(...)` with grandfathering and notice, second approver, `TODO(counsel)` where notice is required (`change-control.md` sections 3 to 5). 3) Add the ledger entry to `pricing-changes.json` and run `npm run pricing:change-check -- --fingerprint`. 4) Edit the guarded files in a pull request; CI "Pricing change control" must pass. 5) Run `node scripts/check-pricing-drift.mjs` (and `src/lib/pricingDrift.test.ts` under `npx vitest run`) so every copy of a price agrees. 6) Notify customers before the effective date. 7) Release, then `staff_pricing_change_mark_effective(...)` |
| B. Page copy or layout, no price or plan content | `src/pages/PricingPage.tsx` and components outside the guarded files | Normal pull request with design, i18n and accessibility checks. Confirm first that the text does not live in `PRICING_FAQS`, which is inside the guarded `pricing.ts`. Run the drift script |
| C. Packaging change (what a plan includes) | Plans and features in `pricing.ts` | Route A, and decide whether legal pages need changes `TODO(counsel)` (`change-control.md` section 5) |

### 8.3 Rules that apply to every route

1. The survey range is an input to a test, never a list price. Do not describe the output as "optimal" in any decision text; see `wtp-study.md` section 7.1.
2. Do not publish or quote research findings ("customers told us...") on the pricing page, in sales material or to investors without counsel review of the wording `TODO(counsel)`, and without a claims check (`docs/compliance/claims-gate.md`).
3. Prices that differ by buyer characteristic are personalized pricing; follow `docs/compliance/pricing-personalization.md` and `TODO(counsel)` before any such design.
4. Keep old Stripe prices active for grandfathered customers (`docs/pricing-overhaul-release-checklist.md`).
5. After a change, track the primary metric declared in the experiment plan. Do not expand the claim beyond what the test supports.

## 9. Study log (fill with real events only)

| Date | Event | Owner | Evidence location |
|---|---|---|---|
| | Decisions frozen (section 2) | | |
| | Consent approved | | |
| | Interviews: n per segment completed | | |
| | Pilot run; exclusion rate and speeder threshold | | |
| | Survey fielded; rows received, valid, excluded | | |
| | Analysis run (flags, file hash from report JSON) | | |
| | Decision memo and approver | | |

## 10. What the owner must supply

Everything marked `TODO(owner)` and `TODO(counsel)` above, in particular: the decision and plausible outcomes, the offer and package,
market and currency, segments and band edges, budget and calendar, recruitment sources and consent text, incentive terms, the survey tool,
the research repository, the decision rule, and the approver.

## 11. Open decisions

- Whether to add a purchase-intent question block (needs analysis code that does not exist here).
- Whether wave 1 includes existing customers as a separate segment (anchoring risk) or only prospects.
- Annual-billing framing is out of scope for wave 1 in `wtp-study-plan.md`; decide whether a second wave covers it.
- Documentation inconsistency found: `wtp-study.md`, `docs/pricing-overhaul-release-checklist.md` and `change-control.md` refer to `npm run pricing:check`, but `package.json` defines no such script; the script is `scripts/check-pricing-drift.mjs`. This file uses the direct command. Adding the npm alias is a separate, small change for the owner to approve.

## 12. Verification of this document

| Check | Command | Expected |
|---|---|---|
| Relative links resolve | `npm run docs:links` | `OK: ... no broken relative links` |
| Analysis tooling still passes (not changed here) | `npx vitest run scripts/pricing` | Needs `npm ci` first |
