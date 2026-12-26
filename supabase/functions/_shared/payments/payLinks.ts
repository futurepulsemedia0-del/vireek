// Addresses of the customer payment pages, for links that leave the product (SMS, email, Stripe return URLs).
// Pure and dependency-free so it runs in Deno and in vitest. Callers pass the env values in.
//
//   PAY_ORIGIN unset              -> https://vireek.com/pay/<token>   (behaviour before pay.vireek.com)
//   PAY_ORIGIN=https://pay.vireek.com -> https://pay.vireek.com/<token>
//
// Any other PAY_ORIGIN value is ignored: a typo must never send a payment token to a host we do not run.

export const PAY_ORIGIN = "https://pay.vireek.com";
const DEFAULT_SITE_URL = "https://vireek.com";

export interface PayLinks {
  /** Durable pay page for one payment request. It does not expire. */
  pay(token: string): string;
  /** Same page after the customer backed out of a Stripe Checkout session. */
  canceled(token: string): string;
  /** One payer's share of a split invoice. */
  split(token: string): string;
  /** Where Stripe sends the customer after a hosted Checkout session. */
  result(status: "success" | "cancel"): string;
}

const trim = (value: string): string => value.trim().replace(/\/+$/, "");

export function buildPayLinks(env: { siteUrl?: string | null; payOrigin?: string | null }): PayLinks {
  const onPayHost = trim(env.payOrigin ?? "").toLowerCase() === PAY_ORIGIN;
  const site = trim(env.siteUrl ?? "") || DEFAULT_SITE_URL;
  const pay = (token: string) => (onPayHost ? `${PAY_ORIGIN}/${token}` : `${site}/pay/${token}`);
  return {
    pay,
    canceled: (token) => `${pay(token)}?canceled=1`,
    split: (token) => (onPayHost ? `${PAY_ORIGIN}/share/${token}` : `${site}/pay-share/${token}`),
    result: (status) => (onPayHost ? `${PAY_ORIGIN}/result?status=${status}` : `${site}/pay-result?status=${status}`),
  };
}
