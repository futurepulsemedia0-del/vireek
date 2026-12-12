import { Link } from 'react-router-dom';
import { SECURITY_SETTINGS_PATH } from '@/lib/mfaChallenge';

export function MfaBreakGlassBanner({ expiresAt }: { expiresAt: string | null }) {
  const until = expiresAt ? new Date(expiresAt) : null;
  const when = until && !Number.isNaN(until.getTime()) ? `until ${until.toLocaleString()}` : 'for a limited time';
  return (
    <div role="status" className="border-b border-border bg-bg-primary px-4 py-2 text-sm text-text-secondary">
      Two-factor enrolment is temporarily waived for your account {when}. The grant is audited.{' '}
      <Link to={SECURITY_SETTINGS_PATH} className="font-medium text-accent underline">
        Set it up now
      </Link>
    </div>
  );
}
