# Trademark clearance workbook: Vireek (classes 9 / 35 / 42)

Status: DRAFT fill-in template. **Not legal advice. This file records facts and searches; it reaches no conclusion.** A clean search is never proof a mark is available, and nothing is "cleared" until counsel gives a dated written opinion (`TODO(counsel)`).

How it fits: the process and market notes live in [03-trademark-clearance-checklist.md](03-trademark-clearance-checklist.md) and the naming gate in [../brand/BRAND_ARCHITECTURE.md](../brand/BRAND_ARCHITECTURE.md) §5. This file is the working record for one mark. Do not repeat their steps here; tick them off.

> **Keep this file blank in the repo.** Copy it to the private IP folder (03 §2) and fill the copy. Search exports, hits and counsel notes do not belong in `docs/`.

Legend: `TODO(owner)` = a person at Vireek supplies it. `TODO(counsel)` = only counsel decides or words it. Never fill either from memory or from a search result.

## 1. Mark and scope

| Item | Value |
| --- | --- |
| Mark searched | Vireek (word). Logo and sub-names below are separate rows if searched separately |
| Date opened / opened by | TODO(owner) |
| Owner entity that would file | TODO(counsel). `LEGAL_ENTITY.companyName` in `src/lib/legalEntity.ts` is empty in this snapshot |
| Brand owner (reviewer) | TODO(owner). Role defined in `BRAND_GOVERNANCE.md` §1 |
| Counsel / firm | TODO(owner) |

| Mark form | Where it appears in the repo | Search it? |
| --- | --- | --- |
| Word: Vireek | `BRAND.name` in `src/lib/brand/brandConfig.ts` | TODO(owner) |
| Logo / symbol | `src/components/brand/VireekMark.tsx`, `src/components/brand/Logo.tsx`, `public/favicon.svg` | TODO(owner) |
| Vireek Field, Vireek Home | `appName` in `capacitor.config.ts`; approved names in `scripts/brand-audit/config.mjs` (`NAMING`) | TODO(owner) |
| Persona name (Sarah) | `BRAND.persona` | TODO(owner): in scope or not |

## 2. Classes

Goods and services are described in plain words from what the product does (`BRAND.descriptor`: "AI voice receptionist for home services"). Official class wording and the final list are counsel's.

| Class | Why it is on the list (repo basis only) | Draft plain-word description | Class wording |
| --- | --- | --- | --- |
| 9 | Mobile apps are configured (`com.vireek.field`, `com.vireek.home` in `capacitor.config.ts`) | TODO(owner) | TODO(counsel) |
| 35 | The product is sold to businesses to handle customer calls and bookings | TODO(owner) | TODO(counsel) |
| 42 | The product is delivered as hosted software (web app, API) | TODO(owner) | TODO(counsel) |
| 36, 44 | Listed in the naming gate (BRAND_ARCHITECTURE §5) but not in this request | n/a | TODO(counsel): keep or drop, record why |
| Other (for example voice or telecom) | 03 §2 Step 0 says counsel decides | TODO(owner) | TODO(counsel) |

## 3. Jurisdictions

Confirm live and planned markets first (`src/lib/regionConfig/`, `src/lib/regionalPacks/`). Candidates below come from 03 §3 and are not decisions.

| Jurisdiction | Register (see 03 §3) | In scope? | Search done (date) | Export file |
| --- | --- | --- | --- | --- |
| United States | TODO(owner) | TODO(owner) | TODO | TODO |
| European Union | TODO(owner) | TODO(owner) | TODO | TODO |
| Germany | TODO(owner) | TODO(owner) | TODO | TODO |
| United Kingdom | TODO(owner) | TODO(owner) | TODO | TODO |
| Canada | TODO(owner) | TODO(owner) | TODO | TODO |
| Australia | TODO(owner) | TODO(owner) | TODO | TODO |
| Add a row per market before entering it | | | | |

## 4. Search steps and log

Run in order, per jurisdiction. Log every query, including those with zero results. Record what you saw, not what you think it means.

- [ ] **S1 Internal screen.** Search the repo and `docs/brand/01-brand-surface-audit.md` for other Vireek-like names. Stop and escalate if the name is generic or contains someone else's mark.
- [ ] **S2 Identical.** Exact "Vireek" in the jurisdiction's official register, all classes, then classes 9, 35, 42 and any counsel adds.
- [ ] **S3 Variants.** Letter drops, doubles and swaps; vowel changes; phonetic spellings (say it aloud, write down how others might spell it); translations and transliterations in each target language.
- [ ] **S4 Logo.** Figurative search on the symbol's elements. Which design classification the office uses: TODO(counsel).
- [ ] **S5 International.** WIPO Global Brand Database and TMview. Which offices each covers today: check the tool, not this file.
- [ ] **S6 Unregistered use.** Web, Apple and Google app stores, business registers, domain registries, major marketplaces, social handles. Availability is not a rights signal.
- [ ] **S7 Hand-off.** Send this record and the exports to counsel (03 Step 3).

| Step | Jurisdiction / source | Exact query | Filters / classes | Date | Searcher | Result count | Export file |
| --- | --- | --- | --- | --- | --- | --- | --- |
| TODO | TODO | TODO | TODO | TODO | TODO | TODO | TODO |

## 5. Evidence of use (from the repository)

The repo shows what the code and assets say. It does **not** show when the public first saw the mark or that goods were sold under it. The ZIP reviewed had no git history and `CHANGELOG.md` states earlier history is not reconstructed.

| Evidence | Path / symbol | What it shows | What it does not show |
| --- | --- | --- | --- |
| Name and symbol rule | `BRAND.name`, `BRAND.registered` (`false`), `brandMark()` in `src/lib/brand/brandConfig.ts` | Mark is used with ™; ® is forbidden until registration | Any filing or first-use date |
| Domain | `BRAND.domain`, `BRAND.siteUrl` (`vireek.com`) | Configured domain | Registration date or ownership |
| Logo and icons | `src/components/brand/Logo.tsx`, `VireekMark.tsx`; `public/favicon.svg`, `favicon.ico`, `favicon-96x96.png`, `og-image.png`, `web-app-manifest-192x192.png`, `web-app-manifest-512x512.png`, `site.webmanifest` | Artwork exists and is wired to the site | When it first went live |
| App names | `appId` / `appName` in `capacitor.config.ts` (Vireek Field, Vireek Home) | Names configured for the mobile builds | That any app was published |
| Public pages using the mark | `src/pages/PressPage.tsx` (`/press`), `src/pages/TrademarkPolicyPage.tsx` (`/trademark-policy`), `src/components/Footer.tsx` | Mark appears on public routes in this snapshot | Whether those routes were live, and since when |
| Store listing draft | `docs/store/listing.md` | A draft exists | Publication status: TODO(owner) |

**Get first-use dates (run in the real repository, copy output to the private record):**

```bash
for f in src/lib/brand/brandConfig.ts src/components/brand/Logo.tsx public/favicon.svg capacitor.config.ts; do
  echo "$f"; git log --diff-filter=A --follow --format='%h %ad' --date=short -- "$f" | tail -n 1
done
```

A commit date is not a first-public-use date. Pair each date with something outside the repo (dated screenshot, archive capture, store console record, signed invoice, paid-subscription record). Collect as TODO(owner); counsel says which count (`TODO(counsel)`).

| Mark | Goods / service | Jurisdiction | First use anywhere | First use in jurisdiction | Evidence (private file) | Collected by |
| --- | --- | --- | --- | --- | --- | --- |
| TODO | TODO | TODO | TODO | TODO | TODO | TODO |

## 6. Conflicts table (hits for counsel review)

Add every hit that someone could reasonably ask about. Facts from the office record only: copy numbers and statuses, never reconstruct them. **Do not write "conflict", "infringes", "confusing" or "safe" in any cell**; "Why flagged" uses the neutral list below and the last column is counsel's alone.

Why flagged: `identical` · `one-letter difference` · `sounds alike (say how)` · `contains the mark` · `logo element` · `unregistered use` · `other (describe)`.

| # | Mark as filed or used | Owner | Register + number (from record) | Status as shown | Classes | Goods / services as listed | Territory | Why flagged | Export file | Disposition |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | TODO | TODO | TODO | TODO | TODO | TODO | TODO | TODO | TODO | TODO(counsel) |

## 7. Sign-off

| Gate | Done by / date | Reference |
| --- | --- | --- |
| Sections 1 to 5 complete | TODO(owner) | |
| Section 6 reviewed by Brand owner (completeness only) | TODO(owner) | |
| Written counsel opinion (date, scope, recommendation) | TODO(counsel) | |
| Decision: proceed / modify / abandon / consent-coexistence | TODO(owner), after counsel | |
| Filing route, date, office reference number (from the office only) | TODO(counsel) | |
| Next review date and triggers (new market, new goods, new owner entity, rebrand) | TODO(owner) | |

Until the opinion is dated: ™ only, no ®, and no public wording such as "available", "cleared", "no conflicts" or "protected". Any public statement about trademark status goes through `docs/claims-register.json` and the Trust owner first (`BRAND_GOVERNANCE.md` §1).
