import { AlertTriangle, CheckCircle2, FileText } from 'lucide-react';
import {
  attachPostIncident, countHistory, formatDuration, formatUptime, formatUtcDate,
  type ComponentStatus, type DayStatus, type PostIncidentSummary, type PublicComponent, type PublicIncident, type PublicSummary,
} from '@/lib/publicStatus';

const DAY_CLASS: Record<DayStatus, string> = {
  operational: 'bg-success/70',
  degraded: 'bg-warning',
  outage: 'bg-danger',
  no_data: 'bg-border',
};
const DAY_LABEL: Record<DayStatus, string> = {
  operational: 'Operational',
  degraded: 'Degraded performance',
  outage: 'Outage',
  no_data: 'Not tracked yet',
};
const STATUS_TEXT: Record<ComponentStatus, string> = {
  operational: 'Operational',
  degraded: 'Degraded performance',
  outage: 'Outage',
  maintenance: 'Scheduled maintenance',
};
const IMPACT_CLASS = {
  minor: 'text-warning border-warning/25 bg-warning-subtle',
  major: 'text-danger border-danger/25 bg-danger/10',
} as const;

function dayTitle(date: string, status: DayStatus, outageMinutes: number | null): string {
  const extra = status === 'outage' && outageMinutes ? ` (about ${outageMinutes} min)` : '';
  return `${date}: ${DAY_LABEL[status]}${extra}`;
}

function ComponentHistoryRow({ component }: { component: PublicComponent }) {
  const counts = countHistory(component.history);
  const uptime = formatUptime(component.uptimePercent);
  return (
    <li className="py-5 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold text-text-primary">{component.name}</h3>
        <span className="text-sm text-text-secondary">
          {STATUS_TEXT[component.status]}
          {' · '}
          {uptime ? <span className="font-semibold text-text-primary">{uptime} uptime</span> : <span>Uptime not measured yet</span>}
        </span>
      </div>
      {component.history.length > 0 ? (
        <>
          <div
            role="img"
            aria-label={`${component.name}: ${counts.operational} operational, ${counts.degraded} degraded and ${counts.outage} outage days, ${counts.noData} days not tracked, over the last ${component.history.length} days`}
            className="mt-3 flex h-8 items-stretch gap-[2px]"
          >
            {component.history.map((d) => (
              <span key={d.date} title={dayTitle(d.date, d.status, d.outageMinutes)} className={`h-full flex-1 rounded-sm ${DAY_CLASS[d.status]}`} />
            ))}
          </div>
          <div className="mt-2 flex justify-between text-xs text-text-muted">
            <span>{component.history.length} days ago</span>
            <span>Today</span>
          </div>
        </>
      ) : (
        <p className="mt-3 text-sm text-text-secondary">No history yet.</p>
      )}
    </li>
  );
}

/** 90-day history per component, from the status API. Grey = not tracked, never "operational". */
export function ComponentHistorySection({ summary }: { summary: PublicSummary }) {
  return (
    <section className="px-6 py-16 sm:py-20" aria-labelledby="status-history-heading">
      <div className="mx-auto max-w-4xl">
        <h2 id="status-history-heading" className="text-center text-2xl font-bold tracking-tight text-text-primary sm:text-3xl">Last 90 days</h2>
        <div className="mt-8 rounded-2xl border border-border bg-bg-secondary/90 p-6 shadow-card dark:shadow-card-dark sm:p-8">
          <ul className="divide-y divide-border">
            {summary.components.map((c) => <ComponentHistoryRow key={c.id} component={c} />)}
          </ul>
          <div className="mt-6 flex flex-wrap gap-x-4 gap-y-2 text-xs text-text-secondary" aria-hidden="true">
            {(['operational', 'degraded', 'outage', 'no_data'] as DayStatus[]).map((s) => (
              <span key={s} className="inline-flex items-center gap-1.5"><span className={`h-2.5 w-2.5 rounded-sm ${DAY_CLASS[s]}`} />{DAY_LABEL[s]}</span>
            ))}
          </div>
          <p className="mt-4 text-xs leading-relaxed text-text-muted">
            Uptime is calculated from the incidents we have reported on this page (a major incident counts as downtime for its component).
            It is not shown until at least one full day has been tracked.
            {summary.voiceAvailability30d !== null && (
              <> Separately, automated test calls reached the AI receptionist {summary.voiceAvailability30d}% of the time over the last 30 days ({summary.probeSamples30d} calls).</>
            )}
          </p>
        </div>
      </div>
    </section>
  );
}

function PostIncident({ summary }: { summary: PostIncidentSummary }) {
  const rows: [string, string][] = [
    ['What happened', summary.summary],
    ['Why it happened', summary.rootCause],
    ['Who was affected', summary.customerImpact],
    ['What we are changing', summary.followUps],
  ];
  return (
    <div className="mt-4 rounded-xl border border-border bg-bg-primary p-4">
      <p className="flex items-center gap-2 text-sm font-semibold text-text-primary">
        <FileText className="h-4 w-4 text-accent" aria-hidden="true" />
        Post-incident summary
        <span className="text-xs font-normal text-text-muted">published {formatUtcDate(summary.publishedAt)}</span>
      </p>
      <dl className="mt-3 space-y-3">
        {rows.filter(([, v]) => v.trim() !== '').map(([k, v]) => (
          <div key={k}>
            <dt className="text-xs font-semibold uppercase tracking-wide text-text-muted">{k}</dt>
            <dd className="mt-0.5 whitespace-pre-line text-sm leading-relaxed text-text-secondary">{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function IncidentCard({ incident, componentName }: { incident: PublicIncident & { postIncident: PostIncidentSummary | null }; componentName: string }) {
  const duration = formatDuration(incident.startedAt, incident.resolvedAt);
  return (
    <article className="rounded-2xl border border-border bg-bg-secondary/90 p-6 shadow-card dark:shadow-card-dark">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <AlertTriangle className={`h-4 w-4 ${IMPACT_CLASS[incident.impact].split(' ')[0]}`} aria-hidden="true" />
          <h3 className="text-base font-semibold text-text-primary">{incident.title}</h3>
        </div>
        <time dateTime={incident.startedAt} className="text-xs font-medium text-text-muted">{formatUtcDate(incident.startedAt)}</time>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs font-medium">
        <span className={`rounded-full border px-2.5 py-1 ${IMPACT_CLASS[incident.impact]}`}>{incident.impact === 'major' ? 'Major impact' : 'Minor impact'}</span>
        <span className="rounded-full border border-border px-2.5 py-1 capitalize text-text-secondary">{incident.status}</span>
        <span className="rounded-full border border-border px-2.5 py-1 text-text-secondary">{componentName}</span>
        {duration && <span className="rounded-full border border-border px-2.5 py-1 text-text-secondary">Lasted {duration}</span>}
      </div>
      <p className="mt-3 text-sm leading-relaxed text-text-secondary">{incident.summary}</p>
      {incident.updates.length > 0 && (
        <ol className="mt-4 space-y-2 border-l border-border pl-4">
          {incident.updates.map((u, i) => (
            <li key={`${u.at}-${i}`} className="text-sm text-text-secondary">
              <span className="font-semibold capitalize text-text-primary">{u.status}</span>
              <span className="text-text-muted"> · {formatUtcDate(u.at)}</span>
              <p className="mt-0.5 leading-relaxed">{u.message}</p>
            </li>
          ))}
        </ol>
      )}
      {incident.postIncident ? (
        <PostIncident summary={incident.postIncident} />
      ) : incident.status === 'resolved' ? (
        <p className="mt-4 text-xs text-text-muted">A post-incident summary has not been published for this incident.</p>
      ) : null}
    </article>
  );
}

/** Incident history (last 90 days) with the staff-written post-incident summary where one is published. */
export function IncidentHistorySection({ summary, incidents, postmortems }: { summary: PublicSummary; incidents: PublicIncident[]; postmortems: PostIncidentSummary[] }) {
  const list = attachPostIncident(incidents, postmortems);
  const names = new Map(summary.components.map((c) => [c.id, c.name]));
  return (
    <section className="px-6 py-16 sm:py-20" aria-labelledby="status-incidents-heading">
      <div className="mx-auto max-w-4xl">
        <h2 id="status-incidents-heading" className="text-center text-2xl font-bold tracking-tight text-text-primary sm:text-3xl">Incident history</h2>
        {list.length === 0 ? (
          <div className="mt-8 flex flex-col items-center gap-3 rounded-2xl border border-success/25 bg-success-subtle px-6 py-10 text-center">
            <CheckCircle2 className="h-8 w-8 text-success" aria-hidden="true" />
            <p className="text-base font-semibold text-text-primary">No incidents reported in the last 90 days.</p>
          </div>
        ) : (
          <div className="mt-8 space-y-4">
            {list.map((i) => <IncidentCard key={i.id} incident={i} componentName={names.get(i.componentId) ?? i.componentId} />)}
          </div>
        )}
      </div>
    </section>
  );
}
