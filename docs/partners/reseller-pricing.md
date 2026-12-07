# Reseller pricing — design and fill-in template

> **Status: DRAFT. Not legal advice. Nothing here is an offer or a contract.** Every number is `TODO(owner)`; every legal question is `TODO(counsel)`.
> Code: `supabase/migrations/20290312000200_reseller_discounts.sql`, `src/lib/resellerPricing.ts`.
> Context: `docs/partners/program.md` (tiers; reseller / white-label is "by agreement"), `docs/PARTNER_REVENUE_SHARE.md` (referral commissions).

## 1. What it is

A configuration table (`reseller_discounts`) plus one function (`reseller_compute_quote`) that turns a **list price** into a **partner price**. It decides two things per partner tier: the **margin** (percent off list) and the **price floor** (lowest allowed partner price, as a percent of list). Both ship **empty**: a tier with no numbers, or inactive, refuses to quote.

It is a calculator and a guard. It does **not** create Stripe prices, coupons or invoices, convert currency, or pay anything.

## 2. Calculation

All money is integer cents; percentages become basis points (percent × 100). No floating-point money.

| Value | Formula |
|---|---|
| Standard price | `round_half_up(list × (10000 − margin_bp) / 10000)` |
| Floor price | `ceil(list × floor_bp / 10000)` (rounds **up**, so the floor is never below floor% of list) |
| Partner price | the **requested** price if one is given and it lies in `[floor, list]`; otherwise `max(standard, floor)` |

Worked example (illustrative numbers only, **not** Vireek's): list 10,000 cents, margin 20%, floor 70% → standard 8,000, floor 7,000. A requested 7,000 is accepted; 6,999 is refused (`below_floor`); 10,001 is refused (`above_list`).

**Refusal reasons** (the same six in SQL and TypeScript): `invalid_input`, `unknown_tier`, `inactive`, `not_configured`, `above_list`, `below_floor`. The function returns a refusal; it never silently falls back to list price.

## 3. Tiers — fill in

Seeded rows are inactive with no numbers. Tier names come from `program.md`; add more with the staff RPC.

| Tier key | Label | Margin % | Floor % of list | Active | Approved by / date |
|---|---|---|---|---|---|
| `agency` | Agency | TODO(owner) | TODO(owner) | no | TODO(owner) |
| `reseller` | Reseller / white-label | TODO(owner) | TODO(owner) | no | TODO(owner) |

Rules the database enforces (a violation is rejected, whoever writes):

- Active ⇒ both numbers set.
- `0 ≤ margin < 100`, `0 < floor ≤ 100`.
- `floor ≤ 100 − margin`: the standard margin price can never be under the floor. The floor therefore only bites on a requested price and on cent rounding.

## 4. Price floor — what it is and is not

- It is the lowest price **Vireek charges the partner**. It is enforced in the database function and mirrored in `computePartnerQuote`; a UI cannot lower it.
- It is **not** a minimum price the partner may charge its own customers. Do not state or imply one in a partner agreement. `TODO(counsel)`: resale-price restrictions can raise competition-law issues; see `docs/compliance/antitrust-info-exchange-review.md`.
- A requested price anywhere between floor and list is accepted with **no approval step**. `TODO(owner)`: should anything deeper than the standard margin need a second person?

## 5. Using it

Staff (or a service-role job) calls the function; partner users cannot, so margins stay private.

```sql
select public.reseller_compute_quote('agency', 9900);          -- list price in cents -> standard quote
select public.reseller_compute_quote('agency', 9900, 8500);    -- negotiated price, checked against the floor
```

Setting numbers (staff session, reason ≥ 10 characters, every change audited):

```sql
select public.staff_reseller_set_discount(
  'agency',
  '{"margin_pct": <TODO(owner)>, "floor_pct_of_list": <TODO(owner)>, "active": true}',
  'Approved by <TODO(owner)> on <date>, ref <TODO(owner)>');
```

The list price is the caller's input; read it from `src/lib/pricing.ts` or the live Stripe price, never from this table. Prices there are whole dollars; multiply by 100 for cents. One currency per call. `TODO(owner)`: USD only, as the commission ledger is?

## 6. Governance and audit

- Writes: only `staff_reseller_set_discount` (staff only, `auth.uid()` from the session). Clients have `SELECT` for staff only; no client write policy exists.
- Every insert or update is written to `reseller_discount_audit` (before/after row, actor, reason) by trigger. That table cannot be updated or deleted.
- Tier rows are never deleted by the code; deactivate instead. Retention of the audit: `TODO(counsel)`.
- Quotes are **not** stored. If a quote becomes a commitment to a partner, store it with the agreement, not here.

## 7. What the owner must supply

1. Margin and floor per tier (section 3), and who approves a change.
2. How a margin and a referral commission interact. `program.md` gives Agency partners up to 20% commission **and** this adds a resale margin: pick one, or define the stacking rule before activating a tier.
3. Currency policy and rounding rules (the code rounds the standard price half up to the cent).
4. Whether deeper-than-standard requested prices need approval (section 4).
5. The Stripe side: how a partner is actually billed the computed price (coupon, custom price, or invoice). **Not built.**
6. Partner agreement wording, and anything about resale pricing: `TODO(counsel)`.

## 8. How to verify

| Check | Command | Needs |
|---|---|---|
| Quote maths + SQL/TS drift guard | `npx vitest run src/lib/resellerPricing.test.ts` | `npm ci` |
| Database behaviour (constraints, RLS, floor, audit) | `supabase test db` (file: `supabase/tests/database/reseller_discounts.test.sql`) | Supabase CLI + Docker |
| Ownership register | `npm run data:register:check` | Node |
| Migration lint | `node scripts/lint-migrations.mjs` | Node |

Rollback: see the header of the migration (drop the two functions, then the two tables).
