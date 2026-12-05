// Technician mobile form: job hazard analysis (hazards, controls, sign-off). Writes only through the jha_* RPCs.
import { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2, ShieldCheck } from 'lucide-react';
import {
  acknowledgeJha, getCurrentJha, reviseJha, saveJha, signJha, type JhaFull,
} from '@/lib/safetyManagement/api';
import {
  CONTROL_TYPES, JHA_LIMITS, RISK_LEVELS, signReadiness, validateJha, type ControlType, type JhaInput, type JhaItemInput, type RiskLevel,
} from '@/lib/safetyManagement/core';
import { ErrorLine, card, field, fmtDate, ghost, lab, primary, useAct, useLoad } from './ui';

const CONTROL_LABEL: Record<ControlType, string> = {
  elimination: 'Eliminate the hazard', substitution: 'Substitute something safer', engineering: 'Engineering control (guard, ventilation)',
  administrative: 'Procedure or training', ppe: 'PPE',
};
const RISK_LABEL: Record<RiskLevel, string> = { low: 'Low', medium: 'Medium', high: 'High', extreme: 'Extreme' };
const PROBLEM_TEXT: Record<string, string> = {
  task_length: 'Describe the task in 5 to 1000 characters.', ppe_invalid: 'PPE entries must be 1 to 60 characters (max 20).', plan_length: 'The emergency plan is too long.',
  too_many_items: 'At most 50 hazards.',
};
const blank = (): JhaItemInput => ({ hazard: '', control: '', control_type: 'administrative', risk_before: 'medium', risk_after: 'low', step: '' });

function problemText(code: string): string {
  if (PROBLEM_TEXT[code]) return PROBLEM_TEXT[code];
  const m = /^item_(\d+)_(.+)$/.exec(code);
  if (!m) return 'Please check the form.';
  const what: Record<string, string> = {
    hazard: 'needs a hazard (3 to 500 characters)', control: 'needs a control (3 to 500 characters)', control_type: 'needs a control type',
    risk_before: 'needs a risk level before controls', risk_after: 'needs a residual risk level', residual_higher: 'has a residual risk higher than before controls', step: 'has a step that is too long',
  };
  return `Hazard ${m[1]} ${what[m[2]] ?? 'is not valid'}.`;
}

export function JhaForm({ jobId }: { jobId: string }) {
  const { data, error, reload } = useLoad<JhaFull | null>(() => getCurrentJha(jobId), [jobId]);
  const { busy, act } = useAct(reload);
  const [task, setTask] = useState('');
  const [ppe, setPpe] = useState('');
  const [plan, setPlan] = useState('');
  const [items, setItems] = useState<JhaItemInput[]>([blank()]);
  const [shown, setShown] = useState('');

  const locked = data?.jha.status === 'signed';
  useEffect(() => {
    if (data === null) return;
    setTask(data.jha.task_description);
    setPpe(data.jha.ppe_required.join(', '));
    setPlan(data.jha.emergency_plan ?? '');
    setItems(data.items.length ? data.items.map((i) => ({ step: i.step ?? '', hazard: i.hazard, control: i.control, control_type: i.control_type, risk_before: i.risk_before, risk_after: i.risk_after })) : [blank()]);
  }, [data]);

  const input: JhaInput = useMemo(() => ({
    task_description: task,
    ppe_required: ppe.split(',').map((p) => p.trim()).filter(Boolean),
    emergency_plan: plan,
    items: items.map((i) => ({ ...i, step: i.step?.trim() || undefined })),
  }), [task, ppe, plan, items]);

  const set = (idx: number, patch: Partial<JhaItemInput>) => setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, ...patch } : it)));
  const problem = validateJha(input);
  const ready = signReadiness(input);

  const save = () => {
    if (problem) { setShown(problemText(problem)); return Promise.resolve(); }
    setShown('');
    return act('save', () => saveJha(jobId, input), 'Draft saved.');
  };
  const sign = () => {
    if (!ready.ok) {
      setShown(ready.reason === 'no_items' ? 'Add at least one hazard with a control.'
        : ready.reason === 'extreme_residual' ? 'A hazard is still rated extreme after controls. Change the controls or stop work before signing.'
          : problemText(ready.detail ?? ''));
      return Promise.resolve();
    }
    setShown('');
    return act('sign', async () => { const saved = await saveJha(jobId, input); await signJha(saved.id); }, 'Signed.');
  };

  if (error) return <ErrorLine message={error} onRetry={() => void reload()} />;

  const jha = data?.jha;
  const ackd = data?.signoffs.some((s) => s.signer_role === 'crew');
  return (
    <section aria-labelledby="jha-title" className={`${card} space-y-4`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="jha-title" className="flex items-center gap-2 text-base font-semibold text-text-primary"><ShieldCheck className="h-5 w-5" aria-hidden="true" /> Job hazard analysis</h2>
        {jha && <span className="text-xs text-text-secondary">Revision {jha.revision} · {jha.status}</span>}
      </div>
      {jha?.status === 'signed' && jha.needs_review && !jha.reviewed_at && (
        <p role="status" className="rounded-lg border border-border bg-bg-primary p-2 text-sm text-text-primary">A high residual risk was recorded. Your manager will review this analysis.</p>
      )}
      {shown && <p role="alert" className="rounded-lg border border-danger/30 bg-danger/5 p-2 text-sm text-danger">{shown}</p>}

      <div>
        <label htmlFor="jha-task" className={lab}>Task</label>
        <textarea id="jha-task" className={`${field} min-h-[88px] py-2`} maxLength={JHA_LIMITS.task[1]} value={task} disabled={locked} onChange={(e) => setTask(e.target.value)} />
      </div>
      <div>
        <label htmlFor="jha-ppe" className={lab}>PPE required (comma separated)</label>
        <input id="jha-ppe" className={field} value={ppe} disabled={locked} onChange={(e) => setPpe(e.target.value)} />
      </div>

      <ol className="space-y-3">
        {items.map((it, idx) => (
          <li key={idx} className="space-y-2 rounded-xl border border-border bg-bg-primary p-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-text-primary">Hazard {idx + 1}</span>
              {!locked && items.length > 1 && (
                <button type="button" aria-label={`Remove hazard ${idx + 1}`} className="focus-ring rounded-lg p-2 text-text-secondary" onClick={() => setItems((p) => p.filter((_, i) => i !== idx))}><Trash2 className="h-4 w-4" aria-hidden="true" /></button>
              )}
            </div>
            <div><label className={lab} htmlFor={`jha-step-${idx}`}>Step (optional)</label><input id={`jha-step-${idx}`} className={field} maxLength={JHA_LIMITS.step} value={it.step ?? ''} disabled={locked} onChange={(e) => set(idx, { step: e.target.value })} /></div>
            <div><label className={lab} htmlFor={`jha-hz-${idx}`}>What could go wrong</label><textarea id={`jha-hz-${idx}`} className={`${field} min-h-[64px] py-2`} maxLength={JHA_LIMITS.hazard[1]} value={it.hazard} disabled={locked} onChange={(e) => set(idx, { hazard: e.target.value })} /></div>
            <div className="grid grid-cols-2 gap-2">
              <div><label className={lab} htmlFor={`jha-rb-${idx}`}>Risk before controls</label>
                <select id={`jha-rb-${idx}`} className={field} value={it.risk_before} disabled={locked} onChange={(e) => set(idx, { risk_before: e.target.value as RiskLevel })}>{RISK_LEVELS.map((r) => <option key={r} value={r}>{RISK_LABEL[r]}</option>)}</select></div>
              <div><label className={lab} htmlFor={`jha-ra-${idx}`}>Risk after controls</label>
                <select id={`jha-ra-${idx}`} className={field} value={it.risk_after} disabled={locked} onChange={(e) => set(idx, { risk_after: e.target.value as RiskLevel })}>{RISK_LEVELS.map((r) => <option key={r} value={r}>{RISK_LABEL[r]}</option>)}</select></div>
            </div>
            <div><label className={lab} htmlFor={`jha-ct-${idx}`}>Type of control</label>
              <select id={`jha-ct-${idx}`} className={field} value={it.control_type} disabled={locked} onChange={(e) => set(idx, { control_type: e.target.value as ControlType })}>{CONTROL_TYPES.map((c) => <option key={c} value={c}>{CONTROL_LABEL[c]}</option>)}</select></div>
            <div><label className={lab} htmlFor={`jha-ctl-${idx}`}>What you will do about it</label><textarea id={`jha-ctl-${idx}`} className={`${field} min-h-[64px] py-2`} maxLength={JHA_LIMITS.control[1]} value={it.control} disabled={locked} onChange={(e) => set(idx, { control: e.target.value })} /></div>
          </li>
        ))}
      </ol>
      {!locked && items.length < JHA_LIMITS.items && (
        <button type="button" className={`${ghost} flex w-full items-center justify-center gap-2`} onClick={() => setItems((p) => [...p, blank()])}><Plus className="h-4 w-4" aria-hidden="true" /> Add a hazard</button>
      )}

      <div>
        <label htmlFor="jha-plan" className={lab}>Emergency plan (nearest help, meeting point)</label>
        <textarea id="jha-plan" className={`${field} min-h-[64px] py-2`} maxLength={JHA_LIMITS.plan} value={plan} disabled={locked} onChange={(e) => setPlan(e.target.value)} />
        <p className="mt-1 text-xs text-text-secondary">In an emergency call your local emergency number first. This form does not contact anyone.</p>
      </div>

      {data && data.signoffs.length > 0 && (
        <ul className="space-y-1 text-xs text-text-secondary" aria-label="Sign-offs">
          {data.signoffs.map((s) => <li key={s.id}>{s.signer_role === 'author' ? 'Signed' : s.signer_role === 'crew' ? 'Read by' : 'Reviewed by'} {s.signer_name} · {fmtDate(s.signed_at)}</li>)}
        </ul>
      )}

      <div className="flex flex-col gap-2 sm:flex-row">
        {!locked && <button type="button" className={ghost} disabled={busy !== null} onClick={() => void save()}>Save draft</button>}
        {!locked && <button type="button" className={primary} disabled={busy !== null} onClick={() => void sign()}>Sign this analysis</button>}
        {locked && jha && !ackd && <button type="button" className={primary} disabled={busy !== null} onClick={() => void act('ack', () => acknowledgeJha(jha.id), 'Recorded.')}>I have read this</button>}
        {locked && jha && <button type="button" className={ghost} disabled={busy !== null} onClick={() => void act('rev', () => reviseJha(jha.id), 'New draft started.')}>Change it (new revision)</button>}
      </div>
    </section>
  );
}
