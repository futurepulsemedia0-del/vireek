// supabase/functions/_shared/filesLinks.ts
// Brand links (files.vireek.com) for signed URLs that Edge Functions hand to people.
// OFF unless the secret FILES_LINKS is "on". Keep the constants in step with src/lib/filesHost.ts (tested).

const FILES_ORIGIN = "https://files.vireek.com";
const APP_ORIGINS = ["https://vireek.com", "https://www.vireek.com", "https://app.vireek.com"];
const SIGNED_PATH = /^\/storage\/v1\/object\/sign\/[A-Za-z0-9._-]+\/.+$/;

const env = (name: string): string | undefined =>
  (globalThis as { Deno?: { env: { get(key: string): string | undefined } } }).Deno?.env.get(name);

/**
 * Pass the Request for links returned to a browser: only the app's own origins get brand links, so
 * custom domains, native shells and server callers keep the Supabase URL. Pass null for email links.
 * A null url stays null.
 */
export function brandFileUrl<T extends string | null>(url: T, req: Request | null): T {
  if (!url || env("FILES_LINKS") !== "on") return url;
  if (req && !APP_ORIGINS.includes(req.headers.get("origin") ?? "")) return url;
  try {
    const source = new URL(url);
    if (source.origin !== new URL(env("SUPABASE_URL") ?? "").origin || !SIGNED_PATH.test(source.pathname)) return url;
    return `${FILES_ORIGIN}${source.pathname}${source.search}` as T;
  } catch {
    return url;
  }
}
