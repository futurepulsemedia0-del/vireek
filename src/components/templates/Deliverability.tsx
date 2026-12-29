import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

interface Stats {
  sent: number;
  delivered: number;
  bounced: number;
  suppressed: { bounce: number; complaint: number; unsubscribe: number };
}

const DAYS = 30;

async function loadStats(): Promise<Stats> {
  const since = new Date(Date.now() - DAYS * 86_400_000).toISOString();
  // Head-only exact counts: no addresses leave the database, and no row limit truncates the totals.
  const recipients = () => supabase.from('email_campaign_recipients').select('id', { count: 'exact', head: true }).gte('sent_at', since);
  const suppressed = (reason: string) => supabase.from('email_suppressions').select('id', { count: 'exact', head: true }).eq('reason', reason);
  const results = await Promise.all([
    recipients(),
    recipients().not('delivered_at', 'is', null),
    recipients().not('bounced_at', 'is', null),
    suppressed('bounce'),
    suppressed('complaint'),
    suppressed('unsubscribe'),
  ]);
  if (results.some((r) => r.error || r.count === null)) throw new Error('count failed');
  const [sent, delivered, bounced, bounce, complaint, unsubscribe] = results.map((r) => r.count as number);
  return { sent, delivered, bounced, suppressed: { bounce, complaint, unsubscribe } };
}

const share = (part: number, total: number) => (total ? `${((part / total) * 100).toFixed(1)}%` : '—');

export function Deliverability() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setFailed(false);
    loadStats()
      .then((s) => !cancelled && setStats(s))
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  if (failed)
    return (
      <div role="alert" className="rounded-2xl border border-border bg-bg-secondary p-4">
        <p className="text-sm text-text-primary">We couldn't load delivery results.</p>
        <button type="button" onClick={() => setAttempt((n) => n + 1)} className="focus-ring mt-2 min-h-[40px] rounded-xl border border-border px-4 text-sm font-semibold text-text-primary">
          Try again
        </button>
      </div>
    );
  if (!stats) return <p aria-live="polite" className="text-sm text-text-secondary">Loading delivery results…</p>;

  const tiles = [
    { label: 'Emails sent', value: String(stats.sent), note: `Last ${DAYS} days` },
    { label: 'Delivery confirmed', value: share(stats.delivered, stats.sent), note: `${stats.delivered} emails` },
    { label: 'Bounced or marked as spam', value: share(stats.bounced, stats.sent), note: `${stats.bounced} emails` },
  ];

  return (
    <section aria-labelledby="delivery-heading">
      <h2 id="delivery-heading" className="text-lg font-bold text-text-primary">Email campaign delivery</h2>
      <p className="mb-4 mt-1 max-w-3xl text-sm text-text-secondary">
        Covers campaign emails only. Delivery status for text messages isn't recorded yet.
      </p>
      <dl className="grid gap-3 sm:grid-cols-3">
        {tiles.map((t) => (
          <div key={t.label} className="rounded-2xl border border-border bg-bg-secondary p-4">
            <dt className="text-sm text-text-secondary">{t.label}</dt>
            <dd className="mt-1 text-2xl font-bold text-text-primary">{t.value}</dd>
            <dd className="text-xs text-text-secondary">{t.note}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-4 text-sm text-text-secondary">
        Blocked addresses (all time): {stats.suppressed.bounce} bounced, {stats.suppressed.complaint} spam complaints, {stats.suppressed.unsubscribe} unsubscribed.
      </p>
    </section>
  );
}
