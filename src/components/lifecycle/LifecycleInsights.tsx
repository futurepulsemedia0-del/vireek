import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { EmptyState } from '@/components/EmptyState';
import { SkeletonCardList } from '@/components/Skeleton';
import { Button } from '@/components/ui/Button';
import { DataTable } from '@/components/ui/DataTable';
import { Input } from '@/components/ui/Input';
import { Stat } from '@/components/ui/Stat';
import { useToast } from '@/contexts/ToastContext';
import { TOUCH_META, TOUCH_TYPES, touchTitle, validateSettingsDraft, zonedNow, type CalendarRow, type TouchSettings, type TouchType } from '@/lib/lifecycle';
import { getCalendar, getStats, saveSettings, type CampaignInfo, type TouchStats } from '@/lib/lifecycleApi';
import { buildQueue, simulateYears, totalStats, type QueueItem, type QueueStatus } from '@/lib/lifecycleQueue';
import { addDays } from '../../../supabase/functions/_shared/lifecycle/lifecycleCore';

const select = 'focus-ring rounded-xl border border-border bg-bg-primary px-3 py-2 text-sm text-text-primary';
const STATUS: Record<QueueStatus, { label: string; tone: string }> = {
  due: { label: 'Due now', tone: 'bg-accent/10 text-accent' },
  upcoming: { label: 'Upcoming', tone: 'bg-bg-tertiary text-text-secondary' },
  needs_consent: { label: 'Needs consent', tone: 'bg-warning-subtle text-warning' },
  touch_off: { label: 'Touch is off', tone: 'bg-bg-tertiary text-text-secondary' },
  sent: { label: 'Sent', tone: 'bg-success/10 text-success' },
  failed: { label: 'Failed', tone: 'bg-danger/10 text-danger' },
  pending: { label: 'Sending soon', tone: 'bg-warning-subtle text-warning' },
  skipped: { label: 'Not sent', tone: 'bg-bg-tertiary text-text-secondary' },
};

const clock = () => zonedNow(new Date(), Intl.DateTimeFormat().resolvedOptions().timeZone);

/** Loads calendar rows for [today + fromOffset, today + toOffset] with retry. */
function useRows(fromOffset: number, toOffset: number) {
  const [state, setState] = useState<{ rows: CalendarRow[]; loading: boolean; error: boolean }>({ rows: [], loading: true, error: false });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let cancelled = false;
    const today = clock().date;
    setState((s) => ({ ...s, loading: true, error: false }));
    getCalendar(addDays(today, fromOffset), addDays(today, toOffset))
      .then((rows) => !cancelled && setState({ rows, loading: false, error: false }))
      .catch(() => !cancelled && setState({ rows: [], loading: false, error: true }));
    return () => {
      cancelled = true;
    };
  }, [fromOffset, toOffset, attempt]);
  return { ...state, retry: useCallback(() => setAttempt((n) => n + 1), []) };
}

function LoadError({ onRetry }: { onRetry: () => void }) {
  return (
    <div role="alert" className="flex items-center justify-between gap-3 rounded-xl border border-danger/30 bg-danger/5 p-4 text-sm">
      <span>Couldn&apos;t load this section.</span>
      <Button variant="secondary" size="sm" onClick={onRetry}>Retry</Button>
    </div>
  );
}

interface Props {
  settings: TouchSettings[];
  campaigns: CampaignInfo[];
}

export function QueueTab({ settings, campaigns }: Props) {
  const { rows, loading, error, retry } = useRows(-14, 45);
  const [type, setType] = useState<TouchType | ''>('');
  const [status, setStatus] = useState<QueueStatus | ''>('');
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(50);
  const items = useMemo(() => {
    const active = new Set(settings.filter((s) => campaigns.some((c) => c.id === s.campaign_id && c.status === 'active')).map((s) => s.touch_type));
    return buildQueue(rows, settings, active, clock());
  }, [rows, settings, campaigns]);
  const shown = items.filter(
    (i) => (!type || i.row.touch_type === type) && (!status || i.status === status) && i.row.customer_name.toLowerCase().includes(query.trim().toLowerCase()),
  );

  if (loading) return <SkeletonCardList count={3} rows={2} />;
  if (error) return <LoadError onRetry={retry} />;
  return (
    <div className="space-y-4">
      <p className="text-sm text-text-secondary">Switched-on touches send automatically to customers who consented. This queue shows what is coming and what is blocking it.</p>
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-[12rem] flex-1"><Input label="Search customer" value={query} onChange={(e) => setQuery(e.target.value)} /></div>
        <select aria-label="Touch type" className={select} value={type} onChange={(e) => setType(e.target.value as TouchType | '')}>
          <option value="">All touches</option>
          {TOUCH_TYPES.map((t) => <option key={t} value={t}>{TOUCH_META[t].label}</option>)}
        </select>
        <select aria-label="Status" className={select} value={status} onChange={(e) => setStatus(e.target.value as QueueStatus | '')}>
          <option value="">All statuses</option>
          {(Object.keys(STATUS) as QueueStatus[]).map((k) => <option key={k} value={k}>{STATUS[k].label}</option>)}
        </select>
      </div>
      {shown.length === 0 ? (
        <EmptyState title={items.length ? 'No matches' : 'Nothing in the queue'} description={items.length ? 'Change the filters to see more.' : 'No anniversaries or birthdays in the coming weeks.'} />
      ) : (
        <>
          <p role="status" className="text-xs text-text-secondary">{shown.length} items</p>
          <DataTable<QueueItem>
            caption="Lifecycle touch queue"
            rows={shown.slice(0, limit)}
            getRowId={(i) => `${i.row.touch_type}|${i.row.customer_id}|${i.row.equipment_id ?? '-'}|${i.row.occurrence_year}`}
            columns={[
              { key: 'customer', header: 'Customer', cell: (i) => <Link className="font-medium text-text-primary hover:text-accent" to={`/dashboard/customers/${i.row.customer_id}`}>{i.row.customer_name}</Link> },
              { key: 'touch', header: 'Touch', cell: (i) => touchTitle(i.row), hideBelow: 'sm' },
              { key: 'send', header: 'Send date', cell: (i) => i.sendOn },
              { key: 'status', header: 'Status', cell: (i) => <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${STATUS[i.status].tone}`}>{STATUS[i.status].label}</span> },
            ]}
          />
          {shown.length > limit && <Button variant="secondary" size="sm" onClick={() => setLimit((n) => n + 50)}>Show more</Button>}
        </>
      )}
    </div>
  );
}

export function SimulatorTab({ settings, onChanged }: { settings: TouchSettings[]; onChanged: () => Promise<void> }) {
  const { toast } = useToast();
  const { rows, loading, error, retry } = useRows(0, 90);
  const options = settings.filter((s) => TOUCH_META[s.touch_type].hasYears);
  const [type, setType] = useState<TouchType | undefined>(options[0]?.touch_type);
  const current = options.find((s) => s.touch_type === type);
  const [range, setRange] = useState({ min: current?.min_years ?? 1, max: current?.max_years ?? 25 });
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);

  if (loading) return <SkeletonCardList count={2} rows={2} />;
  if (error) return <LoadError onRetry={retry} />;
  if (!current) return <EmptyState title="No rules with a year range" />;

  const errors = validateSettingsDraft({ ...current, min_years: range.min, max_years: range.max, offer_enabled: false });
  const widened = range.min < current.min_years || range.max > current.max_years;
  const changed = range.min !== current.min_years || range.max !== current.max_years;
  const sim = simulateYears(rows, current.touch_type, range.min, range.max, current.lead_days);

  const publish = async () => {
    setSaving(true);
    try {
      await saveSettings(current.id, { min_years: range.min, max_years: range.max });
      toast('Rule saved.', 'success');
      setConfirming(false);
      await onChanged();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not save.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start gap-3">
        <select aria-label="Rule" className={select} value={current.touch_type} onChange={(e) => {
          const next = options.find((s) => s.touch_type === e.target.value);
          if (!next) return;
          setType(next.touch_type);
          setRange({ min: next.min_years, max: next.max_years });
          setConfirming(false);
        }}>
          {options.map((s) => <option key={s.id} value={s.touch_type}>{TOUCH_META[s.touch_type].label}</option>)}
        </select>
        <div className="w-32"><Input label="From year" type="number" min={1} value={range.min} error={errors.min_years} onChange={(e) => { setRange((r) => ({ ...r, min: Number(e.target.value) })); setConfirming(false); }} /></div>
        <div className="w-32"><Input label="Up to year" type="number" min={1} value={range.max} error={errors.max_years} onChange={(e) => { setRange((r) => ({ ...r, max: Number(e.target.value) })); setConfirming(false); }} /></div>
      </div>
      {widened ? (
        <p role="status" className="text-sm text-warning">A wider range can&apos;t be previewed because extra customers aren&apos;t loaded. Save it to see them in the queue.</p>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
          <Stat label="Matching, next 90 days" value={String(sim.total)} />
          <Stat label="With consent" value={String(sim.reachable)} />
          <Stat label="Left out by this range" value={String(sim.excludedByYears)} />
          <Stat label="Busiest send day" value={sim.busiestDay ? String(sim.busiestDay.count) : '0'} definition={sim.busiestDay ? `Send date ${sim.busiestDay.date}` : undefined} />
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        {confirming ? (
          <>
            <span className="text-sm text-text-primary">Change the live rule to years {range.min}–{range.max}?</span>
            <Button size="sm" disabled={saving} onClick={() => void publish()}>{saving ? 'Saving…' : 'Confirm'}</Button>
            <Button size="sm" variant="ghost" onClick={() => setConfirming(false)}>Cancel</Button>
          </>
        ) : (
          <Button size="sm" disabled={!changed || Boolean(errors.min_years || errors.max_years)} onClick={() => setConfirming(true)}>Save rule</Button>
        )}
      </div>
    </div>
  );
}

export function ResultsTab() {
  const [days, setDays] = useState(90);
  const [stats, setStats] = useState<TouchStats[] | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setStats(null);
    setError(false);
    getStats(days).then((s) => !cancelled && setStats(s)).catch(() => !cancelled && setError(true));
    return () => {
      cancelled = true;
    };
  }, [days, attempt]);
  const total = totalStats(stats ?? []);
  if (error) return <LoadError onRetry={() => setAttempt((n) => n + 1)} />;
  return (
    <div className="space-y-4">
      <select aria-label="Period" className={select} value={days} onChange={(e) => setDays(Number(e.target.value))}>
        <option value={30}>Last 30 days</option><option value={90}>Last 90 days</option><option value={365}>Last 12 months</option>
      </select>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
        <Stat label="Touches sent" value={String(total.sent)} loading={!stats} />
        <Stat label="Offers sent" value={String(total.offers)} loading={!stats} />
        <Stat label="Offers redeemed" value={String(total.redeemed)} loading={!stats} />
        <Stat label="Redemption rate" value={total.redemptionRate == null ? '—' : `${total.redemptionRate}%`} loading={!stats} />
      </div>
      <p className="text-xs text-text-secondary">Measured from your send log. Replies, bookings and revenue are not tracked for these messages yet.</p>
    </div>
  );
}
