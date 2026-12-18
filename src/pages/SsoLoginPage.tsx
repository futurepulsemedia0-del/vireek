import { useState } from 'react';
import { AuthShell, AuthHead, AuthStep, AuthInput, AuthSubmitButton, AuthBackLink } from '@/components/auth/AuthParts';
import { signInWithSsoDomain } from '@/lib/enterpriseSecurity';

export function SsoLoginPage() {
  const [domain, setDomain] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!domain.trim()) return;
    setLoading(true);
    setError('');
    try {
      const url = await signInWithSsoDomain(domain.trim().toLowerCase());
      window.location.href = url;
    } catch (err) {
      setError(err instanceof Error ? err.message : "We couldn't find an SSO connection for that domain.");
      setLoading(false);
    }
  };

  return (
    <AuthShell variant="sky">
      <AuthStep>
        <AuthHead badge="building" title="Sign in with company SSO" />
        <form onSubmit={handleSubmit} noValidate className="vk-form">
          <AuthInput
            id="domain"
            type="text"
            dir="ltr"
            label="Company domain"
            autoComplete="organization"
            value={domain}
            onChange={(e) => setDomain(e.target.value)}
            placeholder="yourcompany.com"
            error={error}
            touched={!!error}
          />
          <AuthSubmitButton loading={loading} disabled={false} label="Sign in with company SSO" loadingLabel="Signing in…" />
          <AuthBackLink to="/login" label="Back to regular sign in" />
        </form>
      </AuthStep>
    </AuthShell>
  );
}
