// Canonical help URLs for this build: vireek.com/help/* or, once the support host is on, support.vireek.com/*.
import { helpCanonical, parseEnabledHosts } from '@/lib/hosts';

export const ENABLED_HOSTS = parseEnabledHosts(import.meta.env.VITE_ENABLED_HOSTS as string | undefined);

export const helpUrl = (path: string): string => helpCanonical(path, ENABLED_HOSTS);
