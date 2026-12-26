import { useEffect, useState, type ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';
import { useMfaEnforcement } from '@/hooks/useMfaEnforcement';
import { useLoginAlert } from '@/hooks/useLoginAlert';
import { MfaBreakGlassBanner } from '@/components/security/MfaBreakGlassBanner';
import { Button } from '@/components/ui/Button';
import { decideGate, type GateDecision } from './gate';

function Panel({ title, sub, children }: { title: string; sub: string; children: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-3 px-6 text-center">
      <h1 className="text-page-title text-text-primary">{title}</h1>
      <p className="text-sm text-text-secondary">{sub}</p>
      <div className="mt-3">{children}</div>
    </main>
  );
}

export function ConsoleGate({ children }: { children: ReactNode }) {
  const { session, loading, signOut } = useAuth();
  const { t } = useTranslation('one');
  const location = useLocation();
  const userId = session?.user?.id ?? null;
  const enforcement = useMfaEnforcement(userId);
  const breakGlass = Boolean(enforcement.state?.break_glass_active);
  const [result, setResult] = useState<{ userId: string; decision: GateDecision } | null>(null);
  const [attempt, setAttempt] = useState(0);
  useLoginAlert(Boolean(session));

  useEffect(() => {
    if (!userId || enforcement.loading) return;
    let cancelled = false;
    const done = (decision: GateDecision) => {
      if (!cancelled) setResult({ userId, decision });
    };
    (async () => {
      // Fails closed: any problem ends on the retry screen, never on a staff page.
      const aal = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (aal.error || !aal.data) return done('error');
      const profile = await supabase.from('profiles').select('is_staff').eq('id', userId).maybeSingle();
      done(
        decideGate({
          currentLevel: aal.data.currentLevel,
          nextLevel: aal.data.nextLevel,
          isStaff: profile.data?.is_staff === true,
          errorCode: profile.error ? profile.error.code || 'unknown' : null,
          breakGlass,
        }),
      );
    })().catch(() => done('error'));
    return () => {
      cancelled = true;
    };
  }, [userId, enforcement.loading, breakGlass, attempt]);

  const from = location.pathname + location.search;
  if (!loading && !session) return <Navigate to="/login" state={{ from }} replace />;

  // A result for another account is stale and must not be trusted.
  const decision = result && result.userId === userId ? result.decision : null;
  if (loading || !decision) {
    return <p role="status" className="sr-only">{t('checking')}</p>;
  }
  if (decision === 'step-up') return <Navigate to="/mfa" state={{ from }} replace />;
  if (decision === 'enroll') return <Navigate to="/enroll" replace />;
  if (decision === 'no-access') {
    return (
      <Panel title={t('noAccessTitle')} sub={t('noAccessSub')}>
        <Button type="button" onClick={() => void signOut()}>{t('signOut')}</Button>
      </Panel>
    );
  }
  if (decision === 'error') {
    return (
      <Panel title={t('errorTitle')} sub={t('errorSub')}>
        <Button
          type="button"
          onClick={() => {
            setResult(null);
            setAttempt((n) => n + 1);
          }}
        >
          {t('retry')}
        </Button>
      </Panel>
    );
  }
  return (
    <>
      {breakGlass && <MfaBreakGlassBanner expiresAt={enforcement.state?.break_glass_expires_at ?? null} />}
      {children}
    </>
  );
}
