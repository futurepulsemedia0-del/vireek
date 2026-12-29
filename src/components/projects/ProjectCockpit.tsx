import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { fetchPortfolio, type Portfolio, type ProjectBundle } from '@/lib/installProjectsApi';
import { nextAction, useTx } from '@/lib/projectCockpit';
import { billingSummary, formatMoney, projectProgress, SCHEDULE_LABEL, scheduleHealth, type ChangeOrderLite, type ScheduleState } from '@/lib/installProjects';
import { buildWipReport } from '@/lib/projectWip';
import { fetchWipSourceData, type WipSourceData } from '@/lib/projectWipApi';
import { Pill, ProgressBar, panelClass, scheduleTone } from './projectUi';

const FA_STATE: Record<ScheduleState, string> = { not_started: 'شروع نشده', on_track: 'طبق برنامه', at_risk: 'در خطر', late: 'عقب از برنامه', paused: 'متوقف', done: 'تمام‌شده', cancelled: 'لغوشده' };

export function ProjectRail({ ownerId, activeId }: { ownerId: string; activeId: string }) {
  const { fa, tx } = useTx();
  const [data, setData] = useState<Portfolio | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let off = false;
    setFailed(false);
    fetchPortfolio(ownerId)
      .then((d) => { if (!off) setData(d); })
      .catch(() => { if (!off) setFailed(true); });
    return () => { off = true; };
  }, [ownerId, activeId]);

  const items = (data?.projects ?? []).filter((p) => p.id === activeId || (p.status !== 'completed' && p.status !== 'cancelled'));
  return (
    <nav aria-label={tx('Open projects', 'پروژه‌های باز')} className="hidden space-y-2 lg:block">
      <h2 className="text-base font-semibold text-text-primary">{tx('Projects', 'پروژه‌ها')}</h2>
      {failed && <p role="status" className="text-sm text-danger">{tx('The project list could not be loaded.', 'فهرست پروژه‌ها بارگذاری نشد.')}</p>}
      {items.map((p) => {
        const r = data?.rollups[p.id];
        const on = p.id === activeId;
        return (
          <Link key={p.id} to={`/dashboard/projects/${p.id}`} aria-current={on ? 'page' : undefined} className={`focus-ring block rounded-xl border bg-bg-secondary p-3 ${on ? 'border-accent ring-1 ring-accent' : 'border-border hover:border-accent/40'}`}>
            <p className="truncate text-sm font-semibold text-text-primary">{p.name}</p>
            <p className="truncate text-xs text-text-secondary">{p.customer_name}</p>
            {r && (
              <div className="mt-2 space-y-2">
                <ProgressBar value={r.progress} label={`${p.name} progress`} />
                <div className="flex items-center justify-between gap-2">
                  <Pill tone={scheduleTone[r.schedule.state]}>{fa ? FA_STATE[r.schedule.state] : SCHEDULE_LABEL[r.schedule.state]}</Pill>
                  <span className="text-xs tabular-nums text-text-secondary">{r.progress}%</span>
                </div>
              </div>
            )}
          </Link>
        );
      })}
    </nav>
  );
}

interface Props { ownerId: string; bundle: ProjectBundle; today: string; onGo: (tab: 'billing' | 'changes' | 'punch') => void }

export function ProjectCockpit({ ownerId, bundle, today, onGo }: Props) {
  const { project, phases, milestones, billing, materials, invoices, jobs, changeOrders } = bundle;
  const { fa, tx } = useTx();
  const [source, setSource] = useState<WipSourceData | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const jobKey = jobs.map((j) => j.job_id).sort().join(',');

  useEffect(() => {
    let off = false;
    setFailed(false);
    fetchWipSourceData(ownerId, jobKey ? jobKey.split(',') : [])
      .then((d) => { if (!off) setSource(d); })
      .catch(() => { if (!off) setFailed(true); });
    return () => { off = true; };
  }, [ownerId, jobKey, attempt]);

  const wip = useMemo(
    () => source && buildWipReport(
      { project, phases, milestones, billing, materials, invoices, costEntries: source.costEntries, expenseCents: source.expenseCents, expensesAvailable: source.expensesAvailable, linkedJobCount: jobs.length, today },
      { method: 'cost', includeProjectMaterials: true, budgetOverrideCents: null },
    ),
    [source, project, phases, milestones, billing, materials, invoices, jobs.length, today],
  );
  const money = billingSummary(project, billing, invoices, today, changeOrders as unknown as ChangeOrderLite[]);
  const progress = projectProgress(project, phases, milestones);
  const health = scheduleHealth(project, phases, milestones, today);
  const over = !!wip && wip.budgetCents > 0 && wip.projectedCostCents > wip.budgetCents * 1.05;
  const drafts = changeOrders.filter((c) => c.status === 'draft').length;
  const kind = nextAction({ status: project.status, overdueCents: money.overdueCents, drafts, progress, billedPercent: money.billedPercent });
  const next = kind && {
    overdue: { label: tx('Review overdue invoices', 'بررسی فاکتورهای معوق'), tab: 'billing' as const },
    draft: { label: tx('Send draft change order', 'ارسال دستور تغییر پیش‌نویس'), tab: 'changes' as const },
    punch: { label: tx('Close out punch list', 'بستن فهرست نواقص'), tab: 'punch' as const },
    bill: { label: tx('Bill completed work', 'صدور فاکتور کار انجام‌شده'), tab: 'billing' as const },
  }[kind];

  const kpis = [
    { label: tx('Contract + approved changes', 'قرارداد + تغییرات تأییدشده'), value: formatMoney(money.contractCents, true) },
    { label: tx('Forecast cost (estimate)', 'هزینه (تخمینی)'), value: wip ? formatMoney(wip.projectedCostCents, true) : '—' },
    { label: tx('Forecast margin (estimate)', 'سود (تخمینی)'), value: wip ? formatMoney(wip.projectedProfitCents, true) : '—' },
    { label: tx('Progress', 'پیشرفت'), value: `${progress}%` },
  ];
  const bars = wip ? [
    { label: tx('Revenue', 'درآمد'), cents: money.contractCents, color: 'bg-accent' },
    { label: tx('Forecast cost', 'هزینه'), cents: wip.projectedCostCents, color: 'bg-text-secondary' },
    { label: tx('Forecast margin', 'سود'), cents: wip.projectedProfitCents, color: wip.projectedProfitCents < 0 ? 'bg-danger' : 'bg-success' },
  ] : [];
  const max = Math.max(1, ...bars.map((b) => Math.abs(b.cents)));

  return (
    <section aria-label="Project summary" className={`${panelClass} space-y-4`}>
      <div className="flex flex-wrap items-center gap-2">
        {project.status === 'active' && <Pill tone={scheduleTone[health.state]}>{fa ? FA_STATE[health.state] : SCHEDULE_LABEL[health.state]}</Pill>}
        {over && <Pill tone="warning">{tx('Over budget', 'بالاتر از بودجه')}</Pill>}
        <p className="text-sm text-text-secondary">{fa ? '' : health.reason}</p>
        {next && <Button size="sm" className="ms-auto" onClick={() => onGo(next.tab)}>{next.label}</Button>}
      </div>
      <dl className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {kpis.map((k) => (
          <div key={k.label} className="rounded-xl bg-bg-tertiary p-3">
            <dt className="text-xs text-text-secondary">{k.label}</dt>
            <dd className="text-xl font-bold tabular-nums text-text-primary">{k.value}</dd>
          </div>
        ))}
      </dl>
      {failed && (
        <div role="alert" className="flex items-center gap-3 text-sm text-danger">
          {tx('Job costs could not be loaded.', 'هزینهٔ کارها بارگذاری نشد.')}
          <Button size="sm" variant="secondary" onClick={() => setAttempt((a) => a + 1)}>{tx('Retry', 'تلاش دوباره')}</Button>
        </div>
      )}
      {bars.map((b) => (
        <div key={b.label} className="grid grid-cols-[7rem_minmax(0,1fr)_6rem] items-center gap-3 text-sm">
          <span className="text-text-secondary">{b.label}</span>
          <span aria-hidden="true"><span className={`block h-4 rounded motion-safe:transition-all ${b.color}`} style={{ width: `${(Math.abs(b.cents) / max) * 100}%` }} /></span>
          <span className="text-end font-semibold tabular-nums text-text-primary">{formatMoney(b.cents, true)}</span>
        </div>
      ))}
      {!fa && wip?.warnings.map((w) => <p key={w} className="text-xs text-text-secondary">{w}</p>)}
    </section>
  );
}
