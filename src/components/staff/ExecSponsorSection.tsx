import { useCallback, useEffect, useState } from 'react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Skeleton } from '@/components/Skeleton';
import { clearExecSponsor, getExecSponsor, logExecTouch, setExecSponsor } from '@/lib/execSponsorApi';
import {
  EXEC_SPONSOR_NOTE_MAX,
  SPONSOR_INPUT_ERRORS,
  sponsorStatus,
  statusText,
  validateSponsorInput,
  type ExecSponsor,
} from '@/lib/execSponsor';

const TONE = { overdue: 'text-danger', due_soon: 'text-warning', ok: 'text-text-secondary' } as const;

/** Executive sponsor (name / role / last touch) for one account, inside the staff detail panel. Staff only. */
export function ExecSponsorSection({ accountId }: { accountId: string }) {
  const [sponsor, setSponsor] = useState<ExecSponsor | null>(null);
  const [state, setState] = useState<'loading' | 'error' | 'ready'>('loading');
  const [mode, setMode] = useState<'view' | 'edit' | 'touch'>('view');
  const [name, setName] = useState('');
  const [role, setRole] = useState('');
  const [note, setNote] = useState('');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState(false);

  const load = useCallback(async () => {
    setState('loading');
    const r = await getExecSponsor(accountId);
    if (r.ok) {
      setSponsor(r.sponsor);
      setState('ready');
    } else {
      setState('error');
    }
  }, [accountId]);

  useEffect(() => {
    void load();
  }, [load]);

  const run = async (fn: () => Promise<boolean>) => {
    setBusy(true);
    setActionError(false);
    try {
      if (!(await fn())) throw new Error('refused');
      setMode('view');
      await load();
    } catch {
      setActionError(true);
    } finally {
      setBusy(false);
    }
  };

  const startEdit = () => {
    setName(sponsor?.name ?? '');
    setRole(sponsor?.role ?? '');
    setFieldError(null);
    setActionError(false);
    setMode('edit');
  };

  const save = () => {
    const v = validateSponsorInput({ name, role });
    if (!v.ok) {
      setFieldError(SPONSOR_INPUT_ERRORS[v.error]);
      return;
    }
    setFieldError(null);
    void run(() => setExecSponsor(accountId, v.name, v.role));
  };

  if (state === 'loading') {
    return <Card className="space-y-3 p-5 hover:translate-y-0" aria-busy="true"><Skeleton className="h-4 w-40" /><Skeleton className="h-10 w-full" /></Card>;
  }
  if (state === 'error') {
    return (
      <Card className="flex items-center justify-between gap-3 p-5 hover:translate-y-0">
        <p className="text-xs text-text-secondary">Executive sponsor couldn’t be loaded.</p>
        <Button type="button" size="sm" variant="secondary" onClick={() => void load()}>Retry</Button>
      </Card>
    );
  }

  const st = sponsor ? sponsorStatus(sponsor.nextDueAt) : null;

  return (
    <Card className="space-y-3 p-5 hover:translate-y-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-text-primary">Executive sponsor</h3>
        {mode === 'view' && (
          <Button type="button" size="sm" variant="secondary" onClick={startEdit}>{sponsor ? 'Change' : 'Assign'}</Button>
        )}
      </div>
      {actionError && <p role="alert" className="text-xs text-warning">That change didn’t save. Nothing was changed; try again.</p>}

      {mode === 'edit' && (
        <div className="space-y-3">
          <Input label="Sponsor name" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} autoComplete="off" />
          <Input label="Sponsor role" value={role} onChange={(e) => setRole(e.target.value)} maxLength={120} autoComplete="off" />
          {fieldError && <p role="alert" className="text-xs text-danger">{fieldError}</p>}
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" disabled={busy} onClick={save}>Save</Button>
            <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setMode('view')}>Cancel</Button>
            {sponsor && (
              <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => void run(() => clearExecSponsor(accountId))}>Remove sponsor</Button>
            )}
          </div>
        </div>
      )}

      {mode !== 'edit' && !sponsor && <p className="text-xs text-text-secondary">No executive sponsor assigned.</p>}

      {mode !== 'edit' && sponsor && st && (
        <div className="space-y-2 text-xs">
          <p className="text-sm font-medium text-text-primary">{sponsor.name} <span className="font-normal text-text-secondary">· {sponsor.role}</span></p>
          <p className="text-text-secondary">
            Last touch: {sponsor.lastTouchAt ? new Date(sponsor.lastTouchAt).toLocaleDateString() : 'none recorded yet'}
          </p>
          {sponsor.note && <p className="break-words rounded-xl bg-bg-primary p-2 text-text-primary">{sponsor.note}</p>}
          <p className={`font-medium ${TONE[st.status]}`}>{statusText(st)}</p>

          {mode === 'touch' ? (
            <div className="space-y-2">
              <Input label="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={EXEC_SPONSOR_NOTE_MAX} autoComplete="off" />
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" disabled={busy} onClick={() => void run(() => logExecTouch(accountId, note.trim() || null))}>Save touchpoint</Button>
                <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setMode('view')}>Cancel</Button>
              </div>
            </div>
          ) : (
            <Button type="button" size="sm" variant="secondary" onClick={() => { setNote(''); setActionError(false); setMode('touch'); }}>Log touchpoint</Button>
          )}
        </div>
      )}
    </Card>
  );
}
