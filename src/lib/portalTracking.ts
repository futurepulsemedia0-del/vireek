import { useEffect } from 'react';
import { supabase } from '@/lib/supabase';

export function usePortalTracking(token: string | undefined, tab: string) {
  useEffect(() => {
    // analytics must never break the portal, so the result is ignored
    if (token) void supabase.rpc('log_portal_tab_view', { p_token: token, p_tab: tab }).then(() => undefined);
  }, [token, tab]);
}
