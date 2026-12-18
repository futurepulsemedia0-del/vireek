import { useState, FormEvent, useEffect, useCallback, useRef } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { AnimatePresence } from 'framer-motion';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { supabase } from '@/lib/supabase';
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
  AuthHead,
  AuthStep,
  AuthStack,
  AuthFoot,
  AuthButton,
  AuthLinkButton,
  AuthMore,
  AuthLtr,
} from '@/components/auth/AuthParts';
import { AuthIcon } from '@/components/auth/AuthIcon';
import { OtpEntry } from '@/components/auth/OtpEntry';
import { PlatformEndorsement } from '@/components/brand/PlatformEndorsement';
import { PasskeyButton, PhoneButton } from '@/components/auth/SocialAuthButtons';
import { toE164 } from '@/lib/homeowner/format';
import { requestPhoneSignInCode, verifyPhoneSignInCode, type PhoneDestination } from '@/lib/phoneAuth';
import { PasskeyError, isConditionalUiAvailable, isPasskeySupported, signInWithPasskey } from '@/lib/passkeys';
import { checkDeviceTrusted, registerTrustedDevice } from '@/lib/deviceTrust';
import { consumePostAuthRedirect } from '@/lib/inviteRedirect';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Password reset now lives entirely on the dedicated /forgot-password and
// /reset-password pages — see those files for that flow. This page keeps
// only the steps that are genuinely part of signing in: post-signup email
// confirmation, and the new-device OTP step-up below.
type LoginStep = 'signin' | 'confirm-email' | 'device-otp' | 'magic-link-sent' | 'phone-entry' | 'phone-otp';

export function LoginPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { session, loading } = useAuth();
  const { toast } = useToast();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [emailTouched, setEmailTouched] = useState(false);
  const [emailError, setEmailError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [passwordError, setPasswordError] = useState('');
  const [googleLoading, setGoogleLoading] = useState(false);
  const [authError, setAuthError] = useState('');
  const [showSuccess, setShowSuccess] = useState(false);
  const [passwordResetBanner, setPasswordResetBanner] = useState(false);

  const [step, setStep] = useState<LoginStep>('signin');
  const [pendingEmail, setPendingEmail] = useState('');
  const [deviceChecking, setDeviceChecking] = useState(false);
  const [signInMode, setSignInMode] = useState<'password' | 'magic-link'>('password');
  const [magicLinkSending, setMagicLinkSending] = useState(false);
  const [phoneInput, setPhoneInput] = useState('');
  const [phoneE164, setPhoneE164] = useState('');
  const [phoneError, setPhoneError] = useState('');
  const [phoneNoAccount, setPhoneNoAccount] = useState(false);
  const [phoneSending, setPhoneSending] = useState(false);
  const phoneDestinationRef = useRef<PhoneDestination>('business');
  const [passkeyLoading, setPasskeyLoading] = useState(false);
  const [conditionalNonce, setConditionalNonce] = useState(0);
  const conditionalAbortRef = useRef<AbortController | null>(null);
  const passkeysAvailable = isPasskeySupported();
  // Only auto-redirect on an existing session while on the plain sign-in
  // step (the confirm-email / device-otp steps handle their own
  // navigation once their success animation settles).
  useEffect(() => {
    if (!loading && session && (step === 'signin' || step === 'magic-link-sent')) {
      // Clicking a magic link is itself proof of email possession — the
      // same bar the 6-digit device-otp step exists to clear — so treat
      // this browser as trusted going forward instead of showing an OTP
      // screen the user never asked for.
      registerTrustedDevice().catch(() => {});
      navigate(consumePostAuthRedirect(), { replace: true });
    }
  }, [session, loading, step, navigate]);
  // Passkey autofill (conditional UI): browser offers passkeys in the email field.
  useEffect(() => {
    if (loading || session || step !== 'signin') return;
    const controller = new AbortController();
    conditionalAbortRef.current = controller;
    (async () => {
      if (!(await isConditionalUiAvailable()) || controller.signal.aborted) return;
      for (let attempt = 0; attempt < 3 && !controller.signal.aborted; attempt++) {
        try {
          await signInWithPasskey({ mediation: 'conditional', signal: controller.signal });
          setShowSuccess(true);
          return;
        } catch (err) {
          if (!(err instanceof PasskeyError && err.kind === 'expired')) return;
        }
      }
    })();
    return () => controller.abort();
  }, [loading, session, step, conditionalNonce]);
  // Show a one-time confirmation banner after a successful password reset
  // on /reset-password, then scrub the query param so it doesn't persist
  // across refreshes or get shared if the URL is copied.
  useEffect(() => {
    if (searchParams.get('reset') === 'success') {
      setPasswordResetBanner(true);
      const next = new URLSearchParams(searchParams);
      next.delete('reset');
      setSearchParams(next, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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

  const handleEmailBlur = () => {
    if (!email.trim()) return; // no error for a field the user never filled
    setEmailTouched(true);
    validateEmail();
  };

  const handleSignIn = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError('');

    setEmailTouched(true);
    const emailOk = validateEmail();
    const passwordProblem = !password ? 'Enter your password' : password.length < 6 ? 'Password must be at least 6 characters' : '';
    setPasswordError(passwordProblem);
    if (!emailOk || passwordProblem) return;

    setSubmitting(true);
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (error) throw error;

      // Password checked out. Before handing over a real session, make sure
      // this browser has already completed a full verification before —
      // otherwise step up to an OTP challenge and don't let the password
      // alone be enough on a device we've never seen.
      setDeviceChecking(true);
      const trusted = await checkDeviceTrusted();
      setDeviceChecking(false);

      if (trusted) {
        setShowSuccess(true);
        toast('Welcome back to Vireek!', 'success');
        setTimeout(() => navigate(consumePostAuthRedirect(), { replace: true }), 600);
        return;
      }

      // Unrecognized device: drop the session we just got from the password
      // check and require a fresh 6-digit code before granting one back.
      await supabase.auth.signOut();
      setPendingEmail(email.trim());
      const { error: otpError } = await supabase.auth.signInWithOtp({
        email: email.trim(),
        options: { shouldCreateUser: false },
      });
      if (otpError) {
        setAuthError('Could not send a verification code. Please try again.');
        return;
      }
      setStep('device-otp');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign in failed. Please try again.';
      const lower = msg.toLowerCase();
      window.dispatchEvent(new CustomEvent('vireek:auth-issue', { detail: { message: msg } }));

      if (lower.includes('confirm')) {
        // Account exists but the email hasn't been verified yet — send a
        // fresh code and drop them straight into the same OTP screen used
        // right after signup, instead of a dead-end error.
        setPendingEmail(email.trim());
        setStep('confirm-email');
        try {
          await supabase.auth.resend({ type: 'signup', email: email.trim() });
        } catch {
          /* the OTP screen's own "resend" button covers this if it fails */
        }
        setSubmitting(false);
        return;
      }

      setAuthError(lower.includes('invalid') ? 'Invalid email or password. Please try again.' : msg);
    } finally {
      setSubmitting(false);
    }
  };
        const handleMagicLinkRequest = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setEmailTouched(true);
    if (!validateEmail()) return;

    setMagicLinkSending(true);
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: email.trim(),
        options: {
          shouldCreateUser: false,
          emailRedirectTo: `${window.location.origin}/dashboard`,
        },
      });
      if (error) throw error;
      setPendingEmail(email.trim());
      setStep('magic-link-sent');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not send a magic link. Please try again.';
      setAuthError(msg.toLowerCase().includes('not found') ? 'No account found with that email.' : msg);
    } finally {
      setMagicLinkSending(false);
    }
  };

  const handleResendMagicLink = useCallback(async (): Promise<{ success: boolean; error?: string }> => {
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: pendingEmail,
        options: { shouldCreateUser: false, emailRedirectTo: `${window.location.origin}/dashboard` },
      });
      if (error) return { success: false, error: error.message };
      return { success: true };
    } catch {
      return { success: false, error: "Couldn't resend the link. Try again shortly." };
    }
  }, [pendingEmail]);

  const handlePasskeySignIn = async () => {
    setAuthError('');
    conditionalAbortRef.current?.abort();
    setPasskeyLoading(true);
    try {
      await signInWithPasskey();
      setShowSuccess(true);
    } catch (err) {
      if (!(err instanceof PasskeyError)) {
        setAuthError('Passkey sign-in failed. Please try again.');
      } else if (err.kind !== 'cancelled') {
        setAuthError(err.message);
      }
    } finally {
      setPasskeyLoading(false);
      setConditionalNonce((n) => n + 1);
    }
  };

  // ---- Phone sign-in (SMS code) ----
  // Existing accounts only. Phone-only accounts are homeowners (Vireek Home),
  // so after a verified code they continue to /home instead of /dashboard.
  const handlePhoneSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (phoneSending) return;
    setAuthError('');
    setPhoneNoAccount(false);
    const phone = toE164(phoneInput);
    if (!phone) {
      setPhoneError('Enter a valid mobile number, like (555) 123-4567, or add your country code, like +44 7700 900123.');
      return;
    }
    setPhoneError('');
    setPhoneSending(true);
    const result = await requestPhoneSignInCode(phone);
    setPhoneSending(false);
    if (!result.ok) {
      setPhoneError(result.message);
      setPhoneNoAccount(result.reason === 'no_account');
      return;
    }
    setPhoneE164(phone);
    setStep('phone-otp');
  };

  const handleVerifyPhoneOtp = useCallback(
    async (code: string): Promise<{ success: boolean; error?: string }> => {
      const result = await verifyPhoneSignInCode(phoneE164, code);
      if (!result.ok) return { success: false, error: result.message };
      phoneDestinationRef.current = result.destination;
      toast('Signed in — welcome back!', 'success');
      return { success: true };
    },
    [phoneE164, toast]
  );

  const handleResendPhoneOtp = useCallback(async (): Promise<{ success: boolean; error?: string }> => {
    const result = await requestPhoneSignInCode(phoneE164);
    return result.ok ? { success: true } : { success: false, error: result.message };
  }, [phoneE164]);
  const handleGoogleSignIn = async () => {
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
      const msg = err instanceof Error ? err.message : 'Google sign-in failed.';
      setAuthError(
        msg.toLowerCase().includes('provider') || msg.toLowerCase().includes('not')
          ? 'Google sign-in is not configured. Please use email and password.'
          : msg
      );
    }
  };

  // ---- Confirm-email OTP (post-signup, unconfirmed login attempt) ----
  // Unrelated to password reset — kept exactly as before.

  const handleVerifyConfirmOtp = useCallback(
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
          /* Non-fatal: worst case this device gets asked for OTP again next time. */
        }
        toast('Email verified — welcome back!', 'success');
        return { success: true };
      } catch {
        return { success: false, error: 'Something went wrong verifying that code.' };
      }
    },
    [pendingEmail, toast]
  );

  const handleResendConfirmOtp = useCallback(async (): Promise<{ success: boolean; error?: string }> => {
    try {
      const { error } = await supabase.auth.resend({ type: 'signup', email: pendingEmail });
      if (error) return { success: false, error: error.message };
      return { success: true };
    } catch {
      return { success: false, error: "Couldn't resend the code. Try again shortly." };
    }
  }, [pendingEmail]);

  // ---- New-device OTP step-up (password already verified, device unknown) ----
  // Unrelated to password reset — kept exactly as before.

  const handleVerifyDeviceOtp = useCallback(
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
        // Only now, after a real second factor succeeded, remember this
        // browser so future logins can skip this step.
        try {
          await registerTrustedDevice();
        } catch {
          /* Non-fatal: worst case this device gets asked for OTP again next time. */
        }
        toast('Device verified — welcome back!', 'success');
        return { success: true };
      } catch {
        return { success: false, error: 'Something went wrong verifying that code.' };
      }
    },
    [pendingEmail, toast]
  );

  const handleResendDeviceOtp = useCallback(async (): Promise<{ success: boolean; error?: string }> => {
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: pendingEmail,
        options: { shouldCreateUser: false },
      });
      if (error) return { success: false, error: error.message };
      return { success: true };
    } catch {
      return { success: false, error: "Couldn't resend the code. Try again shortly." };
    }
  }, [pendingEmail]);

  const backToSignIn = () => {
    setStep('signin');
    setAuthError('');
    setDeviceChecking(false);
    setPhoneError('');
    setPhoneNoAccount(false);
  };

  const isMagic = signInMode === 'magic-link';

  return (
    <AuthShell variant="sky" loop={step === 'signin'}>
      <AuthStepTransition stepKey={step}>
        {step === 'confirm-email' ? (
          <AuthStep>
            <AuthHead
              badge="mail"
              title="Verify your email"
              sub={
                <>
                  Your account needs one more step. We sent a 6-digit code and a confirmation link to{' '}
                  <AuthLtr>{pendingEmail}</AuthLtr>.
                </>
              }
            />
            <OtpEntry
              length={6}
              onVerify={handleVerifyConfirmOtp}
              onResend={handleResendConfirmOtp}
              externalSuccess={!!session}
              onSuccessSettled={() => navigate(consumePostAuthRedirect(), { replace: true })}
            >
              <AuthBackLink onClick={backToSignIn} label="Back to sign in" />
            </OtpEntry>
          </AuthStep>
        ) : step === 'magic-link-sent' ? (
          <AuthStep>
            <AuthHead
              badge="link"
              title="Check your email"
              sub={
                <>
                  We sent a sign-in link to <AuthLtr>{pendingEmail}</AuthLtr>. Open it on this device to finish signing in — no
                  password needed.
                </>
              }
            />
            <AuthStack>
              <AuthButton
                pri
                onClick={async () => {
                  const result = await handleResendMagicLink();
                  toast(
                    result.success ? 'Link resent — check your inbox.' : (result.error ?? 'Could not resend.'),
                    result.success ? 'success' : 'error'
                  );
                }}
              >
                Resend link
              </AuthButton>
              <AuthBackLink onClick={backToSignIn} label="Back to sign in" />
            </AuthStack>
          </AuthStep>
        ) : step === 'phone-entry' ? (
          <AuthStep>
            <AuthHead
              badge="phone"
              title="Sign in with your phone"
              sub="Enter the mobile number on your account. We’ll text you a 6-digit code."
            />
            {phoneNoAccount && (
              <AuthBanner
                type="info"
                message={
                  <>
                    Homeowner? <Link to="/home/sign-in">Continue with Vireek Home</Link>. Business owner?{' '}
                    <Link to="/signup">Create an account</Link>.
                  </>
                }
              />
            )}
            <form onSubmit={handlePhoneSubmit} noValidate className="vk-form">
              <AuthInput
                id="phone"
                type="tel"
                label="Mobile number"
                autoComplete="tel"
                autoFocus
                value={phoneInput}
                onChange={(e) => {
                  setPhoneInput(e.target.value);
                  if (phoneError) setPhoneError('');
                  setPhoneNoAccount(false);
                }}
                placeholder="(555) 123-4567"
                error={phoneError}
                touched={phoneError !== ''}
                isValid={toE164(phoneInput) !== null}
              />
              <AuthSubmitButton
                loading={phoneSending}
                disabled={toE164(phoneInput) === null}
                label="Send code"
                loadingLabel="Sending code…"
              />
              <p className="vk-help" style={{ textAlign: 'center' }}>
                Message and data rates may apply.
              </p>
              <AuthBackLink onClick={backToSignIn} label="Back to sign in" />
            </form>
          </AuthStep>
        ) : step === 'phone-otp' ? (
          <AuthStep>
            <AuthHead
              badge="phone"
              title="Check your phone"
              sub={
                <>
                  We texted a 6-digit code to <AuthLtr>{phoneE164}</AuthLtr>.
                </>
              }
            />
            <OtpEntry
              length={6}
              onVerify={handleVerifyPhoneOtp}
              onResend={handleResendPhoneOtp}
              onSuccessSettled={() =>
                navigate(phoneDestinationRef.current === 'home' ? '/home' : consumePostAuthRedirect(), { replace: true })
              }
            >
              <AuthBackLink
                onClick={() => {
                  setStep('phone-entry');
                  setPhoneError('');
                }}
                label="Wrong number? Go back"
              />
            </OtpEntry>
          </AuthStep>
        ) : step === 'device-otp' ? (
          <AuthStep>
            <AuthHead
              badge="device"
              title="New device detected"
              sub={
                <>
                  We don’t recognize this browser. Enter the 6-digit code we sent to <AuthLtr>{pendingEmail}</AuthLtr> to finish
                  signing in.
                </>
              }
            />
            <OtpEntry
              length={6}
              onVerify={handleVerifyDeviceOtp}
              onResend={handleResendDeviceOtp}
              onSuccessSettled={() => navigate(consumePostAuthRedirect(), { replace: true })}
            >
              <AuthBackLink onClick={backToSignIn} label="Back to sign in" />
            </OtpEntry>
          </AuthStep>
        ) : (
          <>
            <AuthHead title="Welcome back" sub="Sign in to your Vireek account to manage calls, leads, and bookings." />

            {/* Banners */}
            <AnimatePresence>
              {passwordResetBanner && (
                <AuthBanner
                  type="success"
                  message="Password updated successfully. Sign in with your new password."
                  onDismiss={() => setPasswordResetBanner(false)}
                />
              )}
              {authError && <AuthBanner type="error" message={authError} onDismiss={() => setAuthError('')} />}
              {showSuccess && <AuthBanner type="success" message="Signed in successfully! Redirecting…" />}
            </AnimatePresence>

            <div className="vk-form">
              <GoogleButton
                onClick={handleGoogleSignIn}
                loading={googleLoading}
                disabled={submitting || passkeyLoading}
                label="Continue with Google"
              />
              <AuthDivider />

              <form onSubmit={signInMode === 'password' ? handleSignIn : handleMagicLinkRequest} noValidate className="vk-form">
                <AuthInput
                  id="email"
                  type="email"
                  label="Email address"
                  check
                  autoComplete={passkeysAvailable ? 'username webauthn' : 'email'}
                  autoFocus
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

                {!isMagic && (
                  <>
                    <AuthInput
                      id="password"
                      type="password"
                      label="Password"
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        setPasswordError('');
                      }}
                      error={passwordError}
                      touched={!!passwordError}
                      placeholder="Enter your password"
                      showPasswordToggle
                    />

                    {/* Remember + forgot */}
                    <div className="vk-row" style={{ marginBlock: '-8px' }}>
                      <label className="vk-check">
                        <input type="checkbox" checked={rememberMe} onChange={(e) => setRememberMe(e.target.checked)} />
                        Remember me
                      </label>
                      <AuthLinkButton to="/forgot-password">Forgot password?</AuthLinkButton>
                    </div>
                  </>
                )}

                <AuthSubmitButton
                  loading={isMagic ? magicLinkSending : submitting}
                  disabled={googleLoading}
                  label={isMagic ? 'Send Magic Link' : 'Sign In'}
                  loadingLabel={isMagic ? 'Sending link…' : deviceChecking ? 'Checking device…' : 'Signing in…'}
                />

                {isMagic && (
                  <AuthLinkButton
                    onClick={() => {
                      setSignInMode('password');
                      setAuthError('');
                    }}
                  >
                    Sign in with a password instead
                  </AuthLinkButton>
                )}
              </form>

              <AuthMore summary="Other ways to sign in">
                {passkeysAvailable && (
                  <PasskeyButton
                    onClick={handlePasskeySignIn}
                    loading={passkeyLoading}
                    disabled={submitting || googleLoading}
                    label="Sign in with a passkey"
                  />
                )}
                <PhoneButton
                  onClick={() => {
                    setAuthError('');
                    setStep('phone-entry');
                  }}
                  disabled={submitting || passkeyLoading || googleLoading}
                  label="Sign in with phone"
                />
                {!isMagic && (
                  <AuthButton
                    icon={<AuthIcon name="link" />}
                    onClick={() => {
                      setSignInMode('magic-link');
                      setAuthError('');
                    }}
                  >
                    Sign in with a magic link instead
                  </AuthButton>
                )}
                <AuthButton to="/sso-login" icon={<AuthIcon name="building" />}>
                  Sign in with company SSO
                </AuthButton>
              </AuthMore>
            </div>

            <AuthFoot>
              <p>
                Don’t have an account? <AuthLinkButton to="/signup">Create account</AuthLinkButton>
              </p>
              <AuthLegalLine />
              <div className="vk-endorse">
                <PlatformEndorsement />
              </div>
            </AuthFoot>
          </>
        )}
      </AuthStepTransition>
    </AuthShell>
  );
}
