import { useState, FormEvent } from 'react';
import { OtpEntry } from '@/components/auth/OtpEntry';
import { AuthBanner, AuthSubmitButton, AuthLinkButton } from '@/components/auth/AuthParts';
import { supabase } from '@/lib/supabase';
import { PASSWORD_MIN } from '@/lib/signupValidation';
import { authHomePath } from '@/lib/partnersHost';
import { registerTrustedDevice } from '@/lib/deviceTrust';
import { markSignupAcceptance, recordSignupAcceptance } from '@/lib/legalAcceptanceApi';
import { TurnstileWidget, turnstileEnabled } from '@/components/auth/TurnstileWidget';
import { takeCaptchaOptions } from '@/lib/captcha';
import { readPartnerReferralCode, readPartnerReferralClickedAt, clearPartnerReferralCode } from '@/lib/partnerPortal';
import { deepLinkFromSearch, readDeepLink, signupMetadata } from '@/lib/planOnboarding/intent';

interface EmailOtpFlowProps {
  mode: 'login' | 'signup';
  onCodeSent?: () => void;
  /** Signup only: the consent checkbox lives in the parent so it also covers Google. */
  agreed?: boolean;
  onMissingAgreement?: () => void;
}

export function EmailOtpFlow({ mode, onCodeSent, agreed = false, onMissingAgreement }: EmailOtpFlowProps) {
  const [email, setEmail] = useState('');
  const [sentTo, setSentTo] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const signup = mode === 'signup';

  const send = async (address: string): Promise<{ success: boolean; error?: string }> => {
    const captcha = takeCaptchaOptions();
    if (turnstileEnabled && !captcha.captchaToken) {
      return { success: false, error: 'Security check is still loading. Try again in a moment.' };
    }
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: address,
        options: {
          // Both pages may create the account: ownership is proven by the code, and /legal/accept
          // collects consent from anyone who did not tick the signup box.
          shouldCreateUser: true,
          ...captcha,
          emailRedirectTo: `${window.location.origin}${authHomePath()}`,
          data: signupMetadata(deepLinkFromSearch(window.location.search) ?? readDeepLink()),
        },
      });
      if (error) {
        return { success: false, error: error.status === 429 ? 'Please wait a minute before requesting another code.' : "Couldn't send the code. Try again." };
      }
      return { success: true };
    } catch {
      return { success: false, error: 'Network problem. Try again.' };
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const address = email.trim().toLowerCase();
    setError('');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) return setError('Please enter a valid email address.');
    if (signup && !agreed) return onMissingAgreement?.();
    if (signup) markSignupAcceptance();
    setBusy(true);
    const result = await send(address);
    setBusy(false);
    if (result.success) {
      onCodeSent?.();
      setSentTo(address);
    } else setError(result.error!);
  };

  const verify = async (code: string) => {
    const { data, error } = await supabase.auth.verifyOtp({ email: sentTo, token: code, type: 'email' });
    if (error) return { success: false, error: "That code is wrong or has expired." };
    registerTrustedDevice().catch(() => {});
    if (signup && data.user) void recordSignupAcceptance();
    if (data.user) {
      // The server ignores referrals for accounts that are not brand new.
      const ref = readPartnerReferralCode();
      if (ref) {
        void supabase
          .rpc('attribute_partner_referral', { p_code: ref, p_user_id: data.user.id, p_email: sentTo, p_clicked_at: readPartnerReferralClickedAt() })
          .then(() => clearPartnerReferralCode());
      }
    }
    return { success: true };
  };

  if (sentTo) {
    return (
      <div className="vk-form">
        <OtpEntry label="Verification code" idleHint={`Enter the 6-digit code sent to ${sentTo}`} onVerify={verify} onResend={() => send(sentTo)} />
        <TurnstileWidget />
        <AuthLinkButton onClick={() => setSentTo('')}>Use a different email</AuthLinkButton>
      </div>
    );
  }

  return (
    <form onSubmit={submit} noValidate className="vk-form">
      {error && <AuthBanner type="error" message={error} />}
      <label htmlFor="otp-email">Email address</label>
      <input
        id="otp-email" type="email" dir="ltr" autoFocus autoComplete={signup ? 'email' : 'username webauthn'}
        value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com"
        className="w-full rounded-xl border border-border bg-bg-primary px-4 py-3"
      />
      <TurnstileWidget />
      <AuthSubmitButton loading={busy} disabled={false} label="Email me a code" loadingLabel="Sending…" />
    </form>
  );
}

export function OptionalPassword() {
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const save = async () => {
    if (password.length < PASSWORD_MIN) return setMessage(`Use at least ${PASSWORD_MIN} characters.`);
    const { error } = await supabase.auth.updateUser({ password });
    setMessage(error ? error.message : 'Password saved.');
  };
  return (
    <div className="mt-4">
      <input type="password" autoComplete="new-password" aria-label="Password (optional)" placeholder="Password (optional)"
        value={password} onChange={(e) => setPassword(e.target.value)}
        className="w-full rounded-xl border border-border bg-bg-primary px-4 py-3" />
      <button type="button" onClick={save} className="mt-2 underline">Save password</button>
      <p role="status">{message}</p>
    </div>
  );
}
