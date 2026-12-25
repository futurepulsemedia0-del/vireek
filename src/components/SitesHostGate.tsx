// src/components/SitesHostGate.tsx
// Client-side half of the customer-page domain: in-app navigation to /lp or /book on a product host leaves for
// the new address. The Worker handles direct loads. A transparent pass-through while the switch is off.
import { useEffect, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { RouteFallback } from '@/components/loading/RouteFallback';
import { SITES } from '@/lib/sitesHost';
import { movedPageUrl } from '@/lib/sitesRoutes';

/** Full-page navigation to another origin. `replace` keeps the Back button usable. */
function Leave({ to }: { to: string }) {
  useEffect(() => {
    window.location.replace(to);
  }, [to]);
  return <RouteFallback variant="app" immediate />;
}

export function SitesHostGate({ children }: { children: ReactNode }) {
  const { pathname, search, hash } = useLocation();
  const target = movedPageUrl(window.location.hostname, pathname, search, SITES);
  return target ? <Leave to={`${target}${hash}`} /> : <>{children}</>;
}
