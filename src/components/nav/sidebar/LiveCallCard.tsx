import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

function elapsed(since: string, now: number): string {
  const s = Math.max(0, Math.floor((now - Date.parse(since)) / 1000)) || 0;
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function LiveCallCard({ startedAt, rail, onNavigate }: { startedAt: string; rail?: boolean; onNavigate?: () => void }) {
  const { t } = useTranslation('dashboard');
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  const label = t('nav.live.title', { defaultValue: 'Live call' });
  return (
    <Link
      to="/dashboard/live-calls"
      onClick={onNavigate}
      aria-label={label}
      title={rail ? label : undefined}
      className={`focus-ring mb-2 flex min-h-10 items-center gap-2.5 rounded-lg border border-accent/30 bg-accent/10 text-[13px] font-medium text-text-primary transition-colors hover:bg-accent/15 ${rail ? 'justify-center' : 'px-2.5'}`}
    >
      <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-accent motion-safe:animate-pulse" />
      {!rail && (
        <>
          <span className="min-w-0 flex-1 truncate">{label}</span>
          <span aria-hidden="true" className="tabular-nums">{elapsed(startedAt, now)}</span>
        </>
      )}
    </Link>
  );
}
