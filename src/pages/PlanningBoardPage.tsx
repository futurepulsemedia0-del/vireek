import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, CalendarRange, Loader2 } from 'lucide-react';
import { DashboardLayout } from '@/components/DashboardNav';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { BandChart, TerritoryMap } from '@/components/planning/PlanningCharts';
import { useToast } from '@/contexts/ToastContext';
import { formatCurrency, formatDate, formatNumber, formatPercent } from '@/lib/format';
import type { CashFlowSnapshot } from '@/lib/supabase';
import {
  fetchLatestStaffingRun,
  fetchStaffingSettings,
  runStaffingForecast,
  type StaffingReport,
  type StaffingSettingsRow,
} from '@/lib/staffingForecast';
import {
  acceptSuggestion,
  fetchBoardEntries,
  fetchLatestCashSnapshot,
  fetchPlanningData,
  PlanningAccessError,
  removeEntry,
  saveScenario,
  type BoardEntry,
} from '@/lib/planningBoard/api';
import {
  buildBoard,
  buildTerritories,
  firstLargeGap,
  jobsLostFrom,
  NO_SCENARIO,
  OTHER,
  UNSPECIFIED,
  type Board,
  type PlanningData,
  type Scenario,
  type Severity,
} from '@/lib/planningBoard/model';
import { PLANNING_NS } from '@/lib/planningBoard/i18n';

const MARK: Record<Severity, string> = { bad: '▲', wn: '◆', ok: '●' };
const TONE: Record<Severity, string> = {
  bad: 'bg-danger/10 text-danger font-semibold',
  wn: 'bg-warning-subtle text-warning font-semibold',
  ok: 'bg-success-subtle text-success',
};
const shortDate = (d: string) => formatDate(`${d.slice(0, 10)}T12:00:00`, { month: 'short', day: 'numeric' });
const whole = (n: number) => formatNumber(n, { maximumFractionDigits: 0 });
const money = (n: number) => formatCurrency(n, 'USD', { maximumFractionDigits: 0 });

interface Loaded {
  data: PlanningData;
  report: StaffingReport | null;
  settings: StaffingSettingsRow;
  entries: BoardEntry[];
  cash: CashFlowSnapshot | null;
}

function Note({ tone, children }: { tone: 'warn' | 'danger'; children: ReactNode }) {
  return (
    <div role="status" className={`mb-4 flex items-start gap-2 rounded-surface p-4 text-sm ${tone === 'danger' ? 'bg-danger/10 text-danger' : 'bg-warning-subtle text-warning'}`}>
      <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
      <div>{children}</div>
    </div>
  );
}

function Title({ children }: { children: ReactNode }) {
  return <h2 className="text-base font-semibold text-text-primary">{children}</h2>;
}

export function PlanningBoardPage() {
  const { t, i18n } = useTranslation(PLANNING_NS);
  const { toast } = useToast();
  const location = useLocation();
  const navigate = useNavigate();
  const tab = location.hash === '#territory' ? 'territory' : 'planning';
  const rtl = i18n.dir() === 'rtl';

  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'denied' | 'error'>('loading');
  const [busy, setBusy] = useState(false);
  const [online, setOnline] = useState(() => navigator.onLine);
  const [scenario, setScenario] = useState<Scenario>(NO_SCENARIO);
  const [cellKey, setCellKey] = useState<{ week: number; service: string } | null>(null);
  const [territoryId, setTerritoryId] = useState('');
  const [showTable, setShowTable] = useState(false);

  const load = useCallback(async () => {
    setStatus('loading');
    try {
      // Data first: it is the call that answers "are you allowed to see this".
      const data = await fetchPlanningData();
      const [run, settings, entries, cash] = await Promise.all([
        fetchLatestStaffingRun(),
        fetchStaffingSettings(),
        fetchBoardEntries(),
        fetchLatestCashSnapshot(),
      ]);
      setLoaded({ data, report: run?.report ?? null, settings, entries, cash });
      const saved = entries.find((e) => e.kind === 'scenario');
      if (saved) setScenario({ ...NO_SCENARIO, ...(saved.payload as Partial<Scenario>) });
      setStatus('ready');
    } catch (e) {
      setStatus(e instanceof PlanningAccessError ? 'denied' : 'error');
    }
  }, []);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => { window.removeEventListener('online', update); window.removeEventListener('offline', update); };
  }, []);

  const report = loaded?.report?.status === 'ok' ? loaded.report : null;
  const board = useMemo<Board | null>(() => (loaded && report ? buildBoard(loaded.data, report, scenario) : null), [loaded, report, scenario]);
  const territories = useMemo(() => (loaded ? buildTerritories(loaded.data) : []), [loaded]);

  const act = async (work: () => Promise<void>, done?: string) => {
    setBusy(true);
    try {
      await work();
      const entries = await fetchBoardEntries();
      setLoaded((prev) => (prev ? { ...prev, entries } : prev));
      if (done) toast(done, 'success');
    } catch {
      toast(t('actionFailed'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const forecast = async () => {
    setBusy(true);
    try {
      const run = await runStaffingForecast({ narrative: false });
      setLoaded((prev) => (prev ? { ...prev, report: run.report } : prev));
    } catch (e) {
      toast(e instanceof Error ? e.message : t('error'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const serviceName = (s: string) => (s === OTHER ? t('other') : s === UNSPECIFIED ? t('unspecified') : s);
  const decisionFor = (key: string) => loaded?.entries.find((e) => e.kind === 'decision' && e.payload.key === key);

  const acceptBlock = (key: string, label: string, source: 'skill' | 'territory') => {
    const done = decisionFor(key);
    return done ? (
      <div role="status" className="mt-4 flex flex-wrap items-center gap-2 text-sm text-text-secondary">
        {t('accepted')}
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => act(() => removeEntry(done.id))}>{t('undo')}</Button>
      </div>
    ) : (
      <Button size="sm" className="mt-4" disabled={busy || !online} onClick={() => act(() => acceptSuggestion({ key, label, source }))}>
        {t('accept')}
      </Button>
    );
  };

  const why = (
    <details className="mt-4 text-sm text-text-secondary">
      <summary className="focus-ring cursor-pointer">{t('why')}</summary>
      <p className="mt-2">{t('whyBody')}</p>
    </details>
  );

  function planning(b: Board, r: StaffingReport, l: Loaded) {
    const large = firstLargeGap(b);
    const alert = !large
      ? t('alertNone')
      : large.cell.pct === null
        ? t('alertNoTech', { week: large.week, service: serviceName(large.cell.service) })
        : t('alert', { week: large.week, service: serviceName(large.cell.service), pct: formatPercent(large.cell.pct) });

    const week = cellKey ? b.weeks[cellKey.week] : undefined;
    const fallbackWeek = large ? large.week - 1 : 0;
    const selWeek = week ?? b.weeks[fallbackWeek];
    const selIndex = week ? cellKey!.week : fallbackWeek;
    const selected = selWeek.cells.find((c) => c.service === cellKey?.service) ?? (large ? large.cell : selWeek.cells[0]);

    const rate = l.settings.tech_hourly_cost_cents === null ? null : l.settings.tech_hourly_cost_cents / 100;
    const perDay = r.capacity.jobs_per_day > 0 && r.capacity.technicians > 0 ? r.capacity.jobs_per_day / r.capacity.technicians : 0;
    const options = [
      { name: t('overtime'), cost: rate === null ? null : selected.gap * r.data_quality.job_hours * rate * l.settings.overtime_multiplier, note: t('noRate') },
      { name: t('contractor'), cost: null, note: t('noContractor') },
      // Wage cost of one technician for the week; extra technicians follow the size of the gap.
      { name: t('hire'), cost: rate === null || !perDay ? null : Math.max(1, Math.ceil(selected.gap / (perDay * 5))) * l.settings.tech_paid_hours_per_day * 5 * rate, note: t('noRate') },
    ];

    const cellButton = (service: string, wi: number, withDate: boolean) => {
      const c = b.weeks[wi].cells.find((x) => x.service === service)!;
      const on = selected.service === service && selIndex === wi;
      return (
        <button
          type="button"
          onClick={() => setCellKey({ week: wi, service })}
          aria-pressed={on}
          aria-label={`${serviceName(service)}, ${shortDate(b.weeks[wi].start)}: ${t(`sev_${c.severity}`)} ${whole(c.gap)} ${t('jobs')}`}
          className={`focus-ring min-h-11 min-w-14 rounded-control px-2 text-sm tabular-nums ${TONE[c.severity]} ${on ? 'ring-2 ring-accent' : ''} ${withDate ? '' : 'w-full'}`}
        >
          <span aria-hidden="true">{MARK[c.severity]}</span> {withDate && `${shortDate(b.weeks[wi].start)} `}
          {c.gap >= 0.5 ? whole(c.gap) : ''}
        </button>
      );
    };

    const slider = (label: string, value: number, min: number, max: number, step: number, set: (v: number) => void, enabled: boolean, shown: string) => (
      <label className="mt-4 block text-xs font-medium text-text-primary">
        {label}: <span className="tabular-nums">{shown}</span>
        <input type="range" className="focus-ring min-h-11 w-full accent-accent" min={min} max={max} step={step} value={value} disabled={!enabled} onChange={(e) => set(Number(e.target.value))} />
        {!enabled && <span className="block font-normal text-text-secondary">{t('needAssumption')}</span>}
      </label>
    );
    const patch = (p: Partial<Scenario>) => setScenario((s) => ({ ...s, ...p }));
    const optional = (v: string) => (v.trim() === '' || !Number.isFinite(Number(v)) ? null : Number(v));

    const roomFrom = large ? jobsLostFrom(b, large.week, large.cell.service) : 0;
    const cash = l.cash?.weeks ?? [];
    const lowest = cash.length ? Math.min(...cash.map((w) => w.projected_balance_committed)) : 0;
    const below = cash.find((w) => w.projected_balance_committed < 0);

    return (
      <div className="space-y-4">
        <p role="status" className="flex items-center gap-2 text-sm font-medium text-accent">
          <span className="h-2 w-2 shrink-0 rounded-full bg-accent" aria-hidden="true" />{alert}
        </p>

        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <Card padding="md" interactive={false}>
            <Title>{t('radar')}</Title>
            <p className="mb-3 text-xs text-text-secondary">
              {t('jobs')} · {t('sev_bad')} ▲ · {t('sev_wn')} ◆ · {t('sev_ok')} ●
            </p>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full border-separate border-spacing-1 text-xs">
                <thead>
                  <tr>
                    <td />
                    {b.weeks.map((w) => <th key={w.start} scope="col" className="font-medium text-text-secondary">{shortDate(w.start)}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {b.services.map((s) => (
                    <tr key={s}>
                      <th scope="row" className="max-w-36 truncate text-start text-text-primary" title={serviceName(s)}>{serviceName(s)}</th>
                      {b.weeks.map((w, wi) => <td key={w.start}>{cellButton(s, wi, false)}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="md:hidden">
              {b.services.map((s) => (
                <div key={s}>
                  <h3 className="mb-1 mt-3 text-sm font-semibold text-text-primary">{serviceName(s)}</h3>
                  <div className="flex flex-wrap gap-2">{b.weeks.map((w, wi) => <span key={w.start}>{cellButton(s, wi, true)}</span>)}</div>
                </div>
              ))}
            </div>
          </Card>

          <Card padding="md" interactive={false} aria-live="polite">
            <Title>{serviceName(selected.service)} · {shortDate(selWeek.start)}</Title>
            <p className="mt-1 text-sm text-text-secondary">
              {t(`sev_${selected.severity}`)} · {t('demand')} {whole(selected.demand)} · {t('capacity')} {whole(selected.capacity)} {t('jobs')}
            </p>
            {selected.gap >= 0.5 && (
              <>
                {options.map((o) => (
                  <div key={o.name} className="mt-2 rounded-inset border border-border p-3 text-sm">
                    <b className="text-text-primary">{o.name}</b>{' '}
                    <span className="text-text-secondary">{o.cost === null ? o.note : `${t('cost')}: ${money(o.cost)}`}</span>
                  </div>
                ))}
                {acceptBlock(`skill:${selected.service}:${selWeek.start}`, `${serviceName(selected.service)} ${selWeek.start}`, 'skill')}
              </>
            )}
            {why}
          </Card>
        </div>

        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <Card padding="md" interactive={false}>
            <Title>{t('scenario')}</Title>
            <p className="mb-3 text-xs text-text-secondary">{t('band')} ({t('jobs')})</p>
            <BandChart
              rtl={rtl}
              format={whole}
              ariaLabel={`${t('scenario')}: ${t('band')}`}
              points={b.weeks.map((w) => ({ label: shortDate(w.start), low: w.low, mid: w.mid, high: w.high, capacity: w.capacity }))}
            />
            <Button size="sm" variant="secondary" aria-pressed={showTable} onClick={() => setShowTable((v) => !v)}>{t('showTable')}</Button>
            {showTable && (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-sm tabular-nums">
                  <caption className="sr-only">{t('band')}</caption>
                  <thead>
                    <tr className="text-text-secondary">
                      {(['week', 'low', 'mid', 'high', 'capacity'] as const).map((k) => <th key={k} scope="col" className="p-2 text-start font-medium">{t(k)}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {b.weeks.map((w) => (
                      <tr key={w.start} className="border-t border-border text-text-primary">
                        <th scope="row" className="p-2 text-start">{shortDate(w.start)}</th>
                        {[w.low, w.mid, w.high, w.capacity].map((v, i) => <td key={i} className="p-2">{whole(v)}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card padding="md" interactive={false}>
            <div className="flex flex-wrap gap-6">
              <div>
                <p className="text-3xl font-bold tabular-nums text-text-primary">{whole(b.peakGap)} {t('jobs')}</p>
                <p className="text-xs text-text-secondary">{t('peak')}</p>
              </div>
              {b.revenue !== null && (
                <div>
                  <p className="text-3xl font-bold tabular-nums text-text-primary">{money(b.revenue)}</p>
                  <p className="text-xs text-text-secondary">{t('revenue')}</p>
                </div>
              )}
            </div>
            <h3 className="mb-2 mt-4 text-sm font-semibold text-text-primary">{t('assumptions')}</h3>
            <div className="space-y-2">
              <Input label={t('mktEffect')} type="number" step="0.1" value={scenario.mktEffect ?? ''} onChange={(e) => patch({ mktEffect: optional(e.target.value) })} />
              <Input label={t('elasticity')} type="number" step="0.1" value={scenario.elasticity ?? ''} onChange={(e) => patch({ elasticity: optional(e.target.value) })} />
            </div>
            {slider(t('mkt'), scenario.mkt, -0.2, 0.3, 0.05, (v) => patch({ mkt: v }), scenario.mktEffect !== null, formatPercent(scenario.mkt))}
            {slider(t('price'), scenario.price, -0.1, 0.1, 0.02, (v) => patch({ price: v }), scenario.elasticity !== null, formatPercent(scenario.price))}
            {slider(t('add'), scenario.add, 0, 3, 1, (v) => patch({ add: v }), true, whole(scenario.add))}
            <label className="mt-2 block text-xs font-medium text-text-primary">
              {t('addSkill')}
              <select
                className="focus-ring mt-1 min-h-11 w-full rounded-control border border-border bg-bg-primary px-3 text-sm text-text-primary"
                value={b.services.includes(scenario.skill) ? scenario.skill : b.services[0]}
                onChange={(e) => patch({ skill: e.target.value })}
              >
                {b.services.map((s) => <option key={s} value={s}>{serviceName(s)}</option>)}
              </select>
            </label>
            {r.accuracy.jobs_wape !== null && (
              <p className="mt-3 text-xs text-text-secondary">{t('accuracy', { pct: formatPercent(r.accuracy.jobs_wape), days: r.accuracy.backtest_days })}</p>
            )}
            <Button size="sm" className="mt-3" disabled={busy || !online} onClick={() => act(() => saveScenario(scenario), t('saved'))}>{t('save')}</Button>
          </Card>
        </div>

        <Card padding="md" interactive={false}>
          <Title>{t('hireTitle')}</Title>
          <p className="mt-1 text-sm text-text-secondary">
            {large
              ? t('hireNow', {
                  service: serviceName(large.cell.service),
                  week: large.week,
                  value: l.data.avg_invoice === null ? `${whole(roomFrom)} ${t('jobs')}` : money(roomFrom * l.data.avg_invoice),
                })
              : t('hireNone')}
          </p>
        </Card>

        <Card padding="md" interactive={false}>
          <Title>{t('cashTitle')}</Title>
          {cash.length < 2 ? (
            <p className="mt-1 text-sm text-text-secondary">{t('cashEmpty')}</p>
          ) : (
            <>
              <p className="mb-3 mt-1 text-sm text-text-secondary">
                {below ? t('cashBelow', { week: below.week_index + 1 }) : t('cashOk')} {t('cashMin', { value: money(lowest) })}
              </p>
              <BandChart
                rtl={rtl}
                format={money}
                ariaLabel={`${t('cashTitle')}: ${t('cashMin', { value: money(lowest) })}`}
                points={cash.map((w) => ({ label: shortDate(w.week_start), low: w.projected_balance_committed, mid: w.projected_balance_committed, high: w.projected_balance_optimistic }))}
              />
              <p className="mt-2 text-xs text-text-secondary">{t('cashNote')}</p>
            </>
          )}
          <Link to="/dashboard/cash-flow" className="focus-ring mt-2 inline-block text-sm text-accent underline">{t('cashOpen')}</Link>
        </Card>
      </div>
    );
  }

  function territory(l: Loaded) {
    if (!territories.length) {
      return (
        <Card padding="md" interactive={false}>
          <Title>{t('terrEmpty')}</Title>
          <Link to="/dashboard/territories" className="focus-ring mt-2 inline-block text-sm text-accent underline">{t('terrOpen')}</Link>
        </Card>
      );
    }
    const sel = territories.find((x) => x.id === territoryId) ?? territories[0];
    const rows: [string, string][] = [
      [t('demand'), `${formatNumber(sel.demand, { maximumFractionDigits: 1 })} ${t('jobs')}`],
      [t('capacity'), `${whole(sel.capacity)} ${t('jobs')}`],
      [t('outside'), formatNumber(sel.outPerWeek, { maximumFractionDigits: 1 })],
    ];
    return (
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Card padding="md" interactive={false}>
          <Title>{t('tabTerritory')}</Title>
          <p className="mb-3 text-xs text-text-secondary">{t('terrNote')} {t('sev_bad')} ▲ / {t('sev_ok')} ●</p>
          <TerritoryMap territories={territories} selected={sel.id} onSelect={setTerritoryId} format={whole} ariaLabel={t('tabTerritory')} />
          <div className="mt-3 flex flex-col gap-2">
            {territories.map((x) => (
              <button
                key={x.id}
                type="button"
                aria-pressed={x.id === sel.id}
                onClick={() => setTerritoryId(x.id)}
                className={`focus-ring min-h-11 rounded-control border px-3 text-start text-sm text-text-primary ${x.id === sel.id ? 'border-accent' : 'border-border'}`}
              >
                {x.name}
              </button>
            ))}
          </div>
        </Card>
        <Card padding="md" interactive={false} aria-live="polite">
          <Title>{sel.name}</Title>
          <dl className="mt-2 space-y-1 text-sm">
            {rows.map(([k, v]) => (
              <div key={k} className="flex justify-between gap-3">
                <dt className="text-text-secondary">{k}</dt>
                <dd className="tabular-nums text-text-primary">{v}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-sm font-semibold text-text-primary">{t(`rec_${sel.recommendation}`)}</p>
          {acceptBlock(`territory:${sel.id}:${l.data.today}`, `${sel.name}: ${sel.recommendation}`, 'territory')}
          {why}
        </Card>
      </div>
    );
  }

  const stale = report ? Date.now() - Date.parse(report.generated_at) > 86_400_000 : false;

  return (
    <DashboardLayout activeLabel="Planning Board">
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <header className="mb-4 flex items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-inset bg-accent/10 text-accent">
            <CalendarRange size={20} aria-hidden="true" />
          </span>
          <div>
            <h1 className="text-2xl font-bold text-text-primary">{t('title')}</h1>
            <p className="text-sm text-text-secondary">{t('sub')}</p>
          </div>
        </header>

        <nav className="mb-4 flex gap-1 overflow-x-auto border-b border-border">
          {(['planning', 'territory'] as const).map((k) => (
            <button
              key={k}
              type="button"
              aria-current={tab === k ? 'page' : undefined}
              onClick={() => navigate({ hash: k === 'territory' ? '#territory' : '' }, { replace: true })}
              className={`focus-ring min-h-11 whitespace-nowrap border-b-2 px-4 text-sm ${tab === k ? 'border-accent font-semibold text-accent' : 'border-transparent text-text-secondary'}`}
            >
              {t(k === 'planning' ? 'tabPlanning' : 'tabTerritory')}
            </button>
          ))}
        </nav>

        {!online && <Note tone="warn">{t('offline')}</Note>}

        {status === 'loading' && (
          <Card padding="md" interactive={false} aria-busy="true" className="flex items-center gap-3 text-sm text-text-secondary">
            <Loader2 size={16} className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> {t('loading')}
          </Card>
        )}
        {status === 'denied' && <Note tone="danger">{t('denied')}</Note>}
        {status === 'error' && (
          <Note tone="danger">
            {t('error')} <Button size="sm" variant="secondary" onClick={() => void load()}>{t('retry')}</Button>
          </Note>
        )}

        {status === 'ready' && loaded && (
          <>
            {stale && tab === 'planning' && (
              <Note tone="warn">
                {t('stale')} <Button size="sm" variant="secondary" disabled={busy || !online} onClick={forecast}>{t(busy ? 'running' : 'runForecast')}</Button>
              </Note>
            )}
            {board && board.missingSkills > 0 && tab === 'planning' && <Note tone="warn">{t('partial', { count: board.missingSkills })}</Note>}
            {tab === 'territory' ? (
              territory(loaded)
            ) : board && report && board.weeks.length ? (
              planning(board, report, loaded)
            ) : (
              <Card padding="md" interactive={false}>
                <Title>{t('emptyTitle')}</Title>
                <p className="mt-1 text-sm text-text-secondary">{t('emptyBody')}</p>
                <Button size="sm" className="mt-3" disabled={busy || !online} onClick={forecast}>{t(busy ? 'running' : 'runForecast')}</Button>
              </Card>
            )}
          </>
        )}
        <p className="mt-4 text-xs text-text-secondary">{t('disclaimer')}</p>
      </div>
    </DashboardLayout>
  );
}
