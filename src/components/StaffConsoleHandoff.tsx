import { useEffect, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { ONE_HOST, consoleRedirect, parseEnabledHosts } from '@/lib/hosts';

const ENABLED_HOSTS = parseEnabledHosts(import.meta.env.VITE_ENABLED_HOSTS as string | undefined);

/**
 * Client-side half of the /staff → one.vireek.com move (the Worker handles direct loads).
 * Does nothing unless "one" is enabled and the page is on a production customer host.
 */
export function StaffConsoleHandoff({ children }: { children: ReactNode }) {
  const { pathname, search, hash } = useLocation();
  const target = consoleRedirect(new URL(`${window.location.origin}${pathname}${search}`), ENABLED_HOSTS);

  useEffect(() => {
    if (target) window.location.replace(`${target}${hash}`);
  }, [target, hash]);

  return target ? null : <>{children}</>;
}

/** Stands in for staff pages in the customer bundle once they live only on the console. */
export function StaffMovedNotice() {
  return (
    <main className="mx-auto max-w-md px-6 py-24 text-center">
      <h1 className="text-page-title text-text-primary">This page moved to VIREEK ONE</h1>
      <p className="mt-3 text-sm text-text-secondary">Staff tools are no longer part of this app.</p>
      <a className="focus-ring mt-6 inline-block rounded-control text-sm font-semibold text-accent underline" href={`https://${ONE_HOST}/`}>
        Open {ONE_HOST}
      </a>
    </main>
  );
}
