// src/lib/portalHost.ts
// Browser-side view of the portal host switch. Vite only (reads import.meta.env).
import { parseEnabledHosts } from '@/lib/hosts';
import { isNative } from '@/lib/native/platform';
import { PORTAL_HOSTNAME, PORTAL_LEGACY_HOSTS, isPortalTokenPath } from '@/lib/portalRoutes';

const ENABLED = parseEnabledHosts(import.meta.env.VITE_ENABLED_HOSTS as string | undefined);

export type PortalMode = 'on-portal' | 'redirect' | 'off';

export function portalMode(hostname: string, enabled: ReadonlySet<string> = ENABLED): PortalMode {
  if (!enabled.has('portal')) return 'off';
  const name = hostname.toLowerCase();
  if (name === PORTAL_HOSTNAME) return 'on-portal';
  return PORTAL_LEGACY_HOSTS.includes(name) ? 'redirect' : 'off';
}

export const currentPortalMode = (): PortalMode =>
  typeof window === 'undefined' || isNative() ? 'off' : portalMode(window.location.hostname);

export const isOnPortalHost = (): boolean => currentPortalMode() === 'on-portal';

/** Customer-facing context: no Vireek chat widgets, banners or analytics. */
export const isPortalSurface = (pathname: string): boolean => isOnPortalHost() || isPortalTokenPath(pathname);
