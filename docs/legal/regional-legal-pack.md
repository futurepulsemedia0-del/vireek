# Regional legal pack

Status: **DRAFT fill-in template. Not legal advice.** Every level, flag and template below is a product proposal. Whether a notice is legally required anywhere is `TODO(counsel)`. The pack ships no legal text.

Code: `src/lib/regionalPacks/packLegal.ts` (import-free, so browser and edge functions share it), `packLegalBrowser.ts` (language-tag hint), tests in `packLegal.test.ts`.

## 1. What it holds

- `REGIONAL_LEGAL[region]`: five notices (`call_recording_consent`, `marketing_consent`, `ai_disclosure`, `cookie_consent`, `impressum`), each with a level, route, legal-slot key and empty template id (`<REGION>.<notice>`); plus flags and open items.
- Levels are product treatment: `required` = always present it; `proposed` = present where cheap, counsel decides; `-` = not added by default.
- Unknown region resolves to `UNKNOWN` (strictest). A US state or Canadian province that is missing resolves to the stricter variant (`US-CA`, `CA-QC`).
- Nothing may relax what the product already does: opt-in cookies, GPC/DNT honoured, Reject equal to Accept, AI disclosure before the recording notice. `packLegal.test.ts` pins each of them against the real engine and tables.

## 2. Pack at a glance (generated from the code)

| Region | Name | call_recording_consent | marketing_consent | ai_disclosure | cookie_consent | impressum | marketing opt-in | rights page |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `US` | United States (outside California) | required | required | required | required | - | opt-out | - |
| `US-CA` | California, United States | required | required | required | required | - | opt-out | `/ccpa` |
| `CA` | Canada (outside Quebec) | required | required | required | required | - | explicit | - |
| `CA-QC` | Quebec, Canada | required | required | required | required | - | explicit | - |
| `GB` | United Kingdom | required | required | required | required | - | explicit | - |
| `EU` | European Union (other member states) | required | required | required | required | proposed | explicit | - |
| `DE` | Germany | required | required | required | required | required | explicit | - |
| `AT` | Austria | required | required | required | required | proposed | explicit | - |
| `CH` | Switzerland | required | required | required | required | proposed | explicit | - |
| `AU` | Australia | required | required | required | required | - | explicit | - |
| `UNKNOWN` | Unknown or unmodelled region | required | required | required | required | proposed | explicit | - |

### Open items (generated from `listOpenTodos()`)

- TODO(counsel): confirm the notice set, levels and flags for United States (outside California).
- TODO(counsel): other US state privacy and recording laws; see docs/compliance/state-ai-laws.md and state-contact-rules.md.
- TODO(counsel): confirm the notice set, levels and flags for California, United States.
- TODO(counsel): CCPA/CPRA notices and opt-out links.
- TODO(counsel): confirm the notice set, levels and flags for Canada (outside Quebec).
- TODO(counsel): CASL consent wording and evidence.
- TODO(counsel): confirm the notice set, levels and flags for Quebec, Canada.
- TODO(counsel): Quebec language and Law 25 notice requirements.
- TODO(counsel): confirm the notice set, levels and flags for United Kingdom.
- TODO(counsel): PECR cookie and marketing rules; business-call recording notice.
- TODO(counsel): confirm the notice set, levels and flags for European Union (other member states).
- TODO(counsel): EU AI Act Article 50 role (provider or deployer) and timing; see docs/compliance/voice-consent-and-ai-disclosure.md section 4.
- TODO(counsel): per-member-state provider-identification pages (Impressum equivalents).
- TODO(owner): LEGAL_ENTITY in src/lib/legalEntity.ts must be filled from the company registration before any Impressum is published.
- TODO(counsel): confirm the notice set, levels and flags for Germany.
- TODO(counsel): Impressum required fields and the cookie/telemedia rules (src/pages/ImpressumPage.tsx cites DDG section 5).
- TODO(counsel): confirm the notice set, levels and flags for Austria.
- TODO(counsel): Austrian provider-identification requirements (src/lib/legalEntity.ts names AT).
- TODO(counsel): confirm the notice set, levels and flags for Switzerland.
- TODO(counsel): Swiss data-protection and provider-identification requirements (src/lib/legalEntity.ts names CH).
- TODO(counsel): confirm the notice set, levels and flags for Australia.
- TODO(counsel): Spam Act consent and state surveillance-device laws.
- TODO(counsel): confirm the notice set, levels and flags for Unknown or unmodelled region.
- TODO(counsel): decide which further countries to model.


## 3. Who uses it

| Consumer | File | Effect today |
| --- | --- | --- |
| Consent resolver | `supabase/functions/_shared/compliance/consentLegal.ts` | Adds `legal` (business and caller notices, required list, AI-disclosure order) next to the unchanged `decideRegionalConsent()` result. Not yet called by `vapi-webhook` or `speed-to-lead`. |
| Cookie banner | `ConsentManager.tsx`, `ConsentBanner.tsx` | Adds an Impressum link for visitors whose browser language is `de-DE`. Nothing else changes. |
| Legal pages | `RegionalNotices.tsx` on `CookiePolicyPage.tsx` | Lists the notices for the visitor's region (language hint after mount; unknown = all), with a draft note. |

## 4. Approval (owner and counsel)

1. Counsel reviews every row of section 2 and every template slot.
2. Owner attaches counsel-approved text through the legal-document slots (`src/lib/regionConfig/legalSlots.ts`), not in this file.
3. Record sign-off in `LEGAL_PACK_SIGNOFF` (`counsel`, `date` as `YYYY-MM-DD`); `legalPackStatus()` then reports `approved`. Update the pinned test in the same change.
4. Only after step 3, decide whether `vapi-webhook` should emit the AI-disclosure order from `consentLegal.ts`. That changes live call behaviour: check the provider, then roll out behind a flag.

## 5. Verify

`npx vitest run src/lib/regionalPacks/packLegal.test.ts supabase/functions/_shared/compliance/consentLegal.test.ts src/components/regional-packs/RegionalNotices.test.tsx src/components/consent`
