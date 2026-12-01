# Do Not Sell or Share: data-flow inventory (CCPA / CPRA)

> **DRAFT for counsel. Not legal advice. This document does not classify any flow as a "sale" or "share"; it lists what the code discloses so counsel can.** Basis: static read of the repository, nothing executed against a live system. Markers: `TODO(counsel)` legal decision, `TODO(owner)` fact the repository cannot show. Related: `docs/compliance/data-map.md`, `docs/compliance/cross-tenant-data-flows.md`, `docs/data/monetization-ethics.md`, `docs/compliance/tia/README.md`.

## 1. Working definitions and roles (`TODO(counsel)`: confirm both)

* **Sell**: disclosing personal information to a third party for money or other valuable consideration. **Share**: disclosing it for cross-context behavioral advertising, with or without consideration.
* Vireek has two roles. **Business**: its own website, its own tenants' staff and account data, partner and prospect data. **Service provider / contractor** for each tenant: the tenant's customers, leads and callers. Which role applies per flow is `TODO(counsel)`; the inventory records the role the code suggests.

## 2. Current public position (verified)

| Fact | Evidence |
| --- | --- |
| A public CCPA page exists at `/ccpa`, linked in the footer as "CCPA Rights" | `src/pages/CcpaPage.tsx`, `src/components/Footer.tsx`, `src/App.tsx` |
| Section 4 says Vireek does not sell personal information, does not share it for cross-context behavioral advertising, and that "There is currently nothing to opt out of" | `src/components/sections/CcpaContent.tsx` |
| Global Privacy Control and Do Not Track force the `marketing` consent category off; they never grant anything | `src/lib/consent/engine.ts` |
| `marketing` gates persistent landing-page visitor ids | `src/lib/landingPages.ts` |
| No "Do Not Sell or Share" link or opt-out form exists | `src/components/Footer.tsx` (no such entry) |

## 3. Inventory

Risk column: **Low** = nothing in the code points to sale or sharing; **Possible** = the code discloses personal information in a way counsel must classify; **Counsel** = depends on a legal or contractual fact the repository does not hold. It is a triage label, not a legal finding.

| # | Flow | Recipient | Personal information disclosed (from code) | Role in code | Value to Vireek | Control in code | Risk | Evidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| F1 | Website analytics on vireek.com | Google (GA4) | Sanitised page URL, registered events | Business | None stated | Loads only after analytics consent; ad storage, ad user data and ad personalization permanently denied; Google signals off; IP anonymised | Low | `src/lib/analytics.ts`, `src/lib/consent/engine.ts` |
| F2 | Advertising pixels on vireek.com | None found | None | Business | - | No Meta, TikTok, LinkedIn, Bing or Google Ads tag in `index.html`, `src`, or the CSP in `vercel.json` (command in section 7) | Low | `index.html`, `vercel.json` |
| F3 | Website forms | Formspark, Formspree | Name, email, message | Business | None | Processor use; terms `TODO(owner)` | Low | `src/lib/subprocessors.ts` |
| F4 | **Tenant ad-conversion upload** | Meta Conversions API; Google Ads (Data Manager API) | Meta: SHA-256 of lead email and phone, `fbc`, `fbp`, job value. Google: `gclid`/`gbraid`/`wbraid`, job value, job id as transaction id | Service provider to the tenant (suggested) | None found | Runs when the tenant connects an ad account and sets a pixel or conversion id. **No per-consumer opt-out, suppression list or GPC check** in the function | **Possible** | `supabase/functions/ads-conversions/index.ts`, `supabase/functions/_shared/ads/meta.ts`, `supabase/functions/_shared/ads/google.ts` |
| F5 | Ad-click attribution capture | Vireek database (feeds F4) | Click ids, `fbc`, `fbp`, referrer, landing page | Service provider to the tenant | - | Public endpoint stores `fbc`/`fbp` with **no consent or GPC check** in the function. Whether the calling tenant site checks them: `TODO(owner)` | **Possible** | `supabase/functions/marketing-track/index.ts` |
| F6 | Cross-tenant aggregates (benchmarks, regional demand, failure patterns, outcome priors) | Other tenants (give-to-get) | Designed as aggregates: k of at least 5 contributing tenants, noise on most flows; not personal information if truly de-identified | Business | Access to peers' aggregates | Per-domain consent gate, fail closed; some legacy flags are opt-out by default | Counsel | `docs/compliance/cross-tenant-data-flows.md`, `supabase/migrations/20290305000000_cross_tenant_consent_enforcement.sql` |
| F7 | Identity-bearing network listings (capacity exchange, contractor hub, labor sharing, mutual aid) | Other opted-in tenants | Business listing details of the tenant | Business | Network effects | `business_profile.network_enabled` defaults to false | Counsel | `docs/compliance/cross-tenant-data-flows.md` section 3b |
| F8 | Data products | Paying API subscribers, approved OEM/distributor/insurer partners, public readers | Aggregates only; the approval criteria forbid identifiers | Business | **Yes: subscriptions and partner terms** | `data_product_reviews` gate; `DATA_PRODUCT_GATE_MODE` is `shadow` (does not block) unless set to enforce | Counsel | `docs/data/monetization-ethics.md`, `supabase/functions/_shared/data-products/guard.ts`, `supabase/functions/insights-api/index.ts`, `supabase/functions/evidence-marketplace-api/index.ts` |
| F9 | Partner (affiliate) program | The referring partner | `referred_email` of each referred sign-up, visible to the partner by row-level policy | Business | None; Vireek pays commission | Partner sees own rows only | Counsel | `supabase/migrations/20261203000000_partner_portal.sql`, `docs/PARTNER_REVENUE_SHARE.md` |
| F10 | Consumer financing | Wisetack | Customer name, contact details, job amount, when the tenant uses it | Service provider to the tenant | Any referral fee or revenue share: `TODO(owner)` | Tenant-initiated | Counsel | `src/lib/subprocessors.ts`, `supabase/functions/financing-partner-webhook/index.ts` |
| F11 | Vendors that process content for the service (voice, telephony, AI models, payments, email, bank link, screening, mail, tax) | Vapi, Twilio, Gemini, Groq, Cerebras, Cloudflare, OpenRouter, Anthropic, Cohere, ElevenLabs, Stripe, Resend, Plaid, Checkr, Lob, TaxJar and others | Per `docs/compliance/data-map.md` | Service provider or sub-processor | None | Contract terms (service-provider clauses, training-use ban) are **not in the repository** | Counsel | `src/lib/subprocessors.ts`, `docs/ai-governance/ai-policy.md`, `docs/compliance/call-recording-vendor-capability.md` |
| F12 | Public data lookups for property profiles | Nominatim, Census, FEMA, USGS, Open-Meteo | Street address and coordinates of tenants' customers | Service provider to the tenant | None | Public services, no contract | Counsel | `docs/compliance/data-broker-assessment.md` section 2.1 |
| F13 | Customer-connected integrations (accounting, CRM, marketing, payroll, fleet, property management) | The tenant's own accounts at those vendors | Whatever the tenant syncs | Tenant-directed | None | Tenant connects and can disconnect | Low | `src/lib/subprocessors.ts` (customer-optional categories) |

Reviewed and **not** an outbound disclosure: Meta and Google reporting reads (`supabase/functions/_shared/ads/meta.ts`, `google.ts`; reporting data comes in), lead-marketplace webhooks (inbound; header read only, `TODO(owner)` confirm nothing is returned to the marketplace), tenant-initiated exports (`docs/data/monetization-ethics.md` section 1).

## 4. Gaps

**Engineering (needs a code change once counsel confirms the target behavior)**

1. F4 and F5 have no per-consumer opt-out or GPC handling on the server side. The sending path is automatic once an ad account is connected.
2. `DATA_PRODUCT_GATE_MODE` defaults to `shadow`, so F8 is not blocked when no approved review exists.

**Counsel / owner**

3. Whether the section 4 statement on `/ccpa` stays accurate once F4 to F10 are classified. The page was **not edited**: its wording is a legal statement.
4. Roles per flow (business vs service provider) and whether the vendor contracts in F11 meet service-provider terms.
5. Whether F6 to F8 outputs are de-identified aggregate information (outside "personal information") and whether give-to-get access or paid subscriptions change that.
6. Whether any commercial term gives Vireek value for a consumer disclosure (F10 financing, parts suppliers, insurers): `TODO(owner)` list every such agreement.

## 5. Decisions on the notice page and the toggle

| Item | Decision | Reason |
| --- | --- | --- |
| Public notice page | **Not added.** `/ccpa` already exists (section 2). | The task adds one only if missing. Its wording stays unchanged pending item 3 above. |
| Do Not Sell or Share / Limit-use toggle | **Not built.** | No flow where Vireek acts as the **business** is classified as sale or sharing (F1 and F2 are Low). The flows that could qualify (F4, F5) are tenant-directed, so the consumer's request goes to the tenant and the right control (account-wide pause, per-consumer suppression, or GPC-driven skip) depends on item 4. A guessed design would change a production sending path that could not be tested here. |
| Trigger to build | Counsel classifies any of F4 to F10 as sale or share where Vireek is the business, **or** counsel asks for a tenant-side control | Minimum design to start from: `demand_os_settings` pause flag (owner-only update policy already exists), an early skip in `supabase/functions/ads-conversions/index.ts` that marks events `skipped`, a suppression check in F5, and a footer link plus honoured GPC signal if Vireek itself is the seller. |
| Open decision | `TODO(owner)`: approve building the tenant-side control now or wait for counsel | - |

## 6. What the owner must supply

1. Per-vendor contract status (service-provider terms, training-use ban, deletion terms) for F11.
2. Any revenue or referral agreement touching consumer data (F10, insurers, suppliers) and the list of data-product subscribers and partners (F8).
3. Whether tenant sites that call `marketing-track` honour GPC before capturing `fbc`/`fbp` (F5).
4. Whether Google Analytics data-sharing settings in the Google dashboard match F1 (not visible in code).

## 7. Verify

```
# F2: no ad tags (expected: no output)
grep -rIniE "fbq\(|connect\.facebook\.net|googleadservices|doubleclick|ads\.linkedin|analytics\.tiktok|bat\.bing|clarity\.ms" index.html src vercel.json
npm run test:scripts:privacy-inventory
```
