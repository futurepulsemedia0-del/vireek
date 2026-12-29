// src/lib/communityHost.ts
// Browser-side view of the community host switch. Vite only (reads import.meta.env).
import { parseEnabledHosts } from '@/lib/hosts';
import { COMMUNITY_HOSTNAME, COMMUNITY_ORIGIN } from '@/lib/communityRoutes';

export const COMMUNITY_ENABLED_HOSTS = parseEnabledHosts(import.meta.env.VITE_ENABLED_HOSTS as string | undefined);

const live = (): boolean => COMMUNITY_ENABLED_HOSTS.has('community');

export const onCommunityHost = (): boolean =>
  live() && typeof window !== 'undefined' && window.location.hostname.toLowerCase() === COMMUNITY_HOSTNAME;

export const communityCanonical = (): string => (live() ? `${COMMUNITY_ORIGIN}/` : 'https://vireek.com/community');

/** Where the "open the forum" button points from the public page. */
export const forumHref = (): string => (onCommunityHost() ? '/forum' : '/dashboard/community');
