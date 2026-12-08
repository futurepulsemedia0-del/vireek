import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';
import { claimsNeedingAttention, type AttentionItem } from '@/lib/trust/claimGate';

const DESCRIBE: Record<AttentionItem['state'], (i: AttentionItem) => string> = {
  expired: (i) => `expired${i.daysLeft !== undefined ? ` ${Math.abs(i.daysLeft)} day(s) ago` : ''} — hidden from the public page`,
  expiring: (i) => `expires in ${i.daysLeft ?? 0} day(s)`,
  incomplete: (i) => `verified but incomplete (${i.reason.replace(/_/g, ' ')}) — hidden from the public page`,
  missing: () => 'no entry in the register — the page shows the in-progress wording',
};

/**
 * Staff-only banner on /trust and /security. Renders nothing for visitors, customers and while the role is unknown.
 * It is a convenience, not a security boundary: it only reads the public registry and the caller's own profile.
 */
export function ClaimsExpiryBanner({ now, windowDays = 30 }: { now?: Date; windowDays?: number }) {
  const { user } = useAuth();
  const [isStaff, setIsStaff] = useState(false);

  useEffect(() => {
    if (!user) {
      setIsStaff(false);
      return;
    }
    let cancelled = false;
    supabase
      .from('profiles')
      .select('is_staff')
      .eq('id', user.id)
      .maybeSingle()
      .then(({ data }) => {
        if (!cancelled) setIsStaff(Boolean(data?.is_staff));
      }, () => {
        if (!cancelled) setIsStaff(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  const items = useMemo(() => claimsNeedingAttention(now ?? new Date(), windowDays), [now, windowDays]);
  if (!isStaff || items.length === 0) return null;

  return (
    <div className="mx-auto max-w-6xl px-5 pb-2 sm:px-6">
      <div role="status" className="flex items-start gap-3 rounded-xl border border-warning/40 bg-warning-subtle px-4 py-3">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-warning" aria-hidden="true" />
        <div className="min-w-0 text-sm text-text-primary">
          <p className="font-semibold">Staff only: {items.length} trust claim(s) need attention</p>
          <ul className="mt-1 space-y-0.5 text-xs text-text-secondary">
            {items.map((i) => (
              <li key={i.id}>
                <code className="text-text-primary">{i.id}</code> — {DESCRIBE[i.state](i)}
                {i.owner ? ` (owner: ${i.owner})` : ''}
              </li>
            ))}
          </ul>
          <p className="mt-1 text-xs text-text-secondary">Edit src/lib/trust/claims.ts (evidence link, owner, reviewedOn, expiresOn) to renew or publish a claim.</p>
        </div>
      </div>
    </div>
  );
}
