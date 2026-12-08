/**
 * Staff — /staff/enterprise-risks (wrapped in <StaffRoute>).
 *
 * Enterprise risk register: strategic, financial, legal, vendor, people and reputational risks with an owner,
 * likelihood and impact (1-5), score (likelihood x impact), mitigation and next review date. Overdue reviews are
 * highlighted here and announced to staff by the database job `enterprise_risks_check_overdue`. Staff-only (RLS); the
 * UI gate is a convenience. It starts empty: it records the risks staff enter, nothing is pre-filled.
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { ShieldAlert, WifiOff } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input, Textarea } from '@/components/ui/Input';
import { EmptyState, EmptyStateError } from '@/components/EmptyState';
import { SkeletonCardList } from '@/components/Skeleton';
import { Badge } from '@/components/trust-pack/ui';
import { useToast } from '@/contexts/ToastContext';
import { fetchRisks, markReviewed, saveRisk } from '@/lib/enterpriseRisksApi';
import {
  CATEGORY_LABEL, DEFAULT_FILTER, ERROR_MESSAGES, IMPACT_LABEL, LIKELIHOOD_LABEL, RISK_CATEGORIES, RISK_STATUSES,
  REVIEW_INTERVAL_DEFAULT_DAYS, STATUS_LABEL, addDays, countOverdue, daysOverdue, emptyDraft, filterRisks, riskScore, risksToCsv,
  sortRisks, toDraft, todayUtc, validateDraft, validateNextReview,
  type Draft, type DraftErrors, type RiskFilter, type RiskRow,
} from '@/lib/enterpriseRisks';
import { downloadCsvFile } from '@/lib/registerCsv';

type Load = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; rows: RiskRow[] };
type Panel = { kind: 'none' } | { kind: 'edit'; draft: Draft } | { kind: 'review'; row: RiskRow };

const SELECT_CLASS = 'focus-ring min-h-11 w-full rounded-control border border-border bg-bg-primary px-3 text-sm text-text-primary';
const SCALE = [1, 2, 3, 4, 5] as const;

function SelectField({ id, label, value, onChange, error, children }: { id: string; label: string; value: string; onChange: (v: string) => void; error?: string; children: ReactNode }) {
  return (
    <div className="w-full">
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-text-primary">{label}</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-error` : undefined} className={SELECT_CLASS}>{children}</select>
      {error && <p id={`${id}-error`} role="alert" className="mt-1.5 text-xs text-danger">{error}</p>}
    </div>
  );
}

function EditPanel({ initial, today, onCancel, onSaved }: { initial: Draft; today: string; onCancel: () => void; onSaved: (r: RiskRow) => void }) {
  const { toast } = useToast();
  const uid = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [d, setD] = useState<Draft>(initial);
  const [errors, setErrors] = useState<DraftErrors>({});
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const idOf = (k: keyof Draft) => `${uid}-${k}`;
  const isNew = initial.id === '';
  const initialReview = isNew ? undefined : initial.next_review_date;
  const score = riskScore(Number(d.likelihood), Number(d.impact));

  useEffect(() => { headingRef.current?.focus(); }, []);

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => {
    const next = { ...d, [k]: v };
    setD(next);
    if (submitted) setErrors(validateDraft(next, today, initialReview));
  };
  const msg = (k: keyof Draft) => (errors[k] ? ERROR_MESSAGES[errors[k] as keyof typeof ERROR_MESSAGES] : undefined);

  async function submit() {
    if (busy) return;
    const found = validateDraft(d, today, initialReview);
    setSubmitted(true);
    setErrors(found);
    const first = Object.keys(found)[0] as keyof Draft | undefined;
    if (first) { document.getElementById(idOf(first))?.focus(); return; }
    setBusy(true);
    try {
      const saved = await saveRisk(d);
      toast(`${saved.title} saved`, 'success');
      onSaved(saved);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not save. Try again.', 'error');
    } finally {
      setBusy(false);
    }
  }

  const errorCount = Object.keys(errors).length;

  return (
    <section aria-labelledby={`${uid}-title`} className="mb-6">
      <Card padding="md" interactive={false}>
        <h2 id={`${uid}-title`} ref={headingRef} tabIndex={-1} className="mb-4 text-lg font-semibold text-text-primary focus:outline-none">
          {isNew ? 'Add risk' : `Edit ${initial.title}`}
        </h2>
        {errorCount > 0 && (
          <p role="alert" className="mb-4 rounded-inset border border-danger/30 bg-danger-subtle p-3 text-sm text-danger">
            {errorCount === 1 ? 'Fix 1 field to save.' : `Fix ${errorCount} fields to save.`}
          </p>
        )}
        <form noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }} className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Input id={idOf('title')} label="Risk" value={d.title} onChange={(e) => set('title', e.target.value)} error={msg('title')} maxLength={200} autoComplete="off" />
          </div>
          <SelectField id={idOf('category')} label="Category" value={d.category} onChange={(v) => set('category', v)} error={msg('category')}>
            <option value="">Choose…</option>
            {RISK_CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}
          </SelectField>
          <Input id={idOf('owner')} label="Owner (person or role)" value={d.owner} onChange={(e) => set('owner', e.target.value)} error={msg('owner')} maxLength={120} autoComplete="off" />
          <SelectField id={idOf('likelihood')} label="Likelihood" value={d.likelihood} onChange={(v) => set('likelihood', v)} error={msg('likelihood')}>
            <option value="">Choose…</option>
            {SCALE.map((n) => <option key={n} value={String(n)}>{n} – {LIKELIHOOD_LABEL[n]}</option>)}
          </SelectField>
          <SelectField id={idOf('impact')} label="Impact" value={d.impact} onChange={(v) => set('impact', v)} error={msg('impact')}>
            <option value="">Choose…</option>
            {SCALE.map((n) => <option key={n} value={String(n)}>{n} – {IMPACT_LABEL[n]}</option>)}
          </SelectField>
          <p className="text-sm text-text-secondary sm:col-span-2" aria-live="polite">
            Score (likelihood × impact): <strong className="text-text-primary">{score ?? '—'}</strong>
          </p>
          <SelectField id={idOf('status')} label="Status" value={d.status} onChange={(v) => set('status', v)} error={msg('status')}>
            {RISK_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
          </SelectField>
          <Input id={idOf('next_review_date')} label="Next review date" type="date" value={d.next_review_date} onChange={(e) => set('next_review_date', e.target.value)} error={msg('next_review_date')} />
          <div className="sm:col-span-2">
            <Textarea id={idOf('mitigation')} label="Mitigation" rows={3} value={d.mitigation} onChange={(e) => set('mitigation', e.target.value)} error={msg('mitigation')} helperText="Required for Mitigating and Accepted (for Accepted, write the reason)." />
          </div>
          <div className="sm:col-span-2">
            <Textarea id={idOf('description')} label="Description" rows={3} value={d.description} onChange={(e) => set('description', e.target.value)} error={msg('description')} />
          </div>
          <div className="flex flex-wrap gap-3 sm:col-span-2">
            <Button type="submit" loading={busy} loadingLabel="Saving">Save</Button>
            <Button type="button" variant="secondary" onClick={onCancel} disabled={busy}>Cancel</Button>
          </div>
        </form>
      </Card>
    </section>
  );
}

function ReviewPanel({ row, today, onCancel, onDone }: { row: RiskRow; today: string; onCancel: () => void; onDone: () => void }) {
  const { toast } = useToast();
  const uid = useId();
  const [next, setNext] = useState(addDays(today, REVIEW_INTERVAL_DEFAULT_DAYS) ?? '');
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (busy) return;
    const bad = validateNextReview(next, today);
    if (bad) { setError(ERROR_MESSAGES[bad]); return; }
    setError(undefined);
    setBusy(true);
    try {
      await markReviewed(row.id, next.trim());
      toast(`Review recorded for ${row.title}`, 'success');
      onDone();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not record the review.', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby={`${uid}-title`} className="mb-6">
      <Card padding="md" interactive={false}>
        <h2 id={`${uid}-title`} className="mb-2 text-lg font-semibold text-text-primary">Mark reviewed: {row.title}</h2>
        <p className="mb-4 text-sm text-text-secondary">
          Records that the review happened today and sets when the next one is due. Update the likelihood, impact or mitigation first, with Edit, if the review changed them.
          The date below is only a suggestion ({REVIEW_INTERVAL_DEFAULT_DAYS} days). TODO(owner): your review interval.
        </p>
        <form noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }} className="flex flex-wrap items-end gap-3">
          <Input id={`${uid}-next`} label="Next review date" type="date" value={next} onChange={(e) => setNext(e.target.value)} error={error} />
          <Button type="submit" loading={busy} loadingLabel="Saving">Record review</Button>
          <Button type="button" variant="secondary" onClick={onCancel} disabled={busy}>Cancel</Button>
        </form>
      </Card>
    </section>
  );
}

export function StaffEnterpriseRisksPage() {
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [panel, setPanel] = useState<Panel>({ kind: 'none' });
  const [filter, setFilter] = useState<RiskFilter>(DEFAULT_FILTER);
  const today = useMemo(() => todayUtc(), []);
  const filterId = useId();

  const reload = useCallback(async () => {
    setLoad({ kind: 'loading' });
    try { setLoad({ kind: 'ready', rows: await fetchRisks() }); } catch { setLoad({ kind: 'error' }); }
  }, []);
  useEffect(() => { void reload(); }, [reload]);

  const rows = load.kind === 'ready' ? load.rows : [];
  const overdue = useMemo(() => countOverdue(rows, today), [rows, today]);
  const shown = useMemo(() => sortRisks(filterRisks(rows, filter, today), today), [rows, filter, today]);

  const upsertRow = (saved: RiskRow) =>
    setLoad((p) => {
      if (p.kind !== 'ready') return p;
      return { kind: 'ready', rows: p.rows.some((x) => x.id === saved.id) ? p.rows.map((x) => (x.id === saved.id ? saved : x)) : [...p.rows, saved] };
    });

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      <header className="mb-6">
        <h1 className="text-2xl font-semibold text-text-primary">Enterprise risk register</h1>
        <p className="mt-1 text-sm text-text-secondary">Strategic, financial, legal, vendor, people and reputational risks. Score is likelihood × impact, each 1 to 5. Staff are alerted when a review is overdue.</p>
        <p role="note" className="mt-3 rounded-inset border border-border bg-bg-secondary p-3 text-sm text-text-secondary">
          This register holds only what staff enter. The scoring method is not yet approved, and no risk levels (low, medium, high) are defined. TODO(owner): approve the
          method and the review interval.
        </p>
      </header>

      {load.kind === 'loading' && <div aria-busy="true"><span role="status" className="sr-only">Loading risks</span><SkeletonCardList count={2} rows={3} /></div>}

      {load.kind === 'error' && (
        <EmptyStateError icon={WifiOff} title="Couldn't load risks" description="Check your connection, or that you are signed in as staff, then try again." onRetry={() => void reload()} />
      )}

      {load.kind === 'ready' && (
        <>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div role="status" aria-live="polite" className="text-sm text-text-secondary">
              {overdue === 0 ? 'No review is overdue.' : `${overdue} ${overdue === 1 ? 'review is' : 'reviews are'} overdue.`}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="xs" onClick={() => setPanel({ kind: 'edit', draft: emptyDraft() })}>Add risk</Button>
              <Button size="xs" variant="secondary" disabled={rows.length === 0} onClick={() => downloadCsvFile(`enterprise-risks-${today}.csv`, risksToCsv(rows, today))}>Export CSV</Button>
            </div>
          </div>

          {panel.kind === 'edit' && (
            <EditPanel key={panel.draft.id || 'new'} initial={panel.draft} today={today} onCancel={() => setPanel({ kind: 'none' })} onSaved={(saved) => { upsertRow(saved); setPanel({ kind: 'none' }); }} />
          )}
          {panel.kind === 'review' && (
            <ReviewPanel key={panel.row.id} row={panel.row} today={today} onCancel={() => setPanel({ kind: 'none' })} onDone={() => { setPanel({ kind: 'none' }); void reload(); }} />
          )}

          {rows.length === 0 ? (
            <EmptyState icon={ShieldAlert} title="No risks yet" description="Add the first risk. Nothing is pre-filled." />
          ) : (
            <>
              <div className="mb-4 grid gap-3 sm:grid-cols-4 sm:items-end">
                <SelectField id={`${filterId}-cat`} label="Filter by category" value={filter.category} onChange={(v) => setFilter((f) => ({ ...f, category: v as RiskFilter['category'] }))}>
                  <option value="all">All categories</option>
                  {RISK_CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}
                </SelectField>
                <SelectField id={`${filterId}-status`} label="Filter by status" value={filter.status} onChange={(v) => setFilter((f) => ({ ...f, status: v as RiskFilter['status'] }))}>
                  <option value="not_closed">Not closed</option>
                  <option value="all">All statuses</option>
                  {RISK_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
                </SelectField>
                <label className="flex min-h-11 items-center gap-2 text-sm text-text-primary">
                  <input type="checkbox" className="focus-ring h-4 w-4" checked={filter.overdueOnly} onChange={(e) => setFilter((f) => ({ ...f, overdueOnly: e.target.checked }))} />
                  Overdue reviews only
                </label>
              </div>

              {shown.length === 0 ? (
                <EmptyState icon={ShieldAlert} title="No risks match these filters" variant="no-results" onClearFilters={() => setFilter(DEFAULT_FILTER)} />
              ) : (
                <div className="overflow-x-auto rounded-inset border border-border">
                  <table className="w-full text-start text-sm">
                    <caption className="sr-only">Enterprise risks, overdue reviews first, then highest score</caption>
                    <thead className="bg-bg-secondary text-text-secondary">
                      <tr>
                        {['Risk', 'Category', 'Owner', 'Likelihood', 'Impact', 'Score', 'Status', 'Next review', ''].map((h, i) => (
                          <th key={i} scope="col" className="whitespace-nowrap px-3 py-2 text-start font-medium">{h || <span className="sr-only">Actions</span>}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {shown.map((r) => {
                        const late = daysOverdue(r, today);
                        return (
                          <tr key={r.id}>
                            <th scope="row" className="px-3 py-2 text-start font-medium text-text-primary">{r.title}</th>
                            <td className="px-3 py-2 text-text-primary">{CATEGORY_LABEL[r.category]}</td>
                            <td className="px-3 py-2 text-text-primary">{r.owner}</td>
                            <td className="px-3 py-2 text-text-primary">{r.likelihood}</td>
                            <td className="px-3 py-2 text-text-primary">{r.impact}</td>
                            <td className="px-3 py-2 font-medium text-text-primary">{r.score}</td>
                            <td className="px-3 py-2 text-text-primary">{STATUS_LABEL[r.status]}</td>
                            <td className="whitespace-nowrap px-3 py-2 text-text-primary">
                              {r.next_review_date}{' '}
                              {late > 0 && <Badge tone="bad">{`Overdue ${late} ${late === 1 ? 'day' : 'days'}`}</Badge>}
                            </td>
                            <td className="whitespace-nowrap px-3 py-2 text-end">
                              <Button size="xs" variant="secondary" onClick={() => setPanel({ kind: 'edit', draft: toDraft(r) })} aria-label={`Edit ${r.title}`}>Edit</Button>{' '}
                              <Button size="xs" variant="secondary" onClick={() => setPanel({ kind: 'review', row: r })} aria-label={`Mark ${r.title} reviewed`}>Mark reviewed</Button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </>
      )}
    </main>
  );
}
