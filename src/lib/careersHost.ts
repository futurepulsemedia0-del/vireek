// src/lib/careersHost.ts
// Browser-side view of the careers host switch. Vite only (reads import.meta.env).
import { parseEnabledHosts } from '@/lib/hosts';
import { CAREERS_HOSTNAME, careersCleanPath, careersUrl } from '@/lib/careersRoutes';

const ENABLED = parseEnabledHosts(import.meta.env.VITE_ENABLED_HOSTS as string | undefined);
const REDIRECTING_HOSTS: readonly string[] = ['vireek.com', 'www.vireek.com', 'app.vireek.com'];

export type CareersMode =
  | 'on-careers' // we are on careers.vireek.com
  | 'redirect' // a live Vireek host: /careers leaves for careers.vireek.com
  | 'off'; // switch off, preview, localhost, native app, custom domains

export function careersMode(hostname: string, enabled = ENABLED): CareersMode {
  if (!enabled.has('careers')) return 'off';
  const name = hostname.toLowerCase();
  if (name === CAREERS_HOSTNAME) return 'on-careers';
  return REDIRECTING_HOSTS.includes(name) ? 'redirect' : 'off';
}

export const currentCareersMode = (): CareersMode =>
  typeof window === 'undefined' ? 'off' : careersMode(window.location.hostname);

/** Link target for an internal careers route ("/careers", "/careers/<slug>") on the current host. */
export function careersHref(internalPath: string, mode: CareersMode = currentCareersMode()): string {
  const clean = mode === 'off' ? null : careersCleanPath(internalPath);
  if (!clean) return internalPath;
  return mode === 'on-careers' ? clean : careersUrl(clean);
}
