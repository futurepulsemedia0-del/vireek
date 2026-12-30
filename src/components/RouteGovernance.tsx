import { useEffect } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { hasAnalyticsConsent } from '@/lib/analytics';
import { supabase } from '@/lib/supabase';
import { normalizePath, redirectFor } from '@/lib/routeAudit/governance';

/** Applies deprecation redirects and records consented dashboard visits. */
export function RouteGovernance() {
  const { pathname, search, hash } = useLocation();
  const { session } = useAuth();
  const userId = session?.user?.id;
  const target = redirectFor(pathname, search, hash);

  useEffect(() => {
    if (!userId || target || !/^\/dashboard(\/|$)/.test(pathname) || !hasAnalyticsConsent()) return;
    // Fire and forget: analytics must never affect navigation.
    void supabase.rpc('log_route_view', { p_path: normalizePath(pathname) }).then(() => {}, () => {});
  }, [pathname, userId, target]);

  return target ? <Navigate to={target} replace /> : null;
}
