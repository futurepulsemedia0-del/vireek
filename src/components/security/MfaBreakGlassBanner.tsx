import { Link } from 'react-router-dom';
import { SECURITY_SETTINGS_PATH } from '@/lib/mfaChallenge';

export function MfaBreakGlassBanner({ expiresAt }: { expiresAt: string | null }) {
  const parsed = expiresAt ? new Date(expiresAt) : null;
  const until =
    parsed && !Number.isNaN(parsed.getTime())
      ? parsed.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
      : null;

  return (
    <div role="alert" className="border-b border-border bg-bg-primary px-4 py-2 text-sm text-text-secondary">
      Temporary emergency access is active{until ? ` until ${until}` : ''}. Two-factor authentication is bypassed
      for this session.{' '}
      <Link to={SECURITY_SETTINGS_PATH} className="font-medium text-accent underline">
        Set up two-factor now
      </Link>
    </div>
  );
}
