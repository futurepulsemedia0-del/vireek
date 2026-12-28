import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

type Config = { surfaces?: Record<string, boolean>; visibility?: Record<string, boolean> };
const TAB_SURFACE: Record<string, string> = { quotes: 'quote', equipment: 'equipment', request: 'submit' };

export function usePortalStudio(token: string | undefined) {
  // undefined = loading or failed, null = never published (portal unchanged)
  const [config, setConfig] = useState<Config | null | undefined>(undefined);
  useEffect(() => {
    let active = true;
    setConfig(undefined);
    if (token) {
      void supabase.rpc('get_portal_studio_config', { p_token: token }).then(({ data, error }) => {
        if (active && !error) setConfig((data as Config | null) ?? null);
      });
    }
    return () => { active = false; };
  }, [token]);

  const on = (key: string) => config?.surfaces?.[key] !== false;
  return {
    on,
    tab: (key: string) => !TAB_SURFACE[key] || on(TAB_SURFACE[key]),
    // private fields stay hidden until the settings are known
    shows: (key: string) => config !== undefined && config?.visibility?.[key] !== false,
  };
}
