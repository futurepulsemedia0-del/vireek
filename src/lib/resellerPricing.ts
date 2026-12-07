/**
 * Reseller pricing — partner quote calculation with a hard price floor.
 *
 * Mirrors the SQL function public.reseller_compute_quote() (20290312000200_reseller_discounts.sql).
 * The database is the source of truth; this module exists so a UI can PREVIEW a quote and so the maths is unit-tested.
 * Integer cents and basis points only, no floating-point money. Margins and floors ship empty (TODO(owner)):
 * a tier without both numbers refuses to quote. See docs/partners/reseller-pricing.md.
 */

export interface ResellerDiscountRule {
  tier: string;
  active: boolean;
  /** Percent taken off the list price, 0 <= x < 100. null = not decided yet. */
  margin_pct: number | null;
  /** Lowest partner price as a percent of the list price, 0 < x <= 100. null = not decided yet. */
  floor_pct_of_list: number | null;
}

export type QuoteRefusalReason =
  | 'invalid_input'
  | 'unknown_tier'
  | 'inactive'
  | 'not_configured'
  | 'above_list'
  | 'below_floor';

export interface PartnerQuoteOk {
  status: 'ok';
  tier: string;
  list_price_cents: number;
  standard_price_cents: number;
  floor_price_cents: number;
  partner_price_cents: number;
  discount_cents: number;
  /** True when the standard margin price was lifted to the floor (only possible through cent rounding). */
  floor_applied: boolean;
  /** True when the caller asked for a specific price instead of the standard margin price. */
  requested: boolean;
}

export interface PartnerQuoteRefused {
  status: 'refused';
  reason: QuoteRefusalReason;
  /** Present for above_list / below_floor so the caller can show the lowest allowed price. */
  floor_price_cents?: number;
}

export type PartnerQuote = PartnerQuoteOk | PartnerQuoteRefused;

/** Same ceiling as the SQL function (USD 10,000,000 in cents). */
export const MAX_LIST_PRICE_CENTS = 1_000_000_000;

const isPositiveSafeInt = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n > 0;
const toBasisPoints = (pct: number): number => Math.round(pct * 100);

export interface ComputePartnerQuoteInput {
  /** The tier row from reseller_discounts; null/undefined when the tier does not exist. */
  rule: ResellerDiscountRule | null | undefined;
  listPriceCents: number;
  /** Optional negotiated price. Accepted only inside [floor, list]. */
  requestedPriceCents?: number | null;
}

/**
 * standard = round_half_up(list x (10000 - margin_bp) / 10000)
 * floor    = ceil(list x floor_bp / 10000)
 * price    = requested (if given, within [floor, list]) else max(standard, floor)
 */
export function computePartnerQuote(input: ComputePartnerQuoteInput): PartnerQuote {
  const { rule, listPriceCents, requestedPriceCents } = input;
  const hasRequest = requestedPriceCents !== null && requestedPriceCents !== undefined;

  if (
    !isPositiveSafeInt(listPriceCents) ||
    listPriceCents > MAX_LIST_PRICE_CENTS ||
    (hasRequest && !isPositiveSafeInt(requestedPriceCents))
  ) {
    return { status: 'refused', reason: 'invalid_input' };
  }
  if (!rule) return { status: 'refused', reason: 'unknown_tier' };
  if (!rule.active) return { status: 'refused', reason: 'inactive' };

  const { margin_pct: margin, floor_pct_of_list: floorPct } = rule;
  if (
    typeof margin !== 'number' || !Number.isFinite(margin) || margin < 0 || margin >= 100 ||
    typeof floorPct !== 'number' || !Number.isFinite(floorPct) || floorPct <= 0 || floorPct > 100
  ) {
    return { status: 'refused', reason: 'not_configured' };
  }

  const marginBp = toBasisPoints(margin);
  const floorBp = toBasisPoints(floorPct);
  // Compared in basis points (integers): 100 - 33.33 is not exactly 66.67 in floating point.
  if (floorBp <= 0 || floorBp > 10_000 - marginBp) return { status: 'refused', reason: 'not_configured' };
  // Largest intermediate is 1e9 x 1e4 = 1e13, far below Number.MAX_SAFE_INTEGER, so integer maths is exact.
  const standard = Math.floor((listPriceCents * (10_000 - marginBp) + 5_000) / 10_000);
  const floor = Math.floor((listPriceCents * floorBp + 9_999) / 10_000);

  let price: number;
  if (hasRequest) {
    const requested = requestedPriceCents as number;
    if (requested > listPriceCents) return { status: 'refused', reason: 'above_list', floor_price_cents: floor };
    if (requested < floor) return { status: 'refused', reason: 'below_floor', floor_price_cents: floor };
    price = requested;
  } else {
    price = Math.max(standard, floor);
  }

  return {
    status: 'ok',
    tier: rule.tier,
    list_price_cents: listPriceCents,
    standard_price_cents: standard,
    floor_price_cents: floor,
    partner_price_cents: price,
    discount_cents: listPriceCents - price,
    floor_applied: !hasRequest && standard < floor,
    requested: hasRequest,
  };
}
