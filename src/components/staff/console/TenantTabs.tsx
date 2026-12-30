import { useCallback } from 'react';
import { Link } from 'react-router-dom';
import { fetchAccountDetail, type StaffAccount } from '@/lib/staffCustomers';
import { supabase } from '@/lib/supabase';
import { ticketRef, type Ticket } from '@/lib/supportTickets';
import { toConsoleAwarePath } from './paths';
import { buildTimeline } from './timeline';
import { Loaded, useLoad } from './useLoad';
import { useConsoleStrings } from './strings';

export function HealthTab({ account }: { account: StaffAccount }) {
  const s = useConsoleStrings();
  const detail = useLoad(useCallback(() => fetchAccountDetail(account.id), [account.id]));
  return (
    <div className="space-y-5">
      <p className="text-5xl font-semibold tabular-nums">{account.health.score}</p>
      <ul className="divide-y divide-border">
        {account.health.factors.map((f) => (
          <li key={f.key} className="py-2 text-sm">
            <div className="flex items-center justify-between gap-3">
              <span>{f.label}</span>
              <span className="ms-auto tabular-nums text-text-secondary">{f.points}/{f.max}</span>
              <span className="h-1.5 w-24 overflow-hidden rounded-full bg-bg-tertiary" aria-hidden>
                <span className="block h-full bg-accent" style={{ width: `${(f.points / f.max) * 100}%` }} />
              </span>
            </div>
            <p className="text-xs text-text-secondary">{f.detail}</p>
          </li>
        ))}
      </ul>
      <section>
        <h3 className="text-sm font-semibold">{s.timeline}</h3>
        <p className="mb-2 text-xs text-text-secondary">{s.timelineNote}</p>
        <Loaded result={detail}>
          {(d) => {
            const events = buildTimeline(d);
            if (!events.length) return <p className="text-sm text-text-secondary">{s.quiet}</p>;
            return (
              <ol className="space-y-3 border-s-2 border-border ps-3">
                {events.map((e) => (
                  <li key={e.id} className="text-sm">
                    <time className="block text-xs text-text-secondary" dateTime={new Date(e.at).toISOString()}>{new Date(e.at).toLocaleString()}</time>
                    <span className={e.kind === 'emergency' ? 'font-semibold text-danger' : undefined}>
                      {e.kind === 'emergency' ? `${s.emergency}: ` : e.kind === 'call' ? `${s.call}: ` : ''}
                      <bdi>{e.text}</bdi>
                    </span>
                  </li>
                ))}
              </ol>
            );
          }}
        </Loaded>
        <p className="mt-3 text-xs text-text-secondary">{s.ai}</p>
      </section>
    </div>
  );
}

export function BillingTab({ account }: { account: StaffAccount }) {
  const s = useConsoleStrings();
  const { signals } = account;
  const rows: [string, string][] = [
    [s.plan, account.plan],
    [s.subscription, account.subscriptionStatus.replace(/_/g, ' ')],
    [s.dunning, String(signals.dunningStage)],
    [s.minutes, `${Math.round(signals.minutesUsed)} / ${signals.minutesIncluded}`],
  ];
  return (
    <dl className="divide-y divide-border text-sm">
      {rows.map(([k, v]) => (
        <div key={k} className="flex justify-between gap-3 py-2"><dt className="text-text-secondary">{k}</dt><dd className="font-medium capitalize">{v}</dd></div>
      ))}
    </dl>
  );
}

export function CasesTab({ accountId }: { accountId: string }) {
  const s = useConsoleStrings();
  const tickets = useLoad(
    useCallback(async () => {
      // RLS: only Vireek staff can read other accounts' conversations.
      const { data, error } = await supabase
        .from('support_conversations')
        .select('id, ticket_number, subject, status, created_at')
        .eq('kind', 'ticket')
        .eq('account_owner_id', accountId)
        .order('last_message_at', { ascending: false })
        .limit(50);
      if (error) throw error;
      return (data ?? []) as Pick<Ticket, 'id' | 'ticket_number' | 'subject' | 'status' | 'created_at'>[];
    }, [accountId]),
  );
  return (
    <div className="space-y-3">
      <Loaded result={tickets}>
        {(rows) =>
          rows.length === 0 ? <p className="text-sm text-text-secondary">{s.noCases}</p> : (
            <ul className="divide-y divide-border text-sm">
              {rows.map((t) => (
                <li key={t.id} className="flex justify-between gap-3 py-2">
                  <span className="min-w-0 truncate"><b dir="ltr">{ticketRef(t.ticket_number)}</b> <bdi>{t.subject ?? '—'}</bdi></span>
                  <span className="shrink-0 capitalize text-text-secondary">{t.status}</span>
                </li>
              ))}
            </ul>
          )
        }
      </Loaded>
      <Link className="focus-ring rounded-control text-sm font-semibold text-accent underline" to={toConsoleAwarePath('/staff/support-inbox')}>{s.openInbox}</Link>
    </div>
  );
}
