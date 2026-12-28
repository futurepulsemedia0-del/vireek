import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

interface Counts {
  active: number;
  emailBlocked: number;
  phoneBlocked: number;
  truncated: boolean;
}

const LIMIT = 1000;

/** Same rule as the server's normalizePhone. */
const e164 = (phone: string) => {
  const d = phone.replace(/\D/g, '');
  if (d.length === 10) return `+1${d}`;
  if (d.length === 11 && d.startsWith('1')) return `+${d}`;
  return phone.startsWith('+') ? phone : `+${d}`;
};

async function countBlocked(table: string, column: string, values: string[]): Promise<number> {
  const found = new Set<string>();
  for (let i = 0; i < values.length; i += 100) {
    const { data, error } = await supabase.from(table).select(column).in(column, values.slice(i, i + 100));
    if (error) throw error;
    for (const row of (data ?? []) as unknown as Record<string, string>[]) found.add(row[column]);
  }
  return values.filter((v) => found.has(v)).length;
}

async function load(campaignId: string): Promise<Counts> {
  const { data, error } = await supabase
    .from('marketing_campaign_enrollments')
    .select('contact_email, contact_phone')
    .eq('campaign_id', campaignId)
    .eq('status', 'active')
    .limit(LIMIT);
  if (error) throw error;
  const rows = (data ?? []) as { contact_email: string | null; contact_phone: string | null }[];
  const emails = rows.flatMap((r) => (r.contact_email ? [r.contact_email.trim().toLowerCase()] : []));
  const phones = rows.flatMap((r) => (r.contact_phone ? [e164(r.contact_phone)] : []));
  const [emailBlocked, phoneBlocked] = await Promise.all([
    countBlocked('email_suppressions', 'email', emails),
    countBlocked('dnc_suppressions', 'phone_number', phones),
  ]);
  return { active: rows.length, emailBlocked, phoneBlocked, truncated: rows.length === LIMIT };
}

export function AudiencePrecheck({ campaignId }: { campaignId: string }) {
  const [counts, setCounts] = useState<Counts | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setCounts(null);
    setFailed(false);
    load(campaignId).then(
      (c) => !cancelled && setCounts(c),
      () => !cancelled && setFailed(true),
    );
    return () => {
      cancelled = true;
    };
  }, [campaignId]);

  return (
    <section className="rounded-2xl border border-border bg-bg-secondary p-5" aria-label="Before you send">
      <h2 className="text-base font-semibold text-text-primary">Before you send</h2>
      {failed && <p role="alert" className="mt-2 text-sm text-warning">Couldn’t check the block lists.</p>}
      {!failed && !counts && <p role="status" className="mt-2 text-sm text-text-secondary">Checking…</p>}
      {counts && (
        <>
          <dl className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-3">
            {[
              ['Active recipients', counts.active],
              ['Email on suppression list', counts.emailBlocked],
              ['Phone on do-not-contact list', counts.phoneBlocked],
            ].map(([label, value]) => (
              <div key={label}>
                <dt className="text-xs text-text-secondary">{label}</dt>
                <dd className="mt-1 text-xl font-semibold tabular-nums text-text-primary">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-xs text-text-secondary">
            Counts include only the list entries your role can see. Quiet hours are applied when each message is sent.
            {counts.truncated ? ' Only the first 1,000 recipients were checked.' : ''}
          </p>
        </>
      )}
    </section>
  );
}
