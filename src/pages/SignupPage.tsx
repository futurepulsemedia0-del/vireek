import { useState, FormEvent, useEffect, useCallback, useMemo } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Mail, Lock, User, MailCheck } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { recordSignupAcceptance } from '@/lib/legalAcceptanceApi';
import { useToast } from '@/contexts/ToastContext';
import { supabase } from '@/lib/supabase';
import { readPartnerReferralCode, readPartnerReferralClickedAt, clearPartnerReferralCode } from '@/lib/partnerPortal';
import {
  AuthShell,
  AuthInput,
  AuthBanner,
  AuthDivider,
  GoogleButton,
  AuthSubmitButton,
  AuthLegalLine,
  AuthStepTransition,
  AuthBackLink,
  AuthIconBadge,
} from '@/components/auth/AuthParts';
import { AuthShowcase } from '@/components/auth/AuthShowcase';
import { AuthBrandMark } from '@/components/auth/AuthBrandMark';
import { OtpEntry } from '@/components/auth/OtpEntry';
import { registerTrustedDevice } from '@/lib/deviceTrust';
import { consumePostAuthRedirect, peekPostAuthPath } from '@/lib/inviteRedirect';
import { deepLinkFromSearch, readDeepLink, saveDeepLink, signupMetadata } from '@/lib/planOnboarding/intent';

type SignupStep = 'form' | 'verify';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Strength = 'weak' | 'medium' | 'strong';

function getPasswordStrength(pw: string): Strength {
  let score = 0;
  if (pw.length >= 8) score++;
  if (/[0-9]/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;
  if (pw.length >= 12) score++;
  if (score <= 1) return 'weak';
  if (score <= 2) return 'medium';
  return 'strong';
}

const STRENGTH_CONFIG: Record<Strength, { label: string; bar: string; text: string }> = {
  weak: { label: 'Weak', bar: 'bg-danger', text: 'text-danger' },
  medium: { label: 'Medium', bar: 'bg-warning', text: 'text-warning' },
  strong: { label: 'Strong', bar: 'bg-success', text: 'text-success' },
};

export function SignupPage() {
  const navigate = useNavigate();
  const { session, loading } = useAuth();
  const { toast } = useToast();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [agreeTerms, setAgreeTerms] = useState(false);

  const [nameTouched, setNameTouched] = useState(false);
  const [emailTouched, setEmailTouched] = useState(false);
  const [passwordTouched, setPasswordTouched] = useState(false);

  const [nameError, setNameError] = useState('');
  const [emailError, setEmailError] = useState('');
  const [termsError, setTermsError] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [authError, setAuthError] = useState('');
  const [showSuccess, setShowSuccess] = useState(false);

  const [step, setStep] = useState<SignupStep>('form');
  const [pendingEmail, setPendingEmail] = useState('');

useEffect(() => {
  const link = deepLinkFromSearch(window.location.search);
  if (link) saveDeepLink(link);
}, []);
  // Only auto-redirect on an existing session while we're still on the plain
  // form — once we're in the verify step we want to play the OTP success
  // animation ourselves before navigating (see handleOtpSuccess below).
  useEffect(() => {
    if (!loading && session && step === 'form') navigate(consumePostAuthRedirect(), { replace: true });
  }, [session, loading, step, navigate]);

  const validateName = useCallback(() => {
    if (fullName.trim().length < 2) {
      setNameError('Name must be at least 2 characters');
      return false;
    }
    setNameError('');
    return true;
  }, [fullName]);

  const validateEmail = useCallback(() => {
    if (!email.trim()) {
      setEmailError('Email is required');
      return false;
    }
    if (!EMAIL_REGEX.test(email.trim())) {
      setEmailError('Please enter a valid email address');
      return false;
    }
    setEmailError('');
    return true;
  }, [email]);

  const strength = useMemo(() => getPasswordStrength(password), [password]);
  const passwordMeetsPolicy = password.length >= 8;

  const handleNameBlur = () => {
    if (!fullName.trim()) return;
    setNameTouched(true);
    validateName();
  };

  const handleEmailBlur = () => {
    if (!email.trim()) return; // no error for a field the user never filled
    setEmailTouched(true);
    validateEmail();
  };

  const handleSignUp = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError('');

    setNameTouched(true);
    setEmailTouched(true);
    setPasswordTouched(true);
    const nameOk = validateName();
    const emailOk = validateEmail();
    setTermsError(agreeTerms ? '' : 'Please agree to the Terms of Service and Privacy Policy.');
    if (!nameOk || !emailOk || !passwordMeetsPolicy || !agreeTerms) return;

    setSubmitting(true);
    try {
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: { full_name: fullName.trim(), ...signupMetadata(deepLinkFromSearch(window.location.search) ?? readDeepLink()) },
          emailRedirectTo: `${window.location.origin}/dashboard`,
        },
      });
      if (error) throw error;
      const partnerRefCode = readPartnerReferralCode();
      if (data.user && partnerRefCode) {
        supabase.rpc('attribute_partner_referral', {
          p_code: partnerRefCode,
          p_user_id: data.user.id,
          p_email: email.trim(),
          p_clicked_at: readPartnerReferralClickedAt(),
        }).then(() => clearPartnerReferralCode());
      }

      if (data.user && !data.session) {
        // Email confirmation is required. Supabase's "Confirm signup" email
        // carries both a magic link (works instantly if opened on this same
        // device/browser — session syncs across tabs automatically) and a
        // 6-digit code (works anywhere, e.g. checking mail on your phone).
        setPendingEmail(email.trim());
        setStep('verify');
      } else if (data.session) {
        // No email confirmation required (e.g. disabled in the Supabase
        // dashboard) — the account is fully live immediately, so this
        // browser is by definition the first verified device for it.
        void recordSignupAcceptance();
        try {
          await registerTrustedDevice();
        } catch {
          /* Non-fatal: worst case this device gets asked for OTP on next login. */
        }
        setShowSuccess(true);
        toast('Welcome to Vireek!', 'success');
        setTimeout(() => navigate(consumePostAuthRedirect(), { replace: true }), 600);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign up failed. Please try again.';
      setAuthError(
        msg.toLowerCase().includes('already')
          ? 'An account with this email already exists. Try signing in instead.'
          : msg
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyOtp = useCallback(
    async (code: string): Promise<{ success: boolean; error?: string }> => {
      try {
        const { error } = await supabase.auth.verifyOtp({
          email: pendingEmail,
          token: code,
          type: 'email',
        });
        if (error) {
          const msg = error.message.toLowerCase();
          if (msg.includes('expired')) {
            return { success: false, error: 'This code has expired. Send a new one below.' };
          }
          return { success: false, error: "That code isn't right — try again." };
        }
        try {
          await registerTrustedDevice();
        } catch {
          /* Non-fatal: worst case this device gets asked for OTP on next login. */
        }
        toast('Welcome to Vireek!', 'success');
        return { success: true };
      } catch {
        return { success: false, error: 'Something went wrong verifying that code.' };
      }
    },
    [pendingEmail, toast]
  );

  const handleResendOtp = useCallback(async (): Promise<{ success: boolean; error?: string }> => {
    try {
      const { error } = await supabase.auth.resend({ type: 'signup', email: pendingEmail });
      if (error) return { success: false, error: error.message };
      return { success: true };
    } catch {
      return { success: false, error: "Couldn't resend the code. Try again shortly." };
    }
  }, [pendingEmail]);

  const handleOtpSuccess = useCallback(() => {
    // Send fresh signups through onboarding first (industry, team size,
    // hours, etc.) instead of dropping them straight on the dashboard —
    // the dashboard used to bounce them to /onboarding itself via a
    // useEffect once the profile loaded, which meant an extra render/
    // navigation hop right after auth state changed. Going there directly
    // removes that hop entirely.
    navigate(peekPostAuthPath() ? consumePostAuthRedirect() : import.meta.env.VITE_FIRST_CALL_FASTPATH === 'true' ? '/onboarding/first-call' : '/dashboard', { replace: true });
  }, [navigate]);

  const handleGoogleSignUp = async () => {
    setAuthError('');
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
          ? 'Google sign-up is not configured. Please use email and password.'
          : msg
      );
    }
  };

  return (
      <AuthShell formMark={false} side={<AuthShowcase variant="signup" />}>
      {/* Phone/tablet only; desktop shows the same mark in the side panel. */}
      <AuthBrandMark placement="form" motion="animated" />
      <AuthStepTransition stepKey={step}>
      {step === 'verify' ? (
        <div className="flex flex-col items-center text-center">
          <AuthIconBadge icon={<MailCheck size={22} />} />
          <h1 className="font-display text-3xl font-semibold leading-tight text-text-primary">Verify your email</h1>
          <p className="mx-auto mt-1.5 max-w-[320px] text-sm leading-relaxed text-text-secondary">
            We sent a 6-digit code and a confirmation link to{' '}
            <span className="font-semibold text-text-primary">{pendingEmail}</span>. Enter the
            code below — or open the link on this device and we&rsquo;ll sign you in
            automatically.
          </p>

          <div className="mt-8 w-full">
            <OtpEntry
              length={6}
              onVerify={handleVerifyOtp}
              onResend={handleResendOtp}
              externalSuccess={!!session}
              onSuccessSettled={handleOtpSuccess}
            />
          </div>

          <div className="mt-8">
            <AuthBackLink onClick={() => setStep('form')} label="Wrong email? Go back" />
          </div>
        </div>
      ) : (
        <>
      {/* Heading */}
      <div className="mb-8">
        <h1 className="font-display text-3xl font-semibold leading-tight text-text-primary">Create your account</h1>
        <p className="mt-1.5 text-sm text-text-secondary">
          Start your free trial — no credit card required. Set up in under two minutes.
        </p>
      </div>

      <GoogleButton onClick={handleGoogleSignUp} loading={googleLoading} disabled={submitting} label="Continue with Google" />
      <AuthDivider />

      {/* Banners */}
      <AnimatePresence>
        {authError && (
          <AuthBanner type="error" message={authError} onDismiss={() => setAuthError('')} />
        )}
        {showSuccess && (
          <AuthBanner
            type="success"
            message="Account created! Check your inbox for a verification link to continue."
          />
        )}
      </AnimatePresence>

      {/* Form */}
      <form onSubmit={handleSignUp} noValidate className="space-y-4">
        <AuthInput
          id="fullName"
          type="text"
          label="Full name"
          icon={<User size={18} />}
          autoComplete="name"
          autoFocus
          value={fullName}
          onChange={(e) => {
            setFullName(e.target.value);
            if (nameTouched) validateName();
          }}
          onBlur={handleNameBlur}
          placeholder="Jane Smith"
          error={nameError}
          touched={nameTouched}
          isValid={fullName.trim().length >= 2}
        />

        <AuthInput
          id="email"
          type="email"
          label="Email address"
          icon={<Mail size={18} />}
          autoComplete="email"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            if (emailTouched) validateEmail();
          }}
          onBlur={handleEmailBlur}
          placeholder="you@company.com"
          error={emailError}
          touched={emailTouched}
          isValid={EMAIL_REGEX.test(email.trim())}
        />

        {/* Password with strength meter */}
        <div>
          <AuthInput
            id="password"
            type="password"
            label="Password"
            icon={<Lock size={18} />}
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            onBlur={() => password && setPasswordTouched(true)}
            placeholder="Create a password"
            showPasswordToggle
            error={passwordTouched && !passwordMeetsPolicy ? 'Use at least 8 characters' : ''}
            touched={passwordTouched}
            isValid={passwordMeetsPolicy}
            aria-describedby="password-requirements"
          />
          {password.length > 0 && (
            <div className="mt-2 flex items-center gap-2">
              <div className="flex h-1.5 flex-1 gap-1">
                {[0, 1, 2].map((i) => (
                  <motion.span
                    key={i}
                    initial={false}
                    animate={{
                      backgroundColor:
                        i <= (strength === 'weak' ? 0 : strength === 'medium' ? 1 : 2)
                          ? 'rgb(var(--accent-primary))'
                          : 'rgb(var(--border-default))',
                    }}
                    className={`h-full flex-1 rounded-full transition-colors ${
                      i <= (strength === 'weak' ? 0 : strength === 'medium' ? 1 : 2)
                        ? STRENGTH_CONFIG[strength].bar
                        : 'bg-border'
                    }`}
                  />
                ))}
              </div>
              <span className={`text-xs font-medium ${STRENGTH_CONFIG[strength].text}`}>
                {STRENGTH_CONFIG[strength].label}
              </span>
            </div>
          )}
          <p id="password-requirements" className="mt-2 text-xs text-text-muted">
            At least 8 characters. A longer passphrase is stronger.
          </p>
        </div>

        {/* Terms checkbox */}
        <div>
          <label className="flex cursor-pointer items-start gap-2.5 text-sm leading-relaxed text-text-secondary select-none">
            <input
              type="checkbox"
              checked={agreeTerms}
              onChange={(e) => {
                setAgreeTerms(e.target.checked);
                setTermsError('');
              }}
              aria-invalid={!!termsError || undefined}
              aria-describedby={termsError ? 'terms-error' : undefined}
              className="focus-ring mt-0.5 h-4 w-4 shrink-0 rounded border-border accent-accent"
            />
            <span>
              I agree to the{' '}
              <Link
                to="/terms"
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-accent-text transition-colors hover:underline"
              >
                Terms of Service
              </Link>{' '}
              and{' '}
              <Link
                to="/privacy"
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-accent-text transition-colors hover:underline"
              >
                Privacy Policy
              </Link>
              .
            </span>
          </label>
          {termsError && (
            <p id="terms-error" role="alert" className="mt-1.5 text-xs text-danger">
              {termsError}
            </p>
          )}
        </div>

        <AuthSubmitButton
          loading={submitting}
          disabled={googleLoading}
          label="Create account"
          loadingLabel="Creating account…"
        />
      </form>

      {/* Footer */}
      <div className="mt-8 border-t border-border pt-6 text-center">
        <p className="text-sm text-text-secondary">
          Already have an account?{' '}
          <Link to="/login" className="font-semibold text-accent-text transition-colors hover:underline">
            Sign in
          </Link>
        </p>
      </div>

      <AuthLegalLine />
        </>
      )}
      </AuthStepTransition>
    </AuthShell>
  );
}
