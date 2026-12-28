// src/lib/academyHost.ts
// Browser-side view of the academy host switch. Vite only (reads import.meta.env).
import { parseEnabledHosts } from '@/lib/hosts';
import { ACADEMY_HOSTNAME, ACADEMY_URL } from '@/lib/academyRoutes';

const ENABLED = parseEnabledHosts(import.meta.env.VITE_ENABLED_HOSTS as string | undefined);

export type AcademyMode = 'on-academy' | 'redirect' | 'off';

export function academyMode(hostname: string, enabled = ENABLED): AcademyMode {
  if (!enabled.has('academy')) return 'off';
  const name = hostname.toLowerCase();
  if (name === ACADEMY_HOSTNAME) return 'on-academy';
  // Preview, localhost, native app and custom domains are never moved.
  return name === 'vireek.com' || name === 'www.vireek.com' ? 'redirect' : 'off';
}

export const currentAcademyMode = (): AcademyMode =>
  typeof window === 'undefined' ? 'off' : academyMode(window.location.hostname);

export const academyCanonical = (): string =>
  ENABLED.has('academy') ? ACADEMY_URL : 'https://vireek.com/academy';
