import { useEffect, useState, type FormEvent } from 'react';
import { Navigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';
import { getMfaGate, isTotpComplete, sanitizeTotp, toMfaError, verifyTotp } from '@/lib/mfaChallenge';
import { RecoveryCodesPanel } from '@/components/security/RecoveryCodesPanel';
import { ThemeToggle } from '@/components/ThemeToggle';
import { AuthBanner, AuthButton, AuthHead, AuthInput, AuthLinkButton, AuthShell, AuthStack, AuthStep, AuthSubmitButton } from '@/components/auth/AuthParts';

interface Factor {
  id: string;
  qr: string;
  secret: string;
}

/** TOTP enrolment for a staff member without a verified factor. */
export function EnrollPage() {
  const { t } = useTranslation('one');
  const { session, loading, signOut } = useAuth();
  const [gate, setGate] = useState<'checking' | 'needed' | 'step-up' | 'enrolled' | 'error'>('checking');
  const [factor, setFactor] = useState<Factor | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const userId = session?.user?.id ?? null;

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    (async () => {
      const challenge = await getMfaGate();
      const { data } = await supabase.auth.mfa.listFactors();
      const verified = (data?.totp ?? []).some((f) => f.status === 'verified');
      if (cancelled) return;
      setGate(challenge.kind === 'challenge' ? 'step-up' : verified ? 'enrolled' : 'needed');
    })().catch(() => !cancelled && setGate('error'));
    return () => {
      cancelled = true;
    };
  }, [userId]);

  if (!loading && !session) return <Navigate to="/login" replace />;
  if (!done && gate === 'step-up') return <Navigate to="/mfa" state={{ from: '/' }} replace />;
  if (!done && gate === 'enrolled') return <Navigate to="/" replace />;

  // Started by a click, never on mount: React StrictMode would otherwise create two factors.
  const start = async () => {
    setBusy(true);
    setError('');
    try {
      // Abandoned, unverified factors count towards the per-user limit; clear them first.
      const { data: list } = await supabase.auth.mfa.listFactors();
      for (const f of list?.all ?? []) {
        if (f.factor_type === 'totp' && f.status !== 'verified') await supabase.auth.mfa.unenroll({ factorId: f.id });
      }
      const { data, error: enrollError } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: `VIREEK ONE ${new Date().toISOString()}` });
      if (enrollError) throw enrollError;
      setFactor({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
    } catch (err) {
      setError(toMfaError(err, 'totp').message);
    } finally {
      setBusy(false);
    }
  };

  const confirm = async (e: FormEvent) => {
    e.preventDefault();
    if (!factor || !isTotpComplete(code) || busy) return;
    setBusy(true);
    setError('');
    try {
      await verifyTotp(factor.id, code);
      setDone(true);
    } catch (err) {
      setError(toMfaError(err, 'totp').message);
      setCode('');
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <main className="mx-auto max-w-xl space-y-6 px-6 py-12">
        <p role="status" className="text-sm text-text-primary">{t('enrollDone')}</p>
        <RecoveryCodesPanel />
        <a href="/" className="focus-ring inline-block rounded-control text-sm font-semibold text-accent underline">{t('continue')}</a>
      </main>
    );
  }

  return (
    <AuthShell variant="quiet" topEnd={<ThemeToggle />}>
      <AuthStep>
        <AuthHead badge="shield" title={t('enrollTitle')} sub={factor ? t('enrollScan') : t('enrollSub')} />
        {(error || gate === 'error') && <AuthBanner type="error" message={error || t('errorSub')} />}
        {factor ? (
          <form onSubmit={confirm} className="vk-form" noValidate>
            <img src={factor.qr} alt="" width={192} height={192} className="mx-auto rounded-control bg-white p-2" />
            <p className="break-all text-center font-mono text-xs" dir="ltr">{factor.secret}</p>
            <AuthInput id="one-totp" name="totp" label={t('code')} dir="ltr" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(sanitizeTotp(e.target.value))} />
            <AuthSubmitButton loading={busy} disabled={!isTotpComplete(code)} label={t('verify')} loadingLabel={t('verifying')} />
          </form>
        ) : (
          <AuthStack>
            <AuthButton pri onClick={() => void start()} disabled={busy || gate !== 'needed'}>{t('enrollStart')}</AuthButton>
          </AuthStack>
        )}
        <AuthStack>
          <AuthLinkButton onClick={() => void signOut()}>{t('signOut')}</AuthLinkButton>
        </AuthStack>
      </AuthStep>
    </AuthShell>
  );
}
