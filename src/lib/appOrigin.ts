// src/lib/appOrigin.ts
// Origin used when building links that leave the app (booking, tracking, sign, approve...).
// Inside the iOS / Android app `window.location.origin` is a local WebView origin
// (https://localhost or capacitor://localhost), which customers cannot open.

import { isNative } from '@/lib/native/platform';
import { activeHost, parseEnabledHosts, parseRedirectStatus, publicOriginFor } from '@/lib/hosts';
import { toHooksUrl } from '@/lib/hooksRoutes';
import { CDN_ORIGIN, scriptOriginFor } from '@/lib/cdnRoutes';
import { PORTAL_ORIGIN, isVireekHostname } from '@/lib/portalRoutes';

const PUBLIC_ORIGIN = ((import.meta.env.VITE_PUBLIC_APP_ORIGIN as string | undefined) || 'https://vireek.com').replace(/\/+$/, '');
export const ENABLED_HOSTS = parseEnabledHosts(import.meta.env.VITE_ENABLED_HOSTS as string | undefined);
/** Build-time twin of the Worker variable APP_REDIRECT. */
export const APEX_REDIRECT_ON = parseRedirectStatus(import.meta.env.VITE_APP_REDIRECT as string | undefined) !== null;

export function getPublicOrigin(): string {
  if (isNative() || typeof window === 'undefined') return PUBLIC_ORIGIN;
    return publicOriginFor(window.location.origin, window.location.hostname, ENABLED_HOSTS, PUBLIC_ORIGIN);
}

/** Origin of customer token links. Unchanged while the portal host is off. */
export function getCustomerLinkOrigin(): string {
  if ((ENABLED_HOSTS as ReadonlySet<string>).has('portal') && (isNative() || typeof window === 'undefined' || isVireekHostname(window.location.hostname))) {
    return PORTAL_ORIGIN;
  }
  return getPublicOrigin();
}

/** Origin written into install snippets for customer websites (cdn.vireek.com once that host is enabled). */
export function getScriptOrigin(): string {
  const cdn = ENABLED_HOSTS.has('cdn');
  if (typeof window === 'undefined') return cdn ? CDN_ORIGIN : PUBLIC_ORIGIN;
  return scriptOriginFor(window.location.origin, window.location.hostname, cdn, isNative());
}

/** Webhook address shown to a user who is registering it with a provider. */
export function getWebhookUrl(functionUrl: string): string {
  return toHooksUrl(functionUrl, ENABLED_HOSTS.has('hooks'));
}

/** Origin for Supabase email links: the app host when the person is on it, otherwise the given default. */
export function appAuthOrigin(fallback: string): string {
  if (typeof window !== 'undefined' && !isNative() && activeHost(window.location.hostname, ENABLED_HOSTS)?.id === 'app') {
    return window.location.origin;
  }
  return fallback;
}
