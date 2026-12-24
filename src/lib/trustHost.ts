// src/lib/trustHost.ts
// Browser-side view of the trust host switch. Vite only (reads import.meta.env).
import { parseEnabledHosts } from '@/lib/hosts';
import { TRUST_HOSTNAME } from '@/lib/trustRoutes';

const ENABLED = parseEnabledHosts(import.meta.env.VITE_ENABLED_HOSTS as string | undefined);
const REDIRECTING_HOSTS: readonly string[] = ['vireek.com', 'www.vireek.com', 'app.vireek.com'];

export type TrustMode =
  | 'on-trust' // we are on trust.vireek.com
  | 'redirect' // a live Vireek host: moved paths leave for trust.vireek.com
  | 'off'; // switch off, preview, localhost, native app, custom domains

export function trustMode(hostname: string, enabled = ENABLED): TrustMode {
  if (!enabled.has('trust')) return 'off';
  const name = hostname.toLowerCase();
  if (name === TRUST_HOSTNAME) return 'on-trust';
  return REDIRECTING_HOSTS.includes(name) ? 'redirect' : 'off';
}

export const currentTrustMode = (): TrustMode =>
  typeof window === 'undefined' ? 'off' : trustMode(window.location.hostname);
