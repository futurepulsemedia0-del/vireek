import { useState, type FormEvent } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';
import { isPasskeySupported, signInWithPasskey, PasskeyError } from '@/lib/passkeys';
import { safeNextPath } from '@/lib/mfaChallenge';
import { PUBLIC_HOST } from '@/lib/hosts';
import { ThemeToggle } from '@/components/ThemeToggle';
import { AuthBanner, AuthButton, AuthHead, AuthInput, AuthShell, AuthStack, AuthStep, AuthSubmitButton } from '@/components/auth/AuthParts';

/**
 * Staff sign-in: password or passkey only. No sign-up, and no OAuth or e-mail links, because the shared
 * Supabase client uses the implicit flow, which returns tokens in the URL.
 */
export function SignInPage() {
  const { t } = useTranslation('one');
  const { session, loading } = useAuth();
  const location = useLocation();
  const from = safeNextPath((location.state as { from?: unknown } | null)?.from, '/');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<{ type: 'error'; message: string } | null>(null);

  if (!loading && session) return <Navigate to={from} replace />;

  const run = async (action: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setBanner(null);
    try {
      await action();
    } catch (err) {
      // A cancelled passkey prompt is not an error; everything else gets one generic message (no account probing).
      if (!(err instanceof PasskeyError && err.kind === 'cancelled')) {
        setBanner({ type: 'error', message: err instanceof PasskeyError ? err.message : t('signInFailed') });
      }
    } finally {
      setBusy(false);
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error) throw error;
    });
  };

  return (
    <AuthShell variant="quiet" topEnd={<ThemeToggle />}>
      <AuthStep>
        <AuthHead badge="shield" title={t('signInTitle')} sub={t('signInSub')} />
        {banner && <AuthBanner type={banner.type} message={banner.message} onDismiss={() => setBanner(null)} />}
        <form onSubmit={submit} className="vk-form">
          <AuthInput id="one-email" name="email" type="email" label={t('email')} dir="ltr" autoComplete="username webauthn" required value={email} onChange={(e) => setEmail(e.target.value)} />
          <AuthInput id="one-password" name="password" type="password" label={t('password')} dir="ltr" autoComplete="current-password" required showPasswordToggle value={password} onChange={(e) => setPassword(e.target.value)} />
          <AuthSubmitButton loading={busy} disabled={!email || !password} label={t('signIn')} loadingLabel={t('signingIn')} />
        </form>
        <AuthStack>
          {isPasskeySupported() && <AuthButton onClick={() => void run(() => signInWithPasskey())} disabled={busy}>{t('passkey')}</AuthButton>}
          {/* Recovery runs on the product host, so no token ever appears in a URL on this origin. */}
          <p className="text-center text-sm">
            <a className="focus-ring rounded-control text-accent underline" href={`https://${PUBLIC_HOST}/forgot-password`}>{t('forgot')}</a>
          </p>
        </AuthStack>
      </AuthStep>
    </AuthShell>
  );
}
