import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence } from 'framer-motion';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';
import { AuthShell, AuthBanner, AuthDivider, GoogleButton, AuthHead, AuthFoot, AuthLinkButton, AuthCheck, AuthLegalLine } from '@/components/auth/AuthParts';
import { EmailOtpFlow } from '@/components/auth/EmailOtpFlow';
import { markSignupAcceptance } from '@/lib/legalAcceptanceApi';
import { fetchQualificationStatus } from '@/lib/signupQualification';
import { QUALIFICATION_ROUTE } from '@/lib/signupQualificationCore';
import { consumePostAuthRedirect, peekPostAuthPath } from '@/lib/inviteRedirect';
import { deepLinkFromSearch, saveDeepLink } from '@/lib/planOnboarding/intent';

export function SignupPage() {
  const navigate = useNavigate();
  const { session, loading } = useAuth();
  const [googleLoading, setGoogleLoading] = useState(false);
  const [authError, setAuthError] = useState('');
  const [agree, setAgree] = useState(false);
  const [termsError, setTermsError] = useState('');
  const requireAgreement = () => setTermsError('Please agree to the Terms of Service and Privacy Policy.');
  // True once a code was requested here, so only fresh signups take the first-call fast path.
  const codeSent = useRef(false);

  useEffect(() => {
    const link = deepLinkFromSearch(window.location.search);
    if (link) saveDeepLink(link);
  }, []);

  useEffect(() => {
    if (loading || !session) return;
    const fastPath = codeSent.current && !peekPostAuthPath() && import.meta.env.VITE_FIRST_CALL_FASTPATH === 'true';
    if (!fastPath) {
      navigate(consumePostAuthRedirect(), { replace: true });
      return;
    }
    // The setup questions come before the first call.
    void fetchQualificationStatus(session.user.id).then((status) => {
      navigate(status === 'pending' ? QUALIFICATION_ROUTE : '/onboarding/first-call', { replace: true });
    });
  }, [session, loading, navigate]);

  const handleGoogleSignUp = async () => {
    setAuthError('');
    if (!agree) return requireAgreement();
    markSignupAcceptance();
    setGoogleLoading(true);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: `${window.location.origin}/dashboard` },
      });
      if (error) throw error;
    } catch (err) {
      setGoogleLoading(false);
      const msg = err instanceof Error ? err.message : 'Google sign-up failed.';
      setAuthError(
        msg.toLowerCase().includes('provider') || msg.toLowerCase().includes('not')
          ? 'Google sign-up is not configured. Please sign up with your email instead.'
          : msg
      );
    }
  };

  return (
    <AuthShell variant="tide" loop>
      <AuthHead title="Create your account" sub="Start your free trial. Billing terms are shown before you pay." />

      <AnimatePresence>
        {authError && <AuthBanner type="error" message={authError} onDismiss={() => setAuthError('')} />}
      </AnimatePresence>

      <div className="vk-form vk-signup">
        <AuthCheck checked={agree} onChange={(v) => { setAgree(v); setTermsError(''); }} error={termsError}>
          <AuthLegalLine />
        </AuthCheck>
        <GoogleButton onClick={handleGoogleSignUp} loading={googleLoading} disabled={false} label="Continue with Google" />
        <AuthDivider />
        <EmailOtpFlow mode="signup" agreed={agree} onMissingAgreement={requireAgreement} onCodeSent={() => { codeSent.current = true; }} />
      </div>

      <AuthFoot>
        <p>
          Already have an account? <AuthLinkButton to="/login">Sign in</AuthLinkButton>
        </p>
      </AuthFoot>
    </AuthShell>
  );
}
