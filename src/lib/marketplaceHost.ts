// src/lib/marketplaceHost.ts
// Browser-side view of the marketplace host switch. Vite only (reads import.meta.env).
import { parseEnabledHosts } from '@/lib/hosts';
import { MARKETPLACE_HOSTNAME, MARKETPLACE_URL } from '@/lib/marketplaceRoutes';

const ENABLED = parseEnabledHosts(import.meta.env.VITE_ENABLED_HOSTS as string | undefined);
const REDIRECTING: readonly string[] = ['vireek.com', 'www.vireek.com', 'app.vireek.com', 'integrations.vireek.com'];

export type MarketplaceMode = 'on-marketplace' | 'redirect' | 'off';

export function marketplaceMode(hostname: string, enabled = ENABLED): MarketplaceMode {
  if (!enabled.has('marketplace')) return 'off';
  const name = hostname.toLowerCase();
  if (name === MARKETPLACE_HOSTNAME) return 'on-marketplace';
  // Preview, localhost, native app and custom domains are never moved.
  return REDIRECTING.includes(name) ? 'redirect' : 'off';
}

export const currentMarketplaceMode = (): MarketplaceMode =>
  typeof window === 'undefined' ? 'off' : marketplaceMode(window.location.hostname);

export const marketplaceCanonical = (): string =>
  ENABLED.has('marketplace') ? MARKETPLACE_URL : 'https://vireek.com/marketplace';
