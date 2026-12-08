# Vireek VPAT® 2.5 (WCAG edition) — DRAFT

**Status: DRAFT. NOT APPROVED. DO NOT PUBLISH OR SEND TO CUSTOMERS.** Publication needs owner approval and TODO(counsel) review.

**Product:** Vireek web application, public site and dashboard (`vireek-dashboard` in `package.json`) · **Standard:** WCAG 2.2, Level A and AA (55 criteria; 4.1.1 is obsolete in 2.2) · **Report date:** TODO(owner) · **Version evaluated:** TODO(owner) · **Contact:** TODO(owner) (the repo uses `ali@vireek.com` in `src/components/sections/AccessibilityStatementContent.tsx` and `src/pages/AccessibilityConformancePage.tsx`; confirm it is the official contact)

## 1. How this draft was built

- Inputs: the Playwright/axe specs under `e2e/`, unit tests under `src/`, and the public statement `src/pages/AccessibilityStatementPage.tsx` (content in `src/components/sections/AccessibilityStatementContent.tsx`, route `/accessibility-statement`).
- **No test results exist.** The repository contains no Playwright report, axe output or CI artifact. None of the tests were executed while writing this draft (no installed dependencies, browser or app server). Every status below is therefore based on **static reading of what each test asserts**, not on a pass.
- Evidence paths were checked to exist in the repository snapshot on the date of writing. Run the tests and replace this section with run IDs before relying on the report.
- Supersedes nothing: `docs/accessibility/acr-draft.md` is an earlier draft. This file corrects it where noted in section 3.

### Status rules

| Status | Rule used here |
|---|---|
| Supports | Requires a **recorded passing run** of a test aimed at the criterion, plus no known gap. **None qualify yet**, so none are marked. |
| Partially Supports | A test or code mechanism aimed at the criterion exists, but it covers a sample, is unexecuted, or a gap is known. |
| Does Not Support | A recorded failing result or a documented, confirmed failure. **None recorded.** |
| Not Evaluated | No test, review or code evidence found. This is not a claim of non-conformance. |

**Summary (55 criteria):** Supports 0 · Partially Supports 28 · Does Not Support 0 · Not Evaluated 27.

## 2. What the published statement claims versus the evidence

Source: `src/components/sections/AccessibilityStatementContent.tsx` (rendered by `AccessibilityStatementPage`).

| Claim on the page | Evidence found | Action |
|---|---|---|
| "actively working toward conformance with WCAG 2.2 Level AA" | Consistent with this draft (no conformance is claimed). | None. |
| "Full keyboard operability across the dashboard, including modals, menus, and data tables" | Feature-level keyboard tests only (2.1.1). No site-wide sweep. | TODO(owner): soften or evidence. |
| "Visible, high-contrast focus indicators on every interactive element" | Heuristic test on 4 public routes, not run; open iframe issue on the conformance page. | TODO(owner): soften or evidence. |
| "a 'skip to main content' link on every page" | Tested on `/` only. | TODO(owner): verify or narrow. |
| "We test new features with … screen readers (NVDA and VoiceOver) before release" | **No manual AT test record in the repository.** | TODO(owner): supply records or remove. |
| "we run automated WCAG checks in our CI pipeline on every change" | `.github/workflows/ci.yml` runs `npm run test:e2e` only for pull requests and `main`; e2e job needs secrets and many a11y specs skip without `E2E_*` credentials. | TODO(owner): confirm wording. |
| "Color contrast checked against WCAG AA thresholds … across our design tokens" | `scripts/audit-text-contrast.mjs`, `e2e/a11y-contrast.spec.ts` exist. | OK once run. |

## 3. Findings to resolve before this report is relied on

1. **CI references scripts that do not exist.** `.github/workflows/ci.yml` runs `npm run test:scripts:acr` and `npm run a11y:acr`. Neither is defined in `package.json`, and `scripts/a11y/acr-evidence.mjs` (mentioned in `acr-draft.md`) is absent. Those CI steps would fail as written. Not changed here (out of scope).
2. **`e2e/states.spec.ts` does not parse** (a string literal in the section-name array is missing its opening quote). It is not cited as evidence. `pre-existing-syntax-errors.txt` lists 62 files with parse errors in the original upload, including `AccessibilityStatementContent.tsx`; the copy read for this draft looked well-formed, but run `npm run typecheck` to confirm.
3. **Two public statements disagree.** `/accessibility/conformance` says WCAG **2.1** AA, "partially conformant", lists 1.4.13 as an open issue and claims manual NVDA/VoiceOver/TalkBack testing; `/accessibility-statement` says WCAG **2.2** AA. `Tooltip.tsx` documents hoverable behaviour that the conformance page says is missing. TODO(owner): reconcile.
4. **`e2e/accessibility.spec.ts` does not use the `wcag21aa` tag**, so axe rules tagged only 2.1 AA (for example `autocomplete-valid`, 1.3.5) do not run there.
5. **Unverified fix claimed in `acr-draft.md`:** that `AriaLiveRegion` is mounted in `src/App.tsx`. Verify with `e2e/a11y/wcag-gaps.spec.ts` before relying on 4.1.3.
6. Many specs skip without credentials (`E2E_OWNER_*`, `E2E_TEST_*`, `E2E_STAFF_*`) and several state "NOT RUN when authored". Dashboard coverage is the weakest area.

## 4. Table 1: WCAG 2.2 Level A and AA

Test paths are relative to the repository root. "Not run" applies to every cited test.

| SC | Name | Level | Conformance level | Evidence | Remarks |
|---|---|---|---|---|---|
| 1.1.1 | Non-text Content | A | Partially Supports | `e2e/accessibility.spec.ts`<br>`e2e/images.spec.ts`<br>`e2e/blog.a11y.spec.ts`<br>`src/components/ui/Img.test.tsx`<br>`src/components/ui/Img.tsx` | axe image-alt family on sampled pages. Alt-text quality is not machine-checkable. |
| 1.2.1 | Audio-only and Video-only (Prerecorded) | A | Not Evaluated | — | No media inventory. TODO(owner): list any prerecorded audio/video. |
| 1.2.2 | Captions (Prerecorded) | A | Not Evaluated | — | See 1.2.1. |
| 1.2.3 | Audio Description or Media Alternative (Prerecorded) | A | Not Evaluated | — | See 1.2.1. |
| 1.2.4 | Captions (Live) | AA | Not Evaluated | — | See 1.2.1. TODO(owner): decide whether live voice features count as web media. |
| 1.2.5 | Audio Description (Prerecorded) | AA | Not Evaluated | — | See 1.2.1. |
| 1.3.1 | Info and Relationships | A | Partially Supports | `e2e/accessibility.spec.ts`<br>`e2e/blog.a11y.spec.ts`<br>`e2e/homepage.spec.ts`<br>`src/components/a11y/AccessibleTable.tsx`<br>`src/components/a11y/AccessibleField.tsx` | Sampled public pages only; dashboard tables/forms not covered. |
| 1.3.2 | Meaningful Sequence | A | Not Evaluated | — | No test or review. RTL/LTR sequence not asserted. |
| 1.3.3 | Sensory Characteristics | A | Not Evaluated | — | Needs manual content review. |
| 1.3.4 | Orientation | AA | Not Evaluated | — | No test. TODO(owner): check orientation lock in capacitor.config.ts (native shell is out of scope). |
| 1.3.5 | Identify Input Purpose | AA | Partially Supports | `src/pages/LoginPage.tsx`<br>`src/components/auth/OtpEntry.tsx`<br>`e2e/mobile-web.spec.ts` | autoComplete set on login/OTP fields. NOTE: e2e/accessibility.spec.ts does not include the wcag21aa tag, so axe autocomplete-valid does not run there; only specs with wcag21aa (e.g. mobile-web home) would. |
| 1.4.1 | Use of Color | A | Partially Supports | `e2e/accessibility.spec.ts` | axe link-in-text-block only. Status chips, charts unverified. |
| 1.4.2 | Audio Control | A | Not Evaluated | — | See 1.2.1. |
| 1.4.3 | Contrast (Minimum) | AA | Partially Supports | `e2e/a11y-contrast.spec.ts`<br>`e2e/accessibility.spec.ts`<br>`scripts/audit-text-contrast.mjs` | axe color-contrast, light and dark. Dashboard routes use mocked empty data; axe "incomplete" nodes need manual review. |
| 1.4.4 | Resize Text | AA | Partially Supports | `e2e/accessibility.spec.ts`<br>`index.html` | Viewport meta does not block zoom (verified). No test resizes text to 200%. |
| 1.4.5 | Images of Text | AA | Not Evaluated | — | No review. |
| 1.4.10 | Reflow | AA | Partially Supports | `e2e/a11y/wcag-gaps.spec.ts`<br>`e2e/mobile-web.spec.ts`<br>`e2e/homepage.spec.ts` | Horizontal-scroll checks exist (320 px in wcag-gaps, mobile widths elsewhere). Not run. Dashboard coverage partial. |
| 1.4.11 | Non-text Contrast | AA | Not Evaluated | — | axe does not test this. No manual audit. |
| 1.4.12 | Text Spacing | AA | Partially Supports | `e2e/a11y/wcag-gaps.spec.ts` | Heuristic clipping check on 4 public routes. Not run. |
| 1.4.13 | Content on Hover or Focus | AA | Partially Supports | `src/components/ui/Tooltip.tsx`<br>`src/components/ui/Tooltip.test.tsx` | Code documents hoverable + Escape-dismiss. The published conformance page still lists this as a known issue: reconcile. Other popovers not inventoried. |
| 2.1.1 | Keyboard | A | Partially Supports | `e2e/sensitive-access.a11y.spec.ts`<br>`e2e/voice-resilience.a11y.spec.ts`<br>`e2e/results-plan.a11y.spec.ts`<br>`e2e/public-header.spec.ts`<br>`e2e/ask-vireek.spec.ts`<br>`e2e/productivity-layer.spec.ts`<br>`src/components/overview/OverviewGrid.test.tsx` | Keyboard checks per feature; no site-wide sweep. Several specs need E2E credentials. |
| 2.1.2 | No Keyboard Trap | A | Partially Supports | `src/lib/a11y/focusTrap.test.tsx`<br>`src/lib/a11y/focusTrap.ts`<br>`src/components/ConfirmDialog.test.tsx`<br>`src/components/KeyboardShortcutsModal.test.tsx`<br>`e2e/ask-vireek.spec.ts`<br>`e2e/public-header.spec.ts` | Focus trap + Escape tested on several dialogs; not every dialog confirmed to use the hook. |
| 2.1.4 | Character Key Shortcuts | A | Partially Supports | `src/components/KeyboardShortcutsModal.tsx`<br>`src/components/KeyboardShortcutsModal.test.tsx`<br>`e2e/productivity-layer.spec.ts` | Shortcuts ignore typing in fields (tested). TODO(owner): confirm single-key shortcuts can be turned off or remapped. |
| 2.2.1 | Timing Adjustable | A | Not Evaluated | — | Session/idle timeouts not reviewed. |
| 2.2.2 | Pause, Stop, Hide | A | Partially Supports | `e2e/reduced-motion.spec.ts`<br>`e2e/integrations-marquee.spec.ts`<br>`src/hooks/useMotionLoop.test.tsx`<br>`src/components/ui/MotionPauseButton.tsx`<br>`src/styles/a11y.css` | Strongest evidence in the repo, but not executed: becomes Supports only after a recorded passing run. |
| 2.3.1 | Three Flashes or Below Threshold | A | Not Evaluated | — | No review. |
| 2.4.1 | Bypass Blocks | A | Partially Supports | `e2e/a11y/wcag-gaps.spec.ts`<br>`e2e/navigation-flow.spec.ts`<br>`e2e/accessibility.spec.ts`<br>`src/components/a11y/SkipLinks.tsx`<br>`src/contexts/AccessibilityContext.tsx` | Skip link as first tab stop is asserted in navigation-flow.spec.ts and wcag-gaps.spec.ts (neither run). |
| 2.4.2 | Page Titled | A | Partially Supports | `e2e/accessibility.spec.ts`<br>`e2e/blog.a11y.spec.ts`<br>`src/lib/seo.ts` | axe document-title on sampled pages; no route-wide check. |
| 2.4.3 | Focus Order | A | Partially Supports | `e2e/voice-resilience.a11y.spec.ts`<br>`e2e/sensitive-access.a11y.spec.ts`<br>`src/lib/a11y/focusTrap.test.tsx`<br>`e2e/navigation-flow.spec.ts` | Focus moves to heading on route change (tested, not run). Logical order not machine-verifiable. |
| 2.4.4 | Link Purpose (In Context) | A | Partially Supports | `e2e/a11y/touch-targets.spec.ts`<br>`e2e/accessibility.spec.ts` | axe link-name only; purpose in context not judged. |
| 2.4.5 | Multiple Ways | AA | Not Evaluated | — | No review. |
| 2.4.6 | Headings and Labels | AA | Partially Supports | `e2e/accessibility.spec.ts`<br>`e2e/blog.a11y.spec.ts` | axe rules only; descriptiveness not judged. |
| 2.4.7 | Focus Visible | AA | Partially Supports | `e2e/a11y/wcag-gaps.spec.ts`<br>`src/styles/a11y.css`<br>`src/index.css` | Heuristic test not run. Owner-documented open issue: third-party iframe embeds (conformance page). |
| 2.4.11 | Focus Not Obscured (Minimum) | AA | Partially Supports | `e2e/a11y/wcag-gaps.spec.ts`<br>`e2e/layering.spec.ts`<br>`e2e/consent-banner.spec.ts` | Heuristic + banner layering tests, not run. TODO(owner): sticky header / cookie banner manual check. |
| 2.5.1 | Pointer Gestures | A | Not Evaluated | — | No review. |
| 2.5.2 | Pointer Cancellation | A | Not Evaluated | — | No review. |
| 2.5.3 | Label in Name | A | Not Evaluated | — | axe label-content-name-mismatch is experimental and not enabled. |
| 2.5.4 | Motion Actuation | A | Not Evaluated | — | No review. |
| 2.5.7 | Dragging Movements | AA | Partially Supports | `src/components/overview/OverviewGrid.tsx`<br>`src/components/overview/OverviewGrid.test.tsx` | Keyboard alternative tested for dashboard widgets only. Other drag UIs not inventoried. |
| 2.5.8 | Target Size (Minimum) | AA | Partially Supports | `e2e/a11y/touch-targets.spec.ts`<br>`src/components/ui/IconButton.test.tsx`<br>`scripts/a11y/audit-targets.mjs`<br>`e2e/a11y/touch-target-allowlist.json` | 25 dashboard routes at 375 px with mocked data. Public pages not covered. Review the allowlist. |
| 3.1.1 | Language of Page | A | Partially Supports | `e2e/accessibility.spec.ts`<br>`e2e/a11y/wcag-gaps.spec.ts`<br>`index.html` | index.html has lang="en"; UI offers other languages. TODO(owner): verify <html lang> and dir update at runtime. |
| 3.1.2 | Language of Parts | AA | Not Evaluated | — | No review. |
| 3.2.1 | On Focus | A | Not Evaluated | — | No review. |
| 3.2.2 | On Input | A | Not Evaluated | — | No review. |
| 3.2.3 | Consistent Navigation | AA | Not Evaluated | — | No review. |
| 3.2.4 | Consistent Identification | AA | Not Evaluated | — | No review. |
| 3.2.6 | Consistent Help | A | Not Evaluated | — | Live chat / support routes exist; placement consistency not evaluated. |
| 3.3.1 | Error Identification | A | Partially Supports | `e2e/forms.spec.ts`<br>`src/components/a11y/AccessibleField.tsx` | One form tested. |
| 3.3.2 | Labels or Instructions | A | Partially Supports | `e2e/forms.spec.ts`<br>`e2e/accessibility.spec.ts`<br>`src/components/a11y/AccessibleField.tsx` | axe label rules on sampled pages and one form. |
| 3.3.3 | Error Suggestion | AA | Not Evaluated | — | No review. |
| 3.3.4 | Error Prevention (Legal, Financial, Data) | AA | Not Evaluated | — | forms.spec.ts tests a dirty-tab guard only. TODO(owner): review billing/legal submissions. |
| 3.3.7 | Redundant Entry | A | Not Evaluated | — | No review. |
| 3.3.8 | Accessible Authentication (Minimum) | AA | Partially Supports | `e2e/a11y/wcag-gaps.spec.ts`<br>`src/pages/LoginPage.tsx`<br>`src/components/auth/OtpEntry.tsx` | Passkey autofill and one-time-code field exist in code; paste check not run. TODO(owner): confirm OTP flow has no cognitive test. |
| 4.1.2 | Name, Role, Value | A | Partially Supports | `e2e/accessibility.spec.ts`<br>`e2e/a11y/touch-targets.spec.ts`<br>`e2e/voice-resilience.a11y.spec.ts`<br>`e2e/results-plan.a11y.spec.ts`<br>`src/components/ui/IconButton.test.tsx`<br>`src/components/ui/Button.states.test.tsx` | axe name/role rules plus button-name/link-name on 25 dashboard routes. |
| 4.1.3 | Status Messages | AA | Partially Supports | `e2e/a11y/wcag-gaps.spec.ts`<br>`src/lib/a11y/announcer.tsx`<br>`src/lib/a11y/announcer.test.tsx`<br>`src/contexts/ToastContext.test.tsx`<br>`src/contexts/UndoContext.tsx` | Live-region mounting asserted by wcag-gaps (not run). TODO(owner): confirm AriaLiveRegion is rendered in src/App.tsx (see section 3). |

## 5. Table 2: Section 508 and EN 301 549

Not produced. TODO(counsel): map Revised Section 508 (chapters 3–6) and EN 301 549 clauses 9–11 separately; do not infer them from Table 1.

## 6. Scope and exclusions

In scope: public site and dashboard in a desktop and mobile browser. Out of scope (not evaluated): native shells (`android/`, `ios/`, `capacitor.config.ts`), `chrome-extension/`, embedded third-party widgets (payment, scheduling, e-signature), PDFs and generated documents.

## 7. To finish this report

1. Run `npm run test:e2e` (with `E2E_*` credentials and the build env) and `npm test`; archive the report; add run IDs per row.
2. Do manual keyboard and screen-reader passes (NVDA + Chrome, VoiceOver + Safari) and record them; only then consider Supports.
3. Fill every TODO(owner) and TODO(counsel); set report date and version.
4. Owner approval before any publication.

## 8. Legal

TODO(counsel): disclaimer and conformance-claim wording. VPAT® is a registered service mark of the Information Technology Industry Council (ITI). This draft is an engineering evidence map, not a certification.
