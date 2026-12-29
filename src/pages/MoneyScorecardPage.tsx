import { useState, type FormEvent } from 'react';
import { ShieldAlert } from 'lucide-react';
import { DashboardLayout } from '@/components/DashboardNav';
import { EmptyState } from '@/components/EmptyState';
import { SkeletonCardList } from '@/components/Skeleton';
import { LoadError, useLoader } from '@/components/commissions/shared';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { DataTable, type DataTableColumn } from '@/components/ui/DataTable';
import { Input, Textarea } from '@/components/ui/Input';
import { PageHeader } from '@/components/ui/PageHeader';
import { Select } from '@/components/ui/Select';
import { Stat } from '@/components/ui/Stat';
import { useAuth } from '@/contexts/AuthContext';
import {
  LIKELIHOODS, STATUSES, deleteEntry, fetchEntries, saveEntry, scoreChecks,
  type Entry, type EntryDraft, type EntryKind, type Status,
} from '@/lib/backofficeScorecard';

const TITLE = 'Money back-office scorecard';
const CHIP: Record<Status, string> = {
  PASS: 'bg-success/10 text-success',
  FAIL: 'bg-danger/10 text-danger',
  'NOT RUN': 'bg-warning/10 text-warning',
  DEFERRED: 'bg-bg-secondary text-text-secondary',
};
const SECTIONS: Record<EntryKind, { heading: string; add: string; prefix: string; area?: string; title: string; detail: string; signal?: string }> = {
  check: { heading: 'Checks', add: 'Add check', prefix: 'C', area: 'Area', title: 'Item', detail: 'Evidence' },
  risk: { heading: 'Premortem: six months later it failed. Why?', add: 'Add risk', prefix: 'R', title: 'Cause', detail: 'Prevention in design', signal: 'Early warning' },
  step: { heading: 'Implementation plan', add: 'Add step', prefix: 'S', area: 'Action', title: 'Project file', detail: 'Responsibility' },
};

const blank = (kind: EntryKind): EntryDraft => ({
  kind, area: '', title: '', detail: '', signal: '',
  status: kind === 'check' ? 'NOT RUN' : null,
  likelihood: kind === 'risk' ? 'Medium' : null,
});
const pct = (n: number | null) => (n === null ? '—' : `${Math.round(n)}%`);
const message = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong. Try again.');

function Section({ kind, entries, onChanged }: { kind: EntryKind; entries: Entry[]; onChanged: () => void }) {
  const meta = SECTIONS[kind];
  const [editing, setEditing] = useState<{ id?: string; draft: EntryDraft } | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Status | 'All'>('All');

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      setEditing(null);
      setRemoving(null);
      onChanged();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  const set = (patch: Partial<EntryDraft>) => setEditing((c) => c && { ...c, draft: { ...c.draft, ...patch } });
  const needsEvidence = editing?.draft.status === 'PASS' && !editing.draft.detail.trim();

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!editing || !editing.draft.title.trim() || needsEvidence) return;
    void run(() => saveEntry(editing.draft, editing.id));
  }

  // IDs follow creation order, so filtering never renumbers a row.
  const ids = new Map(entries.map((r, i) => [r.id, `${meta.prefix}-${String(i + 1).padStart(2, '0')}`]));
  const rows = filter === 'All' ? entries : entries.filter((r) => r.status === filter);

  const columns: DataTableColumn<Entry>[] = [
    { key: 'id', header: 'ID', cell: (r) => <span className="whitespace-nowrap">{ids.get(r.id)}</span> },
    ...(meta.area ? [{ key: 'area', header: meta.area, cell: (r: Entry) => r.area }] : []),
    { key: 'title', header: meta.title, cell: (r) => r.title },
    ...(kind === 'check' ? [{ key: 'status', header: 'Status', cell: (r: Entry) => r.status && <span className={`whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-semibold ${CHIP[r.status]}`}>{r.status}</span> }] : []),
    ...(kind === 'risk' ? [{ key: 'likelihood', header: 'Likelihood', cell: (r: Entry) => r.likelihood }] : []),
    { key: 'detail', header: meta.detail, cell: (r) => r.detail },
    ...(meta.signal ? [{ key: 'signal', header: meta.signal, cell: (r: Entry) => r.signal }] : []),
    {
      key: 'actions',
      header: 'Actions',
      cell: (r) => (
        <div className="flex gap-1">
          {removing === r.id ? (
            <>
              <Button variant="danger" size="xs" disabled={busy} onClick={() => void run(() => deleteEntry(r.id))}>Confirm delete</Button>
              <Button variant="ghost" size="xs" onClick={() => setRemoving(null)}>Keep</Button>
            </>
          ) : (
            <>
              <Button variant="ghost" size="xs" aria-label={`Edit ${ids.get(r.id)}`} onClick={() => setEditing({ id: r.id, draft: { kind: r.kind, area: r.area, title: r.title, status: r.status, likelihood: r.likelihood, detail: r.detail, signal: r.signal } })}>Edit</Button>
              <Button variant="ghost" size="xs" aria-label={`Delete ${ids.get(r.id)}`} onClick={() => setRemoving(r.id)}>Delete</Button>
            </>
          )}
        </div>
      ),
    },
  ];

  return (
    <Card interactive={false} padding="sm" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-text-primary">{meta.heading}</h2>
        <Button variant="secondary" size="sm" onClick={() => setEditing({ draft: blank(kind) })}>{meta.add}</Button>
      </div>

      {kind === 'check' && (
        <div role="group" aria-label="Filter by status" className="flex flex-wrap gap-1">
          {(['All', ...STATUSES] as const).map((s) => (
            <Button key={s} variant={filter === s ? 'secondary' : 'ghost'} size="xs" aria-pressed={filter === s} onClick={() => setFilter(s)}>{s}</Button>
          ))}
        </div>
      )}

      {editing && (
        <form key={editing.id ?? 'new'} onSubmit={submit} className="grid gap-3 rounded-lg border border-border p-3 sm:grid-cols-2">
          <Input id={`${kind}-title`} label={meta.title} required maxLength={300} autoFocus value={editing.draft.title} onChange={(e) => set({ title: e.target.value })} />
          {meta.area && <Input id={`${kind}-area`} label={meta.area} maxLength={120} value={editing.draft.area} onChange={(e) => set({ area: e.target.value })} />}
          {kind === 'check' && (
            <Select label="Status" value={editing.draft.status ?? 'NOT RUN'} onChange={(e) => set({ status: e.target.value as Status })}>
              {STATUSES.map((s) => <option key={s}>{s}</option>)}
            </Select>
          )}
          {kind === 'risk' && (
            <Select label="Likelihood" value={editing.draft.likelihood ?? 'Medium'} onChange={(e) => set({ likelihood: e.target.value as Entry['likelihood'] })}>
              {LIKELIHOODS.map((s) => <option key={s}>{s}</option>)}
            </Select>
          )}
          {meta.signal && <Input id={`${kind}-signal`} label={meta.signal} maxLength={300} value={editing.draft.signal} onChange={(e) => set({ signal: e.target.value })} />}
          <div className="sm:col-span-2">
            <Textarea id={`${kind}-detail`} label={meta.detail} maxLength={2000} value={editing.draft.detail} error={needsEvidence ? 'PASS needs evidence.' : undefined} onChange={(e) => set({ detail: e.target.value })} />
          </div>
          <div className="flex gap-2 sm:col-span-2">
            <Button type="submit" size="sm" loading={busy} disabled={needsEvidence || !editing.draft.title.trim()}>Save</Button>
            <Button variant="ghost" size="sm" onClick={() => setEditing(null)}>Cancel</Button>
          </div>
        </form>
      )}

      {error && <p role="alert" className="text-sm text-danger">{error}</p>}

      <DataTable caption={meta.heading} columns={columns} rows={rows} getRowId={(r) => r.id} minWidth={720}
        empty={<p className="py-4 text-sm text-text-secondary">{entries.length ? 'No rows with this status.' : `Nothing here yet. Use “${meta.add}” to start.`}</p>} />
    </Card>
  );
}

export function MoneyScorecardPage() {
  const { isOwner, permissions } = useAuth();
  const canView = isOwner || permissions.can_view_billing;
  const [version, setVersion] = useState(0);
  const list = useLoader<Entry[]>(async () => (canView ? fetchEntries() : []), [canView, version]);
  const entries = list.data ?? [];
  const score = scoreChecks(entries);

  return (
    <DashboardLayout activeLabel="Money Back-office">
      <div className="mx-auto max-w-6xl space-y-4 px-1 py-4 sm:px-4">
        <PageHeader title={TITLE} context="A status is PASS only when a check ran and its evidence is listed." />
        {!canView ? (
          <EmptyState icon={ShieldAlert} title="This scorecard is restricted" description="Ask your account owner for billing access." />
        ) : list.error ? (
          <LoadError message={list.error} onRetry={() => setVersion((v) => v + 1)} />
        ) : list.loading && !list.data ? (
          <SkeletonCardList />
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-3">
              <Stat label="Evaluable score (PASS of PASS + FAIL)" value={pct(score.evaluable)} />
              <Stat label="Unevaluated coverage (NOT RUN + DEFERRED)" value={pct(score.coverage)} />
              <Stat label="Claim" value={score.enterprise ? 'Enterprise' : 'Not claimed'} />
            </div>
            <p className="text-sm text-text-secondary">Enterprise level is claimed only when unevaluated coverage is under 20% and the evaluable score is 90 or more.</p>
            {(Object.keys(SECTIONS) as EntryKind[]).map((kind) => (
              <Section key={kind} kind={kind} entries={entries.filter((e) => e.kind === kind)} onChanged={() => setVersion((v) => v + 1)} />
            ))}
            <p className="text-sm text-text-secondary">Total checks: {score.total}. {score.pass} passed, {score.fail} failed, {score.notRun} not run, {score.deferred} deferred.</p>
          </>
        )}
      </div>
    </DashboardLayout>
  );
}
