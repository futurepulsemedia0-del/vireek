// src/components/CommunityHostGate.tsx
// Client-side half of community.vireek.com. A transparent pass-through while the switch is off.
import { Suspense, useEffect, type ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { ProtectedRoute } from '@/components/ProtectedRoute';
import { RouteFallback } from '@/components/loading/RouteFallback';
import { safeLazy as lazy } from '@/lib/safeLazy';
import { COMMUNITY_ENABLED_HOSTS } from '@/lib/communityHost';
import { communityClientTarget } from '@/lib/communityRoutes';

const CommunityPage = lazy(() => import('@/pages/CommunityPage').then((m) => ({ default: m.CommunityPage })));
const CommunityForumPage = lazy(() => import('@/pages/CommunityForumPage').then((m) => ({ default: m.CommunityForumPage })));
const CommunityThreadPage = lazy(() => import('@/pages/CommunityThreadPage').then((m) => ({ default: m.CommunityThreadPage })));

const loading = <RouteFallback variant="app" immediate />;

function Leave({ to }: { to: string }) {
  useEffect(() => {
    window.location.replace(to);
  }, [to]);
  return loading;
}

export function CommunityHostGate({ children }: { children: ReactNode }) {
  const { pathname, search, hash } = useLocation();
  const target = communityClientTarget(window.location.hostname, pathname, `${search}${hash}`, COMMUNITY_ENABLED_HOSTS);

  if (target.kind === 'pass') return <>{children}</>;
  if (target.kind === 'leave') return <Leave to={target.to} />;
  if (target.kind === 'navigate') return <Navigate replace to={target.to} />;
  return (
    <Suspense fallback={loading}>
      <Routes>
        <Route path="/" element={<CommunityPage />} />
        <Route path="/forum" element={<ProtectedRoute><CommunityForumPage /></ProtectedRoute>} />
        <Route path="/forum/:threadId" element={<ProtectedRoute><CommunityThreadPage /></ProtectedRoute>} />
      </Routes>
    </Suspense>
  );
}
