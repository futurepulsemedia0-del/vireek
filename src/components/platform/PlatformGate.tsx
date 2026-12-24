import { useEffect, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { parseEnabledHosts } from '@/lib/hosts';
import { PLATFORM_HOST, platformTarget } from '@/lib/platformHost';

const ENABLED = parseEnabledHosts(import.meta.env.VITE_ENABLED_HOSTS as string | undefined);

// The first redirect wins: a route guard may navigate to /login before the browser has left the page.
let leaving = false;

/** In-app navigation never reaches the Worker, so the same rules run here. */
export function PlatformRedirect() {
  const { pathname, search, hash } = useLocation();
  useEffect(() => {
    const target = platformTarget(new URL(`${window.location.origin}${pathname}${search}${hash}`), ENABLED);
    // "/" on the public host is the homepage and never moves.
    if (target && !leaving) {
      leaving = true;
      window.location.replace(target);
    }
  }, [pathname, search, hash]);
  return null;
}

export function PlatformHome({ children, fallback }: { children: ReactNode; fallback: ReactNode }) {
  return <>{ENABLED.has('platform') && window.location.hostname === PLATFORM_HOST ? children : fallback}</>;
}
