// src/lib/integrationHost.ts
// Browser-side view of the integrations host switch. Vite only (reads import.meta.env).
import { parseEnabledHosts } from '@/lib/hosts';
import { INTEGRATIONS_HOSTNAME } from '@/lib/integrationRoutes';

const ENABLED = parseEnabledHosts(import.meta.env.VITE_ENABLED_HOSTS as string | undefined);
const REDIRECTING_HOSTS: readonly string[] = ['vireek.com', 'www.vireek.com', 'app.vireek.com'];

export type IntegrationsMode = 'on-host' | 'redirect' | 'off';

export function integrationsMode(hostname: string, enabled = ENABLED): IntegrationsMode {
  if (!enabled.has('integrations')) return 'off';
  const name = hostname.toLowerCase();
  if (name === INTEGRATIONS_HOSTNAME) return 'on-host';
  return REDIRECTING_HOSTS.includes(name) ? 'redirect' : 'off';
}

export const currentIntegrationsMode = (): IntegrationsMode =>
  typeof window === 'undefined' ? 'off' : integrationsMode(window.location.hostname);
