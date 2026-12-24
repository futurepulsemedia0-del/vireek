import { useEffect, type ReactNode } from 'react';
import { statusRedirectFor, parseEnabledHosts } from '@/lib/hosts';

const ENABLED = parseEnabledHosts(import.meta.env.VITE_ENABLED_HOSTS as string | undefined);

/** Client-side half of the /status move: covers in-app navigation that never reaches the Worker. */
export function StatusHostRedirect({ children }: { children: ReactNode }) {
  const target = statusRedirectFor(new URL(window.location.href), ENABLED);
  useEffect(() => {
    if (target) window.location.replace(target);
  }, [target]);
  return target ? null : <>{children}</>;
}
