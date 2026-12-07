import { useEffect, useState } from 'react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/Skeleton';
import { listExecSponsors } from '@/lib/execSponsorApi';
import { reminderRows, sponsorStatus, statusText, type ExecSponsor } from '@/lib/execSponsor';

/** Quarterly executive-touchpoint reminders: sponsored accounts that are overdue or due within 14 days. Staff only. */
export function ExecSponsorRemindersPanel({ onOpen }: { onOpen: (accountId: string) => void }) {
  const [rows, setRows] = useState<ExecSponsor[] | null>(null);
  const [state, setState] = useState<'loading' | 'error' | 'ready'>('loading');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    setState('loading');
    void listExecSponsors().then((r) => {
      if (!alive) return;
      if (r.ok) {
        setRows(reminderRows(r.sponsors));
        setState('ready');
      } else {
        setState('error');
      }
    });
    return () => { alive = false; };
  }, [attempt]);

  if (state === 'loading') {
    return <Card className="space-y-2 p-4 hover:translate-y-0" aria-busy="true"><Skeleton className="h-4 w-48" /><Skeleton className="h-10 w-full" /></Card>;
  }
  if (state === 'error' || !rows) {
    return (
      <Card className="flex items-center justify-between gap-3 p-4 hover:translate-y-0">
        <p className="text-xs text-text-secondary">Executive touchpoint reminders couldn’t be loaded.</p>
        <Button type="button" size="sm" variant="secondary" onClick={() => setAttempt((n) => n + 1)}>Retry</Button>
      </Card>
    );
  }
  if (rows.length === 0) {
    return <Card className="p-4 hover:translate-y-0"><p className="text-xs text-text-secondary">No executive touchpoints are due.</p></Card>;
  }

  return (
    <Card className="space-y-3 p-4 hover:translate-y-0">
      <h3 className="text-sm font-semibold text-text-primary">Executive touchpoints due · {rows.length}</h3>
      <ul className="space-y-2">
        {rows.map((r) => {
          const st = sponsorStatus(r.nextDueAt);
          return (
            <li key={r.accountId}>
              <button type="button" onClick={() => onOpen(r.accountId)} className="focus-ring w-full rounded-xl border border-border bg-bg-secondary p-3 text-left">
                <span className="block truncate text-sm font-medium text-text-primary">{r.accountLabel}</span>
                <span className="block text-[11px] text-text-secondary">
                  {r.name} · {r.role} · <span className={st.status === 'overdue' ? 'font-medium text-danger' : 'font-medium text-warning'}>{statusText(st)}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
