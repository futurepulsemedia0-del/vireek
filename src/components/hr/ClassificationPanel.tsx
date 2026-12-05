import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { AlertTriangle, ClipboardCheck, Info } from 'lucide-react';
import { EmptyState } from '@/components/EmptyState';
import { SkeletonCardList } from '@/components/Skeleton';
import { Button } from '@/components/ui/Button';
import { Input, Textarea } from '@/components/ui/Input';
import { FormShell, Pill, Segmented, StatTile, type HrCtx, type Tone } from '@/components/hr/HrUi';
import { useToast } from '@/contexts/ToastContext';
import { formatDay, relativeDays } from '@/lib/hrOnboarding';
import {
  CLASSIFICATION_STATUSES,
  CLASSIFICATION_STATUS_LABELS,
  DUE_STATE_LABELS,
  FACTOR_ANSWERS,
  FACTOR_ANSWER_LABELS,
  FACTOR_GROUPS,
  MAX_BASIS_LENGTH,
  PAYROLL_TYPE_LABELS,
  checklistProgress,
  draftFromReview,
  hasErrors,
  latestByEmployee,
  payrollRecordDiffers,
  reviewDueState,
  sortReviews,
  summarizeClassification,
  validateDraft,
  type ClassificationDraft,
  type ClassificationReview,
  type ClassificationStatus,
  type DraftErrors,
  type DueState,
  type FactorAnswer,
} from '@/lib/hrClassification';
import {
  describeClassificationError,
  fetchClassificationData,
  notifyDueClassificationReviews,
  recordClassificationReview,
  type ClassificationData,
  type ClassificationEmployee,
} from '@/lib/hrClassificationApi';

const DUE_TONE: Record<DueState, Tone> = { never: 'neutral', ok: 'success', due_soon: 'warning', overdue: 'danger' };
const STATUS_TONE: Record<ClassificationStatus, Tone> = { employee: 'accent', contractor: 'accent', needs_advice: 'warning' };

/**
 * Classification tab. A record keeper only: it stores what the owner decides and never computes, suggests or
 * implies an outcome. Owner-only like the rest of /dashboard/hr (RLS enforces it; the page already gates on isOwner).
 */
export function ClassificationPanel({ ctx }: { ctx: HrCtx }) {
  const { ownerId, today } = ctx;
  const { toast } = useToast();
  const [data, setData] = useState<ClassificationData | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [historyId, setHistoryId] = useState<string | null>(null);
  const loadSeq = useRef(0);
  const notified = useRef(false);

  const load = useCallback(async () => {
    const mine = ++loadSeq.current;
    try {
      const next = await fetchClassificationData(ownerId);
      if (mine !== loadSeq.current) return;
      setData(next);
      setLoadError(false);
      if (!notified.current) {
        notified.current = true;
        void notifyDueClassificationReviews();
      }
    } catch {
      if (mine !== loadSeq.current) return;
      setLoadError(true);
    }
  }, [ownerId]);

  useEffect(() => {
    void load();
  }, [load]);

  const summary = useMemo(() => (data ? summarizeClassification(data.employees, data.reviews, today) : null), [data, today]);
  const latest = useMemo(() => (data ? latestByEmployee(data.reviews) : new Map<string, ClassificationReview>()), [data]);
  const active = useMemo(() => (data ? data.employees.filter((e) => e.active) : []), [data]);

  if (loadError && !data) {
    return (
      <EmptyState
        icon={AlertTriangle}
        variant="load-failed"
        title="We couldn't load classification records"
        description="Check your connection and try again. If this keeps happening, make sure the latest database migration has been applied."
        action={{ label: 'Try again', onClick: () => void load() }}
      />
    );
  }
  if (!data || !summary) {
    return (
      <div aria-busy="true">
        <SkeletonCardList count={3} />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* TODO(counsel): approve this notice wording before launch. */}
      <p role="note" className="flex items-start gap-2 rounded-xl border border-border bg-bg-secondary p-3 text-sm leading-relaxed text-text-secondary">
        <Info size={16} className="mt-0.5 shrink-0 text-text-secondary" aria-hidden="true" />
        <span>
          This tab keeps a dated record of what you have decided and why. Vireek does not decide, score or check whether someone is an employee or a contractor, and the
          checklist is not a test. How the law applies depends on where you operate, so confirm with your advisor. Reviews repeat at least once a year.
        </span>
      </p>

      {loadError && (
        <div role="status" className="rounded-xl border border-warning/30 bg-warning-subtle p-3 text-sm text-text-primary">
          The latest refresh failed, so some data may be out of date.{' '}
          <button type="button" className="focus-ring rounded font-semibold text-accent underline" onClick={() => void load()}>
            Retry
          </button>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Not yet reviewed" value={summary.neverReviewed} />
        <StatTile label="Reviews overdue" value={summary.overdue} tone="alert" />
        <StatTile label="Due in 30 days" value={summary.dueSoon} />
        <StatTile label="Needs advice" value={summary.needsAdvice} />
      </div>

      {active.length === 0 ? (
        <EmptyState
          icon={ClipboardCheck}
          title="No active employees yet"
          description="Add your technicians and staff under Payroll first. They will appear here so you can record a classification review for each."
        />
      ) : (
        <ul className="space-y-3" aria-label="Worker classification records">
          {active.map((emp) => {
            const l = latest.get(emp.id);
            const state = reviewDueState(l, today);
            const history = sortReviews(data.reviews.filter((r) => r.employee_id === emp.id));
            const formOpen = openId === emp.id;
            const showHistory = historyId === emp.id;
            return (
              <li key={emp.id} className="rounded-2xl border border-border bg-bg-secondary p-4">
                <EmployeeRow
                  emp={emp}
                  latest={l}
                  state={state}
                  today={today}
                  formOpen={formOpen}
                  historyCount={history.length}
                  showHistory={showHistory}
                  onToggleForm={() => setOpenId(formOpen ? null : emp.id)}
                  onToggleHistory={() => setHistoryId(showHistory ? null : emp.id)}
                />
                {formOpen && (
                  <ReviewForm
                    key={emp.id}
                    employeeName={emp.full_name}
                    initial={draftFromReview(l, today)}
                    today={today}
                    onCancel={() => setOpenId(null)}
                    onSave={async (draft) => {
                      try {
                        await recordClassificationReview(emp.id, draft);
                        setOpenId(null);
                        toast('Review recorded', 'success');
                        await load();
                        return true;
                      } catch (e) {
                        toast(describeClassificationError(e), 'error');
                        return false;
                      }
                    }}
                  />
                )}
                {showHistory && <History reviews={history} />}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function EmployeeRow({
  emp,
  latest,
  state,
  today,
  formOpen,
  historyCount,
  showHistory,
  onToggleForm,
  onToggleHistory,
}: {
  emp: ClassificationEmployee;
  latest: ClassificationReview | undefined;
  state: DueState;
  today: string;
  formOpen: boolean;
  historyCount: number;
  showHistory: boolean;
  onToggleForm: () => void;
  onToggleHistory: () => void;
}) {
  const differs = latest ? payrollRecordDiffers(latest.recorded_status, emp.employment_type) : false;
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-semibold text-text-primary">{emp.full_name}</p>
            {latest && <Pill tone={STATUS_TONE[latest.recorded_status]}>{CLASSIFICATION_STATUS_LABELS[latest.recorded_status]}</Pill>}
            <Pill tone={DUE_TONE[state]}>{DUE_STATE_LABELS[state]}</Pill>
          </div>
          <p className="mt-0.5 text-xs text-text-secondary">
            {latest ? (
              <>
                Reviewed {formatDay(latest.reviewed_on)} · next review {formatDay(latest.next_review_due)} ({relativeDays(latest.next_review_due, today)})
              </>
            ) : (
              'No review recorded yet'
            )}
            {emp.employment_type ? ` · Payroll: ${PAYROLL_TYPE_LABELS[emp.employment_type] ?? emp.employment_type}` : ''}
          </p>
          {latest && latest.basis_note && <p className="mt-2 break-words text-sm text-text-primary">{latest.basis_note}</p>}
          {differs && (
            <p role="status" className="mt-2 text-xs text-warning">
              The payroll record and this record differ. Check which one is out of date.
            </p>
          )}
        </div>
        <div className="flex gap-1.5">
          {historyCount > 1 && (
            <Button variant="ghost" size="sm" aria-expanded={showHistory} onClick={onToggleHistory}>
              {showHistory ? 'Hide history' : `History (${historyCount})`}
            </Button>
          )}
          <Button variant={latest ? 'secondary' : 'primary'} size="sm" aria-expanded={formOpen} onClick={onToggleForm}>
            {formOpen ? 'Close' : latest ? 'Record new review' : 'Record review'}
          </Button>
        </div>
      </div>
    </>
  );
}

function History({ reviews }: { reviews: ClassificationReview[] }) {
  return (
    <ol className="mt-4 space-y-2 border-t border-border pt-3" aria-label="Past reviews">
      {reviews.map((r) => {
        const answered = checklistProgress(r.factors);
        return (
          <li key={r.id} className="text-sm">
            <p className="text-text-primary">
              <span className="font-semibold">{formatDay(r.reviewed_on)}</span> · {CLASSIFICATION_STATUS_LABELS[r.recorded_status]}
            </p>
            <p className="break-words text-text-secondary">{r.basis_note}</p>
            <p className="text-xs text-text-secondary">
              Checklist {answered.answered} of {answered.total} answered · wording {r.factor_set_version}
            </p>
          </li>
        );
      })}
    </ol>
  );
}

function ReviewForm({
  employeeName,
  initial,
  today,
  onCancel,
  onSave,
}: {
  employeeName: string;
  initial: ClassificationDraft;
  today: string;
  onCancel: () => void;
  onSave: (draft: ClassificationDraft) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState<ClassificationDraft>(initial);
  const [errors, setErrors] = useState<DraftErrors>({});
  const [saving, setSaving] = useState(false);
  const progress = checklistProgress(draft.answers);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const found = validateDraft(draft, today);
    setErrors(found);
    if (hasErrors(found)) return;
    setSaving(true);
    try {
      await onSave(draft);
    } finally {
      setSaving(false);
    }
  };

  const setAnswer = (key: string, value: FactorAnswer) => setDraft((d) => ({ ...d, answers: { ...d.answers, [key]: value } }));

  return (
    <form onSubmit={submit} noValidate className="mt-4">
      <FormShell title={`Review for ${employeeName}`}>
        <div className="space-y-5">
          <div>
            <p className="mb-1.5 text-sm font-medium text-text-primary">What has the business recorded?</p>
            <Segmented
              label="What has the business recorded?"
              value={draft.status as ClassificationStatus}
              options={CLASSIFICATION_STATUSES.map((s) => ({ value: s, label: CLASSIFICATION_STATUS_LABELS[s] }))}
              onChange={(status) => setDraft((d) => ({ ...d, status }))}
            />
            {errors.status && (
              <p role="alert" className="mt-1.5 text-xs text-danger">
                {errors.status}
              </p>
            )}
          </div>

          <Textarea
            label="Basis for this record"
            helperText="In your own words: what you looked at and why you recorded it this way."
            value={draft.basis}
            maxLength={MAX_BASIS_LENGTH}
            rows={3}
            error={errors.basis}
            onChange={(e) => setDraft((d) => ({ ...d, basis: e.target.value }))}
          />

          <div className="space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h4 className="text-sm font-semibold text-text-primary">Staff checklist</h4>
              <p className="text-xs text-text-secondary" aria-live="polite">
                {progress.answered} of {progress.total} answered. Optional.
              </p>
            </div>
            {FACTOR_GROUPS.map((g) => (
              <section key={g.id} aria-label={g.title} className="space-y-2">
                <h5 className="text-xs font-semibold uppercase tracking-wide text-text-secondary">{g.title}</h5>
                {g.factors.map((f) => (
                  <fieldset key={f.key} className="rounded-xl border border-border bg-bg-primary p-3">
                    <legend className="px-1 text-sm text-text-primary">{f.statement}</legend>
                    <div className="mt-1 flex flex-wrap gap-x-4">
                      {FACTOR_ANSWERS.map((a) => (
                        <label key={a} className="flex min-h-[44px] cursor-pointer items-center gap-2 text-sm text-text-primary">
                          <input
                            type="radio"
                            className="h-4 w-4 accent-accent"
                            name={`cls-${f.key}`}
                            checked={draft.answers[f.key] === a}
                            onChange={() => setAnswer(f.key, a)}
                          />
                          {FACTOR_ANSWER_LABELS[a]}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                ))}
              </section>
            ))}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Review date"
              type="date"
              value={draft.reviewedOn}
              error={errors.reviewedOn}
              onChange={(e) => setDraft((d) => ({ ...d, reviewedOn: e.target.value }))}
            />
            <Input
              label="Next review"
              type="date"
              helperText="Reviews repeat at least once a year."
              value={draft.nextDue}
              error={errors.nextDue}
              onChange={(e) => setDraft((d) => ({ ...d, nextDue: e.target.value }))}
            />
          </div>

          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onCancel} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" loading={saving} loadingLabel="Saving">
              Save review
            </Button>
          </div>
        </div>
      </FormShell>
    </form>
  );
}
