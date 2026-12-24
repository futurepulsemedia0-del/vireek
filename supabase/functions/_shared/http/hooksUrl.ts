// supabase/functions/_shared/http/hooksUrl.ts
// Address given to a provider when a NEW webhook is registered from an Edge Function.
// Opt-in through the HOOKS_PUBLIC_BASE_URL secret; anything else keeps the Supabase URL.

const HOOKS_ORIGIN = "https://hooks.vireek.com";

export function registrationUrl(
  hooksBase: string | undefined,
  supabaseUrl: string,
  hooksPath: string,
  functionName: string,
): string {
  const enabled = (hooksBase ?? "").trim().replace(/\/+$/, "") === HOOKS_ORIGIN;
  return enabled ? `${HOOKS_ORIGIN}${hooksPath}` : `${supabaseUrl}/functions/v1/${functionName}`;
}
