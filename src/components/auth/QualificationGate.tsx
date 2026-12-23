import { ReactNode, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { fetchQualificationStatus, isQualificationDismissed } from '@/lib/signupQualification';
import { QUALIFICATION_ROUTE, shouldPromptQualification } from '@/lib/signupQualificationCore';

/** Wraps /dashboard. Sends brand-new account owners to the 3-question step once. Fails open. */
export function QualificationGate({ children }: { children: ReactNode }) {
  const { user, profile } = useAuth();
  const navigate = useNavigate();
  const userId = user?.id ?? null;
  const [checkedId, setCheckedId] = useState<string | null>(null);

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
      if (cancelled) return;
      if (status === 'pending') navigate(QUALIFICATION_ROUTE, { replace: true });
      else setCheckedId(userId);
    });
    return () => {
      cancelled = true;
    };
  }, [eligible, userId, navigate]);

  // Hold the dashboard (and the plan gate inside it) until we know, so the questions always come first.
  if (eligible && checkedId !== userId) return <div className="min-h-screen bg-bg-primary" aria-busy="true" />;

  return <>{children}</>;
}
