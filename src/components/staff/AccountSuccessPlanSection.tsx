import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/Skeleton';
import { useToast } from '@/contexts/ToastContext';
import { closePlanGoal, createPlanGoal, listPlanGoals, measureMetric, updatePlanGoal } from '@/lib/successPlanApi';
import {
  CLOSE_STATUSES, EMPTY_DRAFT, GOAL_MAX, METRICS, NOTE_MAX, PLAN_WINDOW_DAYS, REVIEW_NOTE_MAX,
  describePlanError, formatMetricValue, metricDef, parseValueInput, progressPct, reviewState,
  validateDraft, validateGoalText, validateReviewDate, valueToInput,
  type DraftField, type GoalDraft, type MetricKey, type PlanGoal,
} from '@/lib/successPlan';

const INPUT = 'focus-ring w-full rounded-lg border border-border bg-bg-secondary px-2 py-2 text-sm text-text-primary';

function Field({ id, label, error, hint, children }: { id: string; label: string; error?: string; hint?: string; children: ReactNode }) {
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-xs font-medium text-text-primary">{label}</label>
      {children}
      {hint && !error && <p id={`${id}-hint`} className="text-xs text-text-secondary">{hint}</p>}
      {error && <p id={`${id}-err`} role="alert" className="text-xs text-danger">{error}</p>}
    </div>
  );
}

function CreateForm({ accountId, onCreated, onCancel }: { accountId: string; onCreated: () => void; onCancel: () => void }) {
  const uid = useId();
  const { toast } = useToast();
  const [draft, setDraft] = useState<GoalDraft>(EMPTY_DRAFT);
  const [errors, setErrors] = useState<Partial<Record<DraftField, string>>>({});
  const [busy, setBusy] = useState<'save' | 'measure' | null>(null);
  const set = (k: DraftField) => (e: { target: { value: string } }) => setDraft((d) => ({ ...d, [k]: e.target.value }));
  const def = draft.metricKey ? metricDef(draft.metricKey) : undefined;
  const id = (k: string) => `${uid}-${k}`;
  const attrs = (k: DraftField) => ({ id: id(k), 'aria-invalid': errors[k] ? true : undefined, 'aria-describedby': errors[k] ? `${id(k)}-err` : undefined });

  const useCurrent = async () => {
    const ccy = draft.currency.trim().toUpperCase();
    if (!def) return setErrors({ metricKey: 'Choose a metric first.' });
    if (def.unit === 'cents' && !/^[A-Z]{3}$/.test(ccy)) return setErrors({ currency: 'Enter the currency first.' });
    setBusy('measure');
    try {
      const v = await measureMetric(accountId, def.key, def.unit === 'cents' ? ccy : null);
      setDraft((d) => ({
        ...d,
        baseline: valueToInput(def.key, v),
        baselineNote: d.baselineNote || `Measured from the value ledger (trailing ${PLAN_WINDOW_DAYS} days) on ${new Date().toISOString().slice(0, 10)}.`,
      }));
      setErrors({});
    } catch (err) { toast(describePlanError(err), 'error'); } finally { setBusy(null); }
  };

  const submit = async () => {
    const r = validateDraft(draft, new Date());
    if (!r.ok) { setErrors(r.errors); return; }
    setErrors({});
    setBusy('save');
    try {
      await createPlanGoal(accountId, r.value);
      toast('Goal added.', 'success');
      onCreated();
    } catch (err) { toast(describePlanError(err), 'error'); } finally { setBusy(null); }
  };

  return (
    <div role="group" aria-label="Add a goal" className="space-y-3 rounded-xl border border-border bg-bg-tertiary p-4">
      <Field id={id('goal')} label="Goal" error={errors.goal} hint="What the customer is trying to achieve, in your words.">
        <textarea {...attrs('goal')} className={INPUT} rows={2} maxLength={GOAL_MAX} value={draft.goal} onChange={set('goal')} />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id={id('metricKey')} label="Metric" error={errors.metricKey} hint={`Read live from the value ledger, trailing ${PLAN_WINDOW_DAYS} days.`}>
          <select {...attrs('metricKey')} className={INPUT} value={draft.metricKey} onChange={set('metricKey')}>
            <option value="">Choose…</option>
            {METRICS.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
          </select>
        </Field>
        {def?.unit === 'cents' && (
          <Field id={id('currency')} label="Currency" error={errors.currency} hint="3-letter code. Currencies are never mixed.">
            <input {...attrs('currency')} className={INPUT} maxLength={3} autoCapitalize="characters" value={draft.currency} onChange={set('currency')} />
          </Field>
        )}
        <Field id={id('baseline')} label={def?.unit === 'minutes' ? 'Baseline (minutes)' : 'Baseline'} error={errors.baseline}>
          <input {...attrs('baseline')} className={INPUT} inputMode="decimal" value={draft.baseline} onChange={set('baseline')} />
        </Field>
        <Field id={id('target')} label={def?.unit === 'minutes' ? 'Target (minutes)' : 'Target'} error={errors.target}>
          <input {...attrs('target')} className={INPUT} inputMode="decimal" value={draft.target} onChange={set('target')} />
        </Field>
        <Field id={id('reviewDate')} label="Review date" error={errors.reviewDate}>
          <input {...attrs('reviewDate')} type="date" className={INPUT} value={draft.reviewDate} onChange={set('reviewDate')} />
        </Field>
      </div>
      <Field id={id('baselineNote')} label="Baseline note (optional)" error={errors.baselineNote}>
        <input {...attrs('baselineNote')} className={INPUT} maxLength={NOTE_MAX} value={draft.baselineNote} onChange={set('baselineNote')} />
      </Field>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={() => void submit()} loading={busy === 'save'} disabled={busy !== null}>Add goal</Button>
        <Button size="sm" variant="secondary" onClick={() => void useCurrent()} loading={busy === 'measure'} disabled={busy !== null}>Use current value as baseline</Button>
        <Button size="sm" variant="ghost" onClick={onCancel} disabled={busy !== null}>Cancel</Button>
      </div>
    </div>
  );
}

function GoalRow({ goal, onChanged }: { goal: PlanGoal; onChanged: () => void }) {
  const uid = useId();
  const { toast } = useToast();
  const [mode, setMode] = useState<'view' | 'edit' | 'close'>('view');
  const [text, setText] = useState(goal.goal);
  const [target, setTarget] = useState(valueToInput(goal.metricKey, goal.target));
  const [date, setDate] = useState(goal.reviewDate);
  const [status, setStatus] = useState<(typeof CLOSE_STATUSES)[number]>('achieved');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const def = metricDef(goal.metricKey)!;
  const pct = progressPct(goal);
  const review = reviewState(goal.reviewDate, new Date());
  const fmt = (v: number) => formatMetricValue(goal.metricKey, v, goal.currency);

  const save = async () => {
    const t = parseValueInput(goal.metricKey, target);
    const e = validateGoalText(text) ?? (t === null ? 'Enter a valid target.' : t <= goal.baseline ? 'The target must be higher than the baseline.' : null)
      ?? (date !== goal.reviewDate ? validateReviewDate(date, new Date()) : null);
    if (e || t === null) { setError(e); return; }
    setError(null); setBusy(true);
    try { await updatePlanGoal(goal.id, text.trim(), t, date); toast('Goal updated.', 'success'); onChanged(); }
    catch (err) { setError(describePlanError(err)); } finally { setBusy(false); }
  };
  const close = async () => {
    if (note.trim().length > REVIEW_NOTE_MAX) { setError(`Keep the note under ${REVIEW_NOTE_MAX} characters.`); return; }
    setError(null); setBusy(true);
    try { await closePlanGoal(goal.id, status, note.trim() || null); toast('Goal closed.', 'success'); onChanged(); }
    catch (err) { setError(describePlanError(err)); } finally { setBusy(false); }
  };

  return (
    <li className="space-y-2 py-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-medium text-text-primary">{goal.goal}</p>
          <p className="text-xs text-text-secondary">{def.label}{goal.currency ? ` · ${goal.currency}` : ''}</p>
        </div>
        <p className={`text-xs font-medium ${review.kind === 'overdue' ? 'text-danger' : 'text-text-secondary'}`}>
          {review.kind === 'overdue' ? `Review overdue by ${review.days} day${review.days === 1 ? '' : 's'}`
            : review.kind === 'today' ? 'Review today' : `Review in ${review.days} day${review.days === 1 ? '' : 's'}`} · {goal.reviewDate}
        </p>
      </div>
      <dl className="grid grid-cols-3 gap-2 text-xs">
        <div><dt className="text-text-secondary">Baseline</dt><dd className="font-medium text-text-primary">{fmt(goal.baseline)}</dd></div>
        <div><dt className="text-text-secondary">Now ({PLAN_WINDOW_DAYS} days)</dt><dd className="font-medium text-text-primary">{goal.current === null ? 'Unavailable' : fmt(goal.current)}</dd></div>
        <div><dt className="text-text-secondary">Target</dt><dd className="font-medium text-text-primary">{fmt(goal.target)}</dd></div>
      </dl>
      {pct !== null && (
        <div role="progressbar" aria-label={`Progress toward target: ${goal.goal}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} className="h-2 overflow-hidden rounded-full bg-bg-tertiary">
          <div className="h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
        </div>
      )}
      {goal.baselineNote && <p className="text-xs text-text-secondary">Baseline: {goal.baselineNote}</p>}

      {mode === 'edit' && (
        <div className="space-y-2 rounded-xl border border-border bg-bg-tertiary p-3">
          <label htmlFor={`${uid}-g`} className="block text-xs font-medium text-text-primary">Goal</label>
          <textarea id={`${uid}-g`} className={INPUT} rows={2} maxLength={GOAL_MAX} value={text} onChange={(e) => setText(e.target.value)} />
          <label htmlFor={`${uid}-t`} className="block text-xs font-medium text-text-primary">{def.unit === 'minutes' ? 'Target (minutes)' : 'Target'}</label>
          <input id={`${uid}-t`} className={INPUT} inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} />
          <label htmlFor={`${uid}-d`} className="block text-xs font-medium text-text-primary">Review date</label>
          <input id={`${uid}-d`} type="date" className={INPUT} value={date} onChange={(e) => setDate(e.target.value)} />
          <p className="text-xs text-text-secondary">Metric, currency and baseline can’t be changed. Close this goal and add a new one instead.</p>
          <div className="flex gap-2">
            <Button size="sm" onClick={() => void save()} loading={busy} disabled={busy}>Save</Button>
            <Button size="sm" variant="ghost" onClick={() => { setMode('view'); setError(null); }} disabled={busy}>Cancel</Button>
          </div>
        </div>
      )}
      {mode === 'close' && (
        <div className="space-y-2 rounded-xl border border-border bg-bg-tertiary p-3">
          <label htmlFor={`${uid}-s`} className="block text-xs font-medium text-text-primary">Outcome</label>
          <select id={`${uid}-s`} className={INPUT} value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
            {CLOSE_STATUSES.map((s) => <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>)}
          </select>
          <label htmlFor={`${uid}-n`} className="block text-xs font-medium text-text-primary">Review note (optional)</label>
          <textarea id={`${uid}-n`} className={INPUT} rows={2} maxLength={REVIEW_NOTE_MAX} value={note} onChange={(e) => setNote(e.target.value)} />
          <p className="text-xs text-text-secondary">Closing is permanent.</p>
          <div className="flex gap-2">
            <Button size="sm" onClick={() => void close()} loading={busy} disabled={busy}>Close goal</Button>
            <Button size="sm" variant="ghost" onClick={() => { setMode('view'); setError(null); }} disabled={busy}>Cancel</Button>
          </div>
        </div>
      )}
      {error && <p role="alert" className="text-xs text-danger">{error}</p>}
      {mode === 'view' && (
        <div className="flex gap-2">
          <Button size="sm" variant="secondary" onClick={() => setMode('edit')}>Edit</Button>
          <Button size="sm" variant="ghost" onClick={() => setMode('close')}>Close goal…</Button>
        </div>
      )}
    </li>
  );
}

/** Goals, baseline, target and review date for one account, measured against the value ledger. */
export function AccountSuccessPlanSection({ accountId }: { accountId: string }) {
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [goals, setGoals] = useState<PlanGoal[]>([]);
  const [adding, setAdding] = useState(false);
  const req = useRef(0);

  const load = useCallback(async () => {
    const id = ++req.current;
    try {
      const rows = await listPlanGoals(accountId);
      if (id === req.current) { setGoals(rows); setState('ready'); }
    } catch { if (id === req.current) setState('error'); }
  }, [accountId]);

  useEffect(() => { setState('loading'); setAdding(false); void load(); return () => { req.current++; }; }, [load]);

  if (state === 'loading') {
    return <Card className="space-y-3 p-5 hover:translate-y-0" aria-busy="true"><Skeleton className="h-4 w-40" /><Skeleton className="h-16 w-full" /></Card>;
  }
  if (state === 'error') {
    return (
      <Card className="space-y-2 p-5 hover:translate-y-0">
        <p role="alert" className="text-xs text-text-secondary">The success plan couldn’t be loaded for this account.</p>
        <Button size="sm" variant="secondary" onClick={() => { setState('loading'); void load(); }}>Try again</Button>
      </Card>
    );
  }

  const active = goals.filter((g) => g.status === 'active');
  const closed = goals.filter((g) => g.status !== 'active');
  const changed = () => { setAdding(false); void load(); };
  return (
    <Card className="space-y-3 p-5 hover:translate-y-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-text-primary">Success plan</h3>
        {!adding && <Button size="sm" variant="secondary" onClick={() => setAdding(true)}>Add goal</Button>}
      </div>
      {adding && <CreateForm accountId={accountId} onCreated={changed} onCancel={() => setAdding(false)} />}
      {active.length === 0 && !adding && (
        <p className="text-xs text-text-secondary">No goals yet. Goals are written by staff with the customer; none are generated.</p>
      )}
      {active.length > 0 && <ul className="divide-y divide-border" aria-label="Active goals">{active.map((g) => <GoalRow key={g.id} goal={g} onChanged={changed} />)}</ul>}
      {closed.length > 0 && (
        <details>
          <summary className="focus-ring cursor-pointer rounded text-xs font-medium text-text-secondary">Closed goals ({closed.length})</summary>
          <ul className="mt-2 divide-y divide-border">
            {closed.map((g) => (
              <li key={g.id} className="space-y-1 py-2 text-xs">
                <p className="font-medium text-text-primary">{g.goal}</p>
                <p className="text-text-secondary">
                  {g.status[0].toUpperCase() + g.status.slice(1)} · {metricDef(g.metricKey)?.label} · {formatMetricValue(g.metricKey, g.baseline, g.currency)} → {formatMetricValue(g.metricKey, g.target, g.currency)}
                  {g.closedAt ? ` · closed ${g.closedAt.slice(0, 10)}` : ''}
                </p>
                {g.reviewNote && <p className="text-text-secondary">{g.reviewNote}</p>}
              </li>
            ))}
          </ul>
        </details>
      )}
      <p className="text-xs text-text-secondary">“Now” is the trailing {PLAN_WINDOW_DAYS} days from the value ledger, with the same rules as the customer’s Results page.</p>
    </Card>
  );
}
