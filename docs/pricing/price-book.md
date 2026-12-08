# Plan price book: single source, version history, diff

Status: tooling + policy. Not run against Stripe or a live database. Legal items: **[COUNSEL]**. Owner decisions: **TODO(owner)**.
(This is Vireek's own plan price book. The contractor price book is `src/lib/priceBook.ts`, unrelated.)

## 1. Single source of truth
`supabase/functions/_shared/billing/pricingCatalog.ts` defines plan prices, minutes, overage, seats, locations and trial rules.
Derived or mirrored copies (each is checked by tests, see §4): `planCatalog.ts`, `src/lib/pricing.ts` (pricing page), `fraud/planLimits.ts`, `value-scoreboard/engine.ts`, Stripe env names and Payment Links, docs and public copy.

## 2. Version history
`docs/pricing/price-book-history.json` is an append-only ledger. Each version stores the full snapshot (catalog + Stripe env **names** + Payment Link URLs), its sha256, and a hash chain (`entry_hash` = sha256 of `prev_hash:version:change_ref:snapshot_sha256`). Editing an old entry breaks the chain.
Every version points to a `change_ref` (`PC-YYYY-NNNN`) that **must already exist in `docs/pricing/pricing-changes.json`**. Approval, two-person rule, notice days and counsel review are NOT re-implemented here: they are the existing pricing change control (`docs/pricing/change-control.md`).

## 3. How to change a price (in order)
1. Propose the change in the database (`staff_pricing_change_propose`), get it approved by a second person (counsel first if notice is required **[COUNSEL]**).
2. Edit `pricingCatalog.ts` and the mirrors (pricing page, docs). Add the entry to `pricing-changes.json` as the change-control doc says.
3. `node scripts/pricing/price-book.mjs entry PC-YYYY-NNNN "what changed"` prints the next ledger entry. Paste it at the end of `versions`.
4. Run `npm test` (price-book tests) and `npm run pricing:change-check`.
5. Create/adjust the Stripe prices and Payment Links, set the secrets, then `STRIPE_SECRET_KEY=<read-only key> STRIPE_PRICE_STARTER=... node scripts/pricing/price-book.mjs verify-stripe` (needs network).
6. After release, mark the change effective in the database (change-control step 7).

## 4. What the tests prove
`src/lib/priceBookConsistency.test.ts`, `src/lib/priceBookView.test.ts`:
- seats, locations, Stripe env names, billed overage, Payment Link shape/uniqueness and `ENVIRONMENT.md` agree with the catalog;
- `public/llms-full.txt`, the release checklist table, the FAQ sentence and `index.html` print the catalog numbers;
- the ledger chain is intact, every version has an approval record, and the latest version equals the live catalog (so a price edit without a new version fails CI);
- the diff classifier flags price increases, allowance reductions and removed plans for notice review.
They do **not** prove that live Stripe prices match (only `verify-stripe` does) or that a real person approved (database + code-owner review).

## 5. Diff view
`/staff/price-book` (staff only, read-only): sync status, versions with approval status from `staff_pricing_changes_list`, and a diff between any two versions or the live catalog.

## 6. Open items
- TODO(owner): decide the overage rate billed today (see the delivery report: code bills legacy 20/15/12 cents, catalog says 25).
- TODO(owner): free/trial minutes (50 vs 60) are inconsistent between existing tests; decide which is intended.
- TODO(counsel): notice and grandfathering wording for any increase (`change-control.md` §5).
