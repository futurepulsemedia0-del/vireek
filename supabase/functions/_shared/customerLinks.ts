// supabase/functions/_shared/customerLinks.ts
// Origin of the links that open customer token pages (portal, track, quote, sign, invoice, review).
// Unset PORTAL_SITE_URL = the caller's SITE_URL, exactly as before. Only the portal origin is accepted,
// so a mistyped secret can never send customers' tokens somewhere else.

const PORTAL_ORIGIN = "https://portal.vireek.com";

function readSecret(): string | undefined {
  const deno = (globalThis as { Deno?: { env: { get(name: string): string | undefined } } }).Deno;
  return deno?.env.get("PORTAL_SITE_URL");
}

export function customerSiteUrl(siteUrl: string, configured: string | undefined = readSecret()): string {
  return configured?.trim().replace(/\/+$/, "") === PORTAL_ORIGIN ? PORTAL_ORIGIN : siteUrl;
}
