import { FormEvent, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Input } from '@/components/ui/Input';

// Dedicated endpoint: report signups stay out of the support inbox.
// The host must also be listed in connect-src (vercel.json).
export const FORM_ENDPOINT = 'https://formspree.io/f/xrpgweza';
const TIMEOUT_MS = 10_000;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function EarlyAccessForm() {
  const [email, setEmail] = useState('');
  const [firstName, setFirstName] = useState('');
  const [trade, setTrade] = useState('');
  const [isDataPartner, setIsDataPartner] = useState(false);
  const [honeypot, setHoneypot] = useState('');
  const [status, setStatus] = useState<'idle' | 'loading' | 'success'>('idle');
  const [emailError, setEmailError] = useState('');
  const [sendError, setSendError] = useState('');
  // State updates are async; the ref blocks a second submit in the same tick.
  const sending = useRef(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (sending.current) return;
    const address = email.trim();
    if (!EMAIL_PATTERN.test(address)) {
      setEmailError('Please enter a valid email address.');
      return;
    }

    sending.current = true;
    setStatus('loading');
    setSendError('');
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const response = await fetch(FORM_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          email: address,
          firstName: firstName.trim(),
          trade: trade.trim(),
          isDataPartner,
          source: 'report-early-access',
          _gotcha: honeypot,
        }),
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(`Signup failed: ${response.status}`);
      setStatus('success');
    } catch {
      setStatus('idle');
      setSendError('We couldn’t sign you up. Check your connection and try again.');
    } finally {
      window.clearTimeout(timer);
      sending.current = false;
    }
  };

  if (status === 'success') {
    return (
      <p role="status" className="text-2xl font-semibold text-text-primary">
        You’re on the list. We’ll email you when the first edition publishes.
      </p>
    );
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-6">
      <div className="grid gap-6 sm:grid-cols-2">
        <Input label="First name (optional)" autoComplete="given-name" maxLength={80} value={firstName}
          onChange={(e) => setFirstName(e.target.value)} />
        <Input label="Trade (optional)" placeholder="HVAC, plumbing, roofing…" maxLength={80} value={trade}
          onChange={(e) => setTrade(e.target.value)} />
      </div>
      <Input label="Work email" type="email" autoComplete="email" required maxLength={254} value={email}
        error={emailError || undefined}
        onChange={(e) => {
          setEmail(e.target.value);
          setEmailError('');
        }} />
      <input type="text" name="_gotcha" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden"
        value={honeypot} onChange={(e) => setHoneypot(e.target.value)} />
      <Checkbox
        label="I run a home-service business or platform and want to contribute anonymized call data."
        checked={isDataPartner}
        onChange={(e) => setIsDataPartner(e.target.checked)}
      />
      {sendError && <p role="alert" className="text-sm text-danger">{sendError}</p>}
      <Button type="submit" size="lg" loading={status === 'loading'} className="self-start">
        Notify me
      </Button>
      <p className="text-sm text-text-muted">
        Unsubscribe anytime. See our <Link to="/privacy" className="focus-ring underline">privacy policy</Link>.
      </p>
    </form>
  );
}
