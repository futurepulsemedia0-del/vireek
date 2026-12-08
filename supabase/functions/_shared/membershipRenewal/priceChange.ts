// Price-change safety gate + customer messages for the renewal pipeline. Pure: no runtime APIs.
//
// Rule: a saved card is NEVER charged off-session at a HIGHER price than the member was on unless the member was told
// about the new price early enough (or explicitly accepted the renewal quote). Otherwise the charge is held and the
// member gets a pay link, so they confirm the new amount themselves. Price decreases and unchanged prices are unaffected.

import { DAY_MS, formatLongDate, formatUsd } from "./logic.ts";

/**
 * Minimum days between the price-change notice and the renewal date before an off-session charge at the higher price is allowed.
 * TODO(counsel): confirm the legally required lead time per state/jurisdiction and contract terms for automatic-renewal
 * price increases. 30 is a conservative placeholder, not legal advice. Monthly plans (7-day cycle window) will therefore
 * always be held on a price increase and use the pay link, which is the safe outcome.
 */
export const PRICE_CHANGE_MIN_NOTICE_DAYS = 30;

export type PriceGate = "not_needed" | "ok" | "hold";

export function priceChangeGate(input: {
  amountCents: number;
  previousCents: number;
  noticeSentAt?: string | null;
  periodEnd: Date | string;
  quoteStatus?: string | null;
  minNoticeDays?: number;
}): PriceGate {
  if (!(input.amountCents > input.previousCents)) return "not_needed";
  // The customer explicitly accepted the renewal quote that shows the new price.
  if (input.quoteStatus === "accepted") return "ok";
  if (!input.noticeSentAt) return "hold";
  const lead = (new Date(input.periodEnd).getTime() - new Date(input.noticeSentAt).getTime()) / DAY_MS;
  // NaN (bad dates) fails the comparison and therefore holds: fail safe.
  return lead >= (input.minNoticeDays ?? PRICE_CHANGE_MIN_NOTICE_DAYS) ? "ok" : "hold";
}

interface Ctx { customerName: string; planName: string; amountCents: number; previousCents: number; periodEnd: Date | string }
const firstName = (n: string) => n.trim().split(/\s+/)[0] || "there";

/** Dedicated price-change notice. Transactional. TODO(counsel): add any legally required wording / cancellation language. */
export function priceChangeNoticeMessage(c: Ctx & { url: string }): { subject: string; text: string } {
  return {
    subject: `Your ${c.planName} price is changing`,
    text: `Hi ${firstName(c.customerName)}, your ${c.planName} renewal on ${formatLongDate(c.periodEnd)} will be ${formatUsd(c.amountCents)} (currently ${formatUsd(c.previousCents)}). Review, keep or cancel anytime: ${c.url}`,
  };
}

/** Sent when a charge is held for a price increase: the member confirms by paying the link. */
export function priceChangeConfirmMessage(c: Ctx & { payUrl: string }): { subject: string; text: string } {
  return {
    subject: `Confirm your ${c.planName} renewal`,
    text: `Hi ${firstName(c.customerName)}, your ${c.planName} renewal is now ${formatUsd(c.amountCents)} (was ${formatUsd(c.previousCents)}). We haven't charged your card. To renew at the new price, confirm here: ${c.payUrl}`,
  };
}
