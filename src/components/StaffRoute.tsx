import { ReactNode, useEffect, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';
import { RouteFallback } from '@/components/loading/RouteFallback';
import { useMfaAccess } from '@/hooks/useMfaAccess';
import { MfaGraceBanner } from '@/components/security/MfaGraceBanner';
import { MfaBreakGlassBanner } from '@/components/security/MfaBreakGlassBanner';
import { MFA_PATH, SECURITY_SETTINGS_PATH } from '@/lib/mfaChallenge';

export function StaffRoute({ children }: { children: ReactNode }) {
  const { session, user, loading: authLoading } = useAuth();
  const location = useLocation();
  const [isStaff, setIsStaff] = useState<boolean | null>(null);
  const mfa = useMfaAccess(session?.user?.id ?? null);

  useEffect(() => {
    if (!user) {
      setIsStaff(false);
      return;
    }
    let cancelled = false;
    supabase
      .from('profiles')
      .select('is_staff')
      .eq('id', user.id)
      .maybeSingle()
      .then(({ data }) => {
        if (!cancelled) setIsStaff(Boolean(data?.is_staff));
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  if (authLoading || (session && (isStaff === null || mfa.loading)))  {
    return <RouteFallback variant="app" fullScreen />;
  }

  if (!session) return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  if (!isStaff) return <Navigate to="/dashboard" replace />;

  // Staff pages are the most sensitive surface: same MFA gate as ProtectedRoute (this route is not wrapped by it).
  if (mfa.decision === 'must_step_up') {
    return <Navigate to={MFA_PATH} state={{ from: location.pathname + location.search }} replace />;
  }
  if (mfa.decision === 'must_enroll') {
    return <Navigate to={`${SECURITY_SETTINGS_PATH}?mfa=required`} replace />;
  }

  return (
    <>
      {mfa.decision === 'grace' && <MfaGraceBanner daysLeft={mfa.state?.days_left ?? null} />}
      {mfa.decision === 'break_glass' && <MfaBreakGlassBanner expiresAt={mfa.state?.break_glass_expires_at ?? null} />}
      {children}
    </>
  );
}
