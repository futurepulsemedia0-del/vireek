// src/lib/partnersHost.ts
// Browser-side view of the partners host switch. Vite only (reads import.meta.env).
import { parseEnabledHosts } from '@/lib/hosts';
import { PARTNERS_HOME_PATH, PARTNERS_HOST } from '@/lib/partnersRoutes';

export const PARTNERS_ENABLED_HOSTS = parseEnabledHosts(import.meta.env.VITE_ENABLED_HOSTS as string | undefined);

/** Where a fresh sign-in lands on the current origin. */
export function authHomePath(): string {
  const onPartners =
    typeof window !== 'undefined' &&
    PARTNERS_ENABLED_HOSTS.has('partners') &&
    window.location.hostname.toLowerCase() === PARTNERS_HOST;
  return onPartners ? PARTNERS_HOME_PATH : '/dashboard';
}
