import type { ReactNode } from 'react';
import { RouterProvider, createBrowserRouter } from 'react-router-dom';

/**
 * Drop-in replacement for <BrowserRouter>. It mounts a *data* router with one
 * catch-all route, so every existing <Routes>/<Route> below keeps working
 * unchanged while hooks that need a data router (useBlocker) become available.
 *
 * The router is a module singleton so React StrictMode's double render cannot
 * create two routers (each would register its own popstate listener).
 */
let slot: ReactNode = null;
let router: ReturnType<typeof createBrowserRouter> | null = null;

function Slot() {
  return <>{slot}</>;
}

export function DataRouterShell({ children }: { children: ReactNode }) {
  slot = children;
  router ??= createBrowserRouter([{ path: '*', element: <Slot /> }]);
  // v7_startTransition: navigation is a React transition, so the current page stays visible while the next lazy
  // page's code downloads instead of being replaced by a full-screen loader.
  return <RouterProvider router={router} future={{ v7_startTransition: true }} />;
}
