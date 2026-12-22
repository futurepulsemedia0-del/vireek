import { ReactNode, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { fetchQualificationStatus, isQualificationDismissed } from '@/lib/signupQualification';
import { QUALIFICATION_ROUTE, shouldPromptQualification } from '@/lib/signupQualificationCore';

/** Wraps /dashboard. Sends brand-new account owners to the 3-question step once. Fails open. */
export function QualificationGate({ children }: { children: ReactNode }) {
  const { user, profile } = useAuth();
  const navigate = useNavigate();
  const userId = user?.id ?? null;

  const eligible = useMemo(
    () =>
      !!userId &&
      !!profile &&
      shouldPromptQualification({
        role: profile.role,
        createdAt: profile.created_at,
        onboardingCompleted: profile.onboarding_completed,
        now: Date.now(),
      }) &&
      !isQualificationDismissed(userId),
    [userId, profile],
  );

  useEffect(() => {
    if (!eligible || !userId) return;
    let cancelled = false;
    void fetchQualificationStatus(userId).then((status) => {
      if (!cancelled && status === 'pending') navigate(QUALIFICATION_ROUTE, { replace: true });
    });
    return () => {
      cancelled = true;
    };
  }, [eligible, userId, navigate]);

  return <>{children}</>;
}
