import { useState, FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence } from 'framer-motion';
import { ThemeToggle } from '@/components/ThemeToggle';
import { supabase } from '@/lib/supabase';
import {
  AuthShell,
  AuthInput,
  AuthBanner,
  AuthSubmitButton,
  AuthLegalLine,
  AuthHead,
  AuthStep,
  AuthStack,
  AuthButton,
  AuthLinkButton,
  AuthBackLink,
  AuthLtr,
} from '@/components/auth/AuthParts';
import { appAuthOrigin } from '@/lib/appOrigin';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Where Supabase redirects the user after they click the link in the reset
 * email. This value must also be added to
 * Supabase Dashboard → Authentication → URL Configuration → Redirect URLs
 * or Supabase will silently reject the redirect.
 *
 * Falls back to VITE_SITE_URL so staging/preview deployments can point at
 * their own origin without editing this file — in production (no env var
 * set) it resolves to the literal production URL as required.
 */
const RESET_PASSWORD_REDIRECT_URL = `${appAuthOrigin(import.meta.env.VITE_SITE_URL ?? 'https://vireek.com')}/reset-password`;

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [emailTouched, setEmailTouched] = useState(false);
  const [emailError, setEmailError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [sent, setSent] = useState(false);

  const validateEmail = () => {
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
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setEmailTouched(true);
    setSubmitError('');

    if (!validateEmail()) return;
    // Belt-and-braces guard against double submission (button is already
    // disabled while submitting, but a fast double-click / double-Enter
    // could otherwise race two requests).
    if (submitting) return;

    setSubmitting(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: RESET_PASSWORD_REDIRECT_URL,
      });
      if (error) throw error;
      // Supabase does not reveal whether the email is registered (this
      // call "succeeds" either way to prevent account enumeration), so we
      // always show the same success state.
      setSent(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Something went wrong. Please try again.';
      const lower = msg.toLowerCase();
      if (lower.includes('rate') || lower.includes('too many') || lower.includes('security purposes')) {
        setSubmitError("You've requested too many reset emails. Please wait a few minutes and try again.");
      } else if (lower.includes('invalid')) {
        setSubmitError('Please enter a valid email address.');
      } else {
        setSubmitError(msg);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell variant="quiet" topEnd={<ThemeToggle />}>
      {sent ? (
        <AuthStep>
          <AuthHead
            badge="mail"
            title="Check your email"
            sub={
              <>
                Sent to <AuthLtr>{email.trim()}</AuthLtr>. The link works even if you open it on a different device or browser
                than the one you requested it from. It expires after a while, so use it soon.
              </>
            }
          />
          <AuthStack>
            <AuthButton pri to="/login">
              Back to sign in
            </AuthButton>
            <AuthLinkButton
              onClick={() => {
                setSent(false);
                setSubmitError('');
              }}
            >
              Didn’t get it? Try a different email
            </AuthLinkButton>
          </AuthStack>
        </AuthStep>
      ) : (
        <AuthStep>
          <AuthHead
            badge="key"
            title="Forgot your password?"
            sub="Enter the email address on your Vireek account and we’ll send you a link to reset your password."
          />

          <AnimatePresence>
            {submitError && <AuthBanner type="error" message={submitError} onDismiss={() => setSubmitError('')} />}
          </AnimatePresence>

          <form onSubmit={handleSubmit} noValidate className="vk-form">
            <AuthInput
              id="email"
              type="email"
              label="Email address"
              check
              autoComplete="email"
              autoFocus
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (emailTouched) validateEmail();
              }}
              onBlur={() => {
                setEmailTouched(true);
                validateEmail();
              }}
              placeholder="you@company.com"
              error={emailError}
              touched={emailTouched}
              isValid={EMAIL_REGEX.test(email.trim())}
            />
            <AuthSubmitButton loading={submitting} disabled={submitting} label="Send reset link" loadingLabel="Sending…" />
            <AuthBackLink to="/login" label="Back to sign in" />
          </form>
          <div className="vk-foot">
            <AuthLegalLine />
          </div>
        </AuthStep>
      )}
    </AuthShell>
  );
}
