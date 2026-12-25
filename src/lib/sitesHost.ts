// src/lib/sitesHost.ts
// Build-time and runtime view of the customer-page domain for the SPA. Rules: ./sitesRoutes.ts
import { parseEnabledHosts } from '@/lib/hosts';
import { publicPageOrigin, sitesConfig, type SitesConfig, type SitesPageKind } from '@/lib/sitesRoutes';

const env = import.meta.env;

export const SITES: SitesConfig | null = sitesConfig(
  parseEnabledHosts(env.VITE_ENABLED_HOSTS as string | undefined).has('sites'),
  env.VITE_SITES_HOST as string | undefined,
  env.VITE_SITES_MOVE_BOOKING as string | undefined,
);

/**
 * True when this document is served by the customer domain. The Worker marks every such page with a meta tag,
 * so a build that lacks the VITE_ variables still renders the isolated public app there.
 */
export function onSitesHost(): boolean {
  if (typeof window === 'undefined') return false;
  const hostname = window.location.hostname.toLowerCase();
  if (SITES?.host === hostname) return true;
  return document.querySelector('meta[name="vireek-sites-host"]')?.getAttribute('content') === hostname;
}

/** Origin for a customer page link that people will copy, print or scan. */
export function pageOrigin(kind: SitesPageKind): string {
  return publicPageOrigin(kind, window.location.hostname, window.location.origin, SITES);
}
