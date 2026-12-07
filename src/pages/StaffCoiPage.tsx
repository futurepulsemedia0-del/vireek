/** Staff — /staff/coi (wrapped in <StaffRoute>): declare conflicts of interest, annual re-declaration, reviewer queue. */
import { useCallback, useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Checkbox } from '@/components/ui/Checkbox';
import { Input, Textarea } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { EmptyState, EmptyStateError } from '@/components/EmptyState';
import { SkeletonCardList } from '@/components/Skeleton';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { useCoiT } from '@/i18n/coiNamespace';
import {
  COI_INTEREST_TYPES,
  COI_LIMITS,
  allowedReviewStatuses,
  reviewNeedsNote,
  validateDraft,
  type CoiDeclaration,
  type CoiDraft,
  type CoiDraftError,
  type CoiMyStatus,
  type CoiReviewStatus,
} from '@/lib/coi';
import {
  fetchCoiDeclarations,
  fetchMyCoiStatus,
  reviewCoiDeclaration,
  submitCoiAttestation,
  submitCoiDeclaration,
  withdrawCoiDeclaration,
} from '@/lib/coiApi';

type Load = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; status: CoiMyStatus; rows: CoiDeclaration[] };

const EMPTY_DRAFT: CoiDraft = { interestType: '', counterparty: '', description: '' };

function AttestationCard({ status, onDone }: { status: CoiMyStatus; onDone: () => void }) {
  const { t } = useCoiT();
  const { toast } = useToast();
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const date = status.state === 'never' ? '' : status.dueOn ?? '';
  const tone = status.state === 'overdue' ? 'text-danger-strong' : status.state === 'due_soon' ? 'text-warning-strong' : 'text-text-secondary';

  const submit = async () => {
    if (busy || !confirmed) return;
    setBusy(true);
    try {
      await submitCoiAttestation();
      toast(t('attest.done'), 'success');
      setConfirmed(false);
      onDone();
    } catch {
      toast(t('attest.error'), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="space-y-3 p-5 hover:translate-y-0">
      <h2 className="text-base font-semibold text-text-primary">{t('attest.title')}</h2>
      <p role="status" className={`text-sm font-medium ${tone}`}>{t(`status.${status.state}`, { date })}</p>
      <p className="text-sm text-text-secondary">{t('attest.body')}</p>
      <Checkbox label={t('attest.confirm')} checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
      <Button onClick={() => void submit()} disabled={!confirmed || busy} loading={busy}>{t('attest.submit')}</Button>
    </Card>
  );
}

function DeclareForm({ onDone }: { onDone: () => void }) {
  const { t } = useCoiT();
  const { toast } = useToast();
  const [draft, setDraft] = useState<CoiDraft>(EMPTY_DRAFT);
  const [errors, setErrors] = useState<CoiDraftError[]>([]);
  const [busy, setBusy] = useState(false);
  const err = (k: CoiDraftError) => (errors.includes(k) ? t(`form.invalid.${k}`) : undefined);

  const submit = async () => {
    if (busy) return;
    const found = validateDraft(draft);
    setErrors(found);
    if (found.length > 0) return;
    setBusy(true);
    try {
      await submitCoiDeclaration(draft);
      toast(t('form.done'), 'success');
      setDraft(EMPTY_DRAFT);
      onDone();
    } catch {
      toast(t('form.error'), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="space-y-4 p-5 hover:translate-y-0">
      <h2 className="text-base font-semibold text-text-primary">{t('form.title')}</h2>
      <Select label={t('form.type')} value={draft.interestType} error={err('interestType')} onChange={(e) => setDraft({ ...draft, interestType: e.target.value })}>
        <option value="">{t('form.typePlaceholder')}</option>
        {COI_INTEREST_TYPES.map((k) => <option key={k} value={k}>{t(`types.${k}`)}</option>)}
      </Select>
      <Input label={t('form.counterparty')} value={draft.counterparty} maxLength={COI_LIMITS.counterpartyMax} error={err('counterparty')} onChange={(e) => setDraft({ ...draft, counterparty: e.target.value })} />
      <Textarea label={t('form.description')} helperText={t('form.descriptionHelp')} value={draft.description} maxLength={COI_LIMITS.descriptionMax} error={err('description')} onChange={(e) => setDraft({ ...draft, description: e.target.value })} />
      <Button onClick={() => void submit()} disabled={busy} loading={busy}>{t('form.submit')}</Button>
    </Card>
  );
}

function ReviewControls({ row, onDone }: { row: CoiDeclaration; onDone: () => void }) {
  const { t } = useCoiT();
  const { toast } = useToast();
  const options = allowedReviewStatuses(row.status);
  const [to, setTo] = useState<CoiReviewStatus | ''>('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [needNote, setNeedNote] = useState(false);
  if (options.length === 0) return null;

  const save = async () => {
    if (busy || !to) return;
    if (reviewNeedsNote(to) && note.trim().length < 3) return setNeedNote(true);
    setNeedNote(false);
    setBusy(true);
    try {
      await reviewCoiDeclaration(row.id, to, note);
      toast(t('actions.reviewDone'), 'success');
      onDone();
    } catch {
      toast(t('actions.reviewError'), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-3 grid gap-3 border-t border-border pt-3 sm:grid-cols-2">
      <Select label={t('actions.moveTo')} value={to} onChange={(e) => setTo(e.target.value as CoiReviewStatus | '')}>
        <option value="">{t('form.typePlaceholder')}</option>
        {options.map((s) => <option key={s} value={s}>{t(`statuses.${s}`)}</option>)}
      </Select>
      <Input label={t('actions.note')} value={note} maxLength={COI_LIMITS.noteMax} error={needNote ? t('actions.noteRequired') : undefined} onChange={(e) => setNote(e.target.value)} />
      <div className="sm:col-span-2">
        <Button variant="secondary" onClick={() => void save()} disabled={!to || busy} loading={busy}>{t('actions.save')}</Button>
      </div>
    </div>
  );
}

function DeclarationRow({ row, mine, isReviewer, onDone }: { row: CoiDeclaration; mine: boolean; isReviewer: boolean; onDone: () => void }) {
  const { t } = useCoiT();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);

  const withdraw = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await withdrawCoiDeclaration(row.id);
      toast(t('actions.withdrawDone'), 'success');
      onDone();
    } catch {
      toast(t('actions.withdrawError'), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className="rounded-xl border border-border bg-bg-primary p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="break-words text-sm font-semibold text-text-primary">
            {row.kind === 'annual_attestation' ? t('list.attestation') : `${t(`types.${row.interestType ?? 'other'}`)} · ${row.counterparty ?? ''}`}
          </p>
          <p className="text-xs text-text-secondary">{t('list.declaredOn', { date: row.declaredOn })}</p>
        </div>
        <span className="rounded-full border border-border px-2.5 py-0.5 text-xs font-medium text-text-primary">{t(`statuses.${row.status}`)}</span>
      </div>
      {row.description && <p className="mt-2 whitespace-pre-wrap break-words text-sm text-text-secondary">{row.description}</p>}
      {row.reviewNote && <p className="mt-2 text-sm text-text-secondary">{t('list.reviewNote', { note: row.reviewNote })}</p>}
      {row.selfReviewed && <p role="note" className="mt-1 text-xs font-medium text-warning-strong">{t('list.selfReviewed')}</p>}
      {mine && row.kind === 'interest' && row.status !== 'withdrawn' && (
        <div className="mt-3">
          <Button variant="ghost" size="xs" onClick={() => void withdraw()} disabled={busy} loading={busy}>{t('actions.withdraw')}</Button>
        </div>
      )}
      {isReviewer && row.kind === 'interest' && <ReviewControls row={row} onDone={onDone} />}
    </li>
  );
}

export function StaffCoiPage() {
  const { t } = useCoiT();
  const { user, profile } = useAuth();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const isReviewer = profile?.role === 'owner' || profile?.role === 'admin';

  const refresh = useCallback(async () => {
    try {
      const [status, rows] = await Promise.all([fetchMyCoiStatus(), fetchCoiDeclarations()]);
      setLoad({ kind: 'ready', status, rows });
    } catch {
      setLoad({ kind: 'error' });
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  let body: React.ReactNode;
  if (load.kind === 'loading') {
    body = <SkeletonCardList count={3} />;
  } else if (load.kind === 'error') {
    body = <EmptyStateError icon={WifiOff} title={t('loadError')} onRetry={() => { setLoad({ kind: 'loading' }); void refresh(); }} />;
  } else {
    body = (
      <div className="space-y-6">
        <AttestationCard status={load.status} onDone={() => void refresh()} />
        <DeclareForm onDone={() => void refresh()} />
        <section aria-labelledby="coi-list">
          <h2 id="coi-list" className="mb-2 text-base font-semibold text-text-primary">{isReviewer ? t('list.all') : t('list.mine')}</h2>
          {load.rows.length === 0 ? (
            <EmptyState compact title={t('list.empty')} />
          ) : (
            <ul className="space-y-3">
              {load.rows.map((r) => (
                <DeclarationRow key={r.id} row={r} mine={r.declarantId === user?.id} isReviewer={isReviewer} onDone={() => void refresh()} />
              ))}
            </ul>
          )}
        </section>
      </div>
    );
  }

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
      <h1 className="text-2xl font-bold text-text-primary">{t('title')}</h1>
      <p className="mb-6 mt-1 text-sm text-text-secondary">{t('subtitle')}</p>
      {body}
    </main>
  );
}
