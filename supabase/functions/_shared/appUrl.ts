// Base URL for links that open the signed-in product (emails, SMS, checkout and OAuth returns).
// APP_URL is the dashboard host (https://app.vireek.com). Unset => the caller's existing site URL, so nothing changes.
// Never use this for links meant for end customers: those stay on SITE_URL.
// `globalThis` keeps pure shared modules importable outside Deno (unit tests).

export function dashboardBase(siteUrl: string): string {
  const deno = (globalThis as { Deno?: { env: { get(name: string): string | undefined } } }).Deno;
  const app = (deno?.env.get("APP_URL") ?? "").trim().replace(/\/+$/, "");
  return app || siteUrl;
}
