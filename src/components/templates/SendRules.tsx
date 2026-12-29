import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { loadQuietHours, previewByZone } from '@/lib/quietHoursApi';
import { supabase } from '@/lib/supabase';

type Loaded = Awaited<ReturnType<typeof loadQuietHours>>;

/** Read-only view of the send rules the server already enforces. Editing stays in Business Profile. */
export function SendRules() {
  const [data, setData] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setFailed(false);
    (async () => {
      try {
        const { data: ownerId, error } = await supabase.rpc('get_account_owner_id');
        if (error || typeof ownerId !== 'string') throw new Error('owner');
        const loaded = await loadQuietHours(ownerId);
        if (!cancelled) setData(loaded);
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const card = 'rounded-2xl border border-border bg-bg-secondary p-4';
  if (failed)
    return (
      <div className={card} role="alert">
        <p className="text-sm text-text-primary">We couldn't load your send rules.</p>
        <button type="button" onClick={() => setAttempt((n) => n + 1)} className="focus-ring mt-2 min-h-[40px] rounded-xl border border-border px-4 text-sm font-semibold text-text-primary">
          Try again
        </button>
      </div>
    );
  if (!data) return <p className="text-sm text-text-secondary" aria-live="polite">Loading send rules…</p>;

  const { settings, hasProfile } = data;
  const settingsLink = (
    <Link to="/dashboard/business-profile" className="focus-ring rounded font-semibold text-accent underline">
      Business Profile
    </Link>
  );
  if (!hasProfile)
    return <div className={`${card} text-sm text-text-secondary`}>No saved quiet-hours settings are visible to your account. Check {settingsLink}.</div>;

  return (
    <section aria-labelledby="rules-heading" className="grid gap-3 lg:grid-cols-2">
      <div className={card}>
        <h2 id="rules-heading" className="font-semibold text-text-primary">Quiet hours: {settings.enabled ? 'on' : 'off'}</h2>
        {settings.enabled && (
          <p className="mt-2 text-sm text-text-secondary">
            {settings.start} to {settings.end}, for {settings.channels.join(', ') || 'no channels'}. Business time zone: {settings.timezone}.
          </p>
        )}
        <p className="mt-2 text-sm text-text-secondary">Some transactional messages, such as payment links, are not held by quiet hours.</p>
        <p className="mt-2 text-sm text-text-secondary">Change these in {settingsLink}.</p>
      </div>
      <div className={card}>
        <h3 className="font-semibold text-text-primary">A marketing SMS right now</h3>
        <ul className="mt-2 divide-y divide-border">
          {previewByZone(settings, now).map((zone) => (
            <li key={zone.timezone} className="flex min-h-[40px] items-center justify-between gap-3 text-sm">
              <span className="text-text-primary">{zone.label}</span>
              <span className={zone.decision.allowed ? 'text-success' : 'text-warning'}>{zone.decision.allowed ? 'Would send' : 'Would be held'}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
