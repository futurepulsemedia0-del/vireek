import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Bot, Check, Plus, RefreshCw, Trash2, X } from 'lucide-react';
import { useToast } from '@/contexts/ToastContext';
import { Card } from '@/components/ui/Card';
import { AiStatsPanel } from '@/components/chatWidget/AiStatsPanel';
import {
  AI_LIMITS,
  MODE_INFO,
  aiSettingsEqual,
  fetchAiSettings,
  fetchPendingTurns,
  friendlyAiError,
  hasAiErrors,
  normalizeAiSettings,
  parseKeywords,
  reviewTurn,
  saveAiSettings,
  validateAiSettings,
  type AiSettings,
  type AnswerMode,
  type ChatRule,
  type PendingTurn,
} from '@/lib/chatWidgetAi';

const inputCls = 'focus-ring w-full rounded-xl border border-border bg-bg-primary px-3 py-2 text-sm text-text-primary disabled:opacity-60';
const labelCls = 'mb-1 block text-xs font-medium text-text-secondary';

function timeAgo(iso: string): string {
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  if (mins < 1440) return `${Math.round(mins / 60)} h ago`;
  return `${Math.round(mins / 1440)} d ago`;
}

function ReviewQueue({ accountOwnerId }: { accountOwnerId: string }) {
  const { toast } = useToast();
  const [turns, setTurns] = useState<PendingTurn[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const mounted = useRef(true);

  const load = useCallback(async () => {
    try {
      const rows = await fetchPendingTurns(accountOwnerId);
      if (!mounted.current) return;
      setTurns(rows);
      setFailed(false);
    } catch {
      if (mounted.current) setFailed(true);
    }
  }, [accountOwnerId]);

  useEffect(() => {
    mounted.current = true;
    void load();
    const t = window.setInterval(() => void load(), 20_000);
    return () => {
      mounted.current = false;
      window.clearInterval(t);
    };
  }, [load]);

  const act = async (turn: PendingTurn, action: 'approve' | 'reject') => {
    const text = (edits[turn.id] ?? turn.answer ?? '').trim();
    const edited = action === 'approve' && text !== (turn.answer ?? '').trim();
    if (action === 'approve' && !text) {
      toast('The reply cannot be empty.', 'error');
      return;
    }
    setBusyId(turn.id);
    try {
      await reviewTurn(turn.id, edited ? 'edit' : action, edited ? text : undefined);
      setTurns((cur) => (cur ?? []).filter((t) => t.id !== turn.id));
      toast(action === 'reject' ? 'Draft rejected. The visitor is offered a message form.' : 'Reply sent to the visitor.', 'success');
    } catch (err) {
      toast(friendlyAiError(err, 'Could not update this draft.'), 'error');
      void load();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-3" aria-live="polite">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-text-secondary">Review queue</h3>
        <button type="button" onClick={() => void load()} className="focus-ring inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-text-secondary hover:text-text-primary">
          <RefreshCw size={12} /> Refresh
        </button>
      </div>
      {failed && <p role="alert" className="text-xs text-danger">Could not load the queue. Retrying automatically.</p>}
      {turns && turns.length === 0 && <p className="text-xs text-text-secondary">Nothing waiting. Visitors are told a team member is checking their question, so keep this page open or check back often.</p>}
      {(turns ?? []).map((t) => (
        <div key={t.id} className="space-y-2 rounded-xl border border-border bg-bg-primary p-3">
          <div className="flex items-start justify-between gap-2 text-xs text-text-secondary">
            <span>{timeAgo(t.created_at)}{t.needs_attention ? ' · not backed by your knowledge base, check the facts' : ''}</span>
          </div>
          <p className="text-sm text-text-primary"><span className="font-medium">Visitor:</span> {t.question_redacted}</p>
          <label className={labelCls} htmlFor={`draft-${t.id}`}>Draft reply (edit before sending if needed)</label>
          <textarea
            id={`draft-${t.id}`}
            rows={3}
            maxLength={1200}
            value={edits[t.id] ?? t.answer ?? ''}
            onChange={(e) => setEdits((m) => ({ ...m, [t.id]: e.target.value }))}
            className={inputCls}
          />
          <div className="flex gap-2">
            <button type="button" disabled={busyId === t.id} onClick={() => void act(t, 'approve')} className="focus-ring inline-flex items-center gap-1.5 rounded-xl bg-accent px-3 py-1.5 text-xs font-medium text-on-accent hover:opacity-90 disabled:opacity-60">
              <Check size={13} /> Send
            </button>
            <button type="button" disabled={busyId === t.id} onClick={() => void act(t, 'reject')} className="focus-ring inline-flex items-center gap-1.5 rounded-xl border border-border px-3 py-1.5 text-xs font-medium text-text-primary hover:bg-bg-tertiary disabled:opacity-60">
              <X size={13} /> Reject
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}

export function AnswerModeCard({ accountOwnerId, widgetSaved }: { accountOwnerId: string; widgetSaved: boolean }) {
  const { toast } = useToast();
  const [saved, setSaved] = useState<AiSettings | null>(null);
  const [draft, setDraft] = useState<AiSettings | null>(null);
  const [kwText, setKwText] = useState<string[]>([]);
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const load = useCallback(async () => {
    setLoadError(false);
    try {
      const s = await fetchAiSettings(accountOwnerId);
      setSaved(s);
      setDraft(s);
      setKwText(s.rules.map((r) => r.keywords.join(', ')));
    } catch {
      setLoadError(true);
    }
  }, [accountOwnerId]);

  useEffect(() => {
    void load();
  }, [load]);

  const errors = useMemo(() => (draft ? validateAiSettings(draft) : {}), [draft]);
  const dirty = !!draft && !!saved && !aiSettingsEqual(draft, saved);

  if (loadError) {
    return (
      <Card className="space-y-3 p-5">
        <h2 className="flex items-center gap-1.5 text-sm font-semibold text-text-primary"><Bot size={15} /> Answer mode</h2>
        <p role="alert" className="flex items-center gap-2 text-sm text-text-secondary"><AlertTriangle size={14} className="text-warning" /> Couldn’t load answer settings.</p>
        <button type="button" onClick={() => void load()} className="focus-ring inline-flex items-center gap-1.5 rounded-xl bg-accent px-3 py-1.5 text-xs font-medium text-on-accent hover:opacity-90"><RefreshCw size={13} /> Retry</button>
      </Card>
    );
  }
  if (!draft || !saved) return <div className="h-40 animate-pulse rounded-2xl bg-bg-tertiary" aria-busy="true" aria-label="Loading answer settings" />;

  const patch = <K extends keyof AiSettings>(k: K, v: AiSettings[K]) => setDraft((d) => (d ? { ...d, [k]: v } : d));
  const setRule = (i: number, next: Partial<ChatRule>) => setDraft((d) => (d ? { ...d, rules: d.rules.map((r, j) => (j === i ? { ...r, ...next } : r)) } : d));
  const addRule = () => {
    if (draft.rules.length >= AI_LIMITS.rules) return;
    setDraft({ ...draft, rules: [...draft.rules, { id: `r${Date.now().toString(36)}`, keywords: [], answer: '' }] });
    setKwText((k) => [...k, '']);
  };
  const removeRule = (i: number) => {
    setDraft({ ...draft, rules: draft.rules.filter((_, j) => j !== i) });
    setKwText((k) => k.filter((_, j) => j !== i));
  };

  const handleSave = async () => {
    setSubmitted(true);
    if (hasAiErrors(errors)) {
      toast('Fix the highlighted fields first.', 'error');
      return;
    }
    setSaving(true);
    try {
      const next = await saveAiSettings(accountOwnerId, draft);
      setSaved(next);
      setDraft(next);
      setKwText(next.rules.map((r) => r.keywords.join(', ')));
      setSubmitted(false);
      toast('Answer mode saved.', 'success');
    } catch (err) {
      toast(friendlyAiError(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const usesModel = MODE_INFO.find((m) => m.mode === draft.answer_mode)?.usesModel ?? false;
  const showErr = <K extends keyof typeof errors>(k: K) => (submitted ? errors[k] : undefined);

  return (
    <Card className="space-y-5 p-5">
      <div>
        <h2 className="flex items-center gap-1.5 text-sm font-semibold text-text-primary"><Bot size={15} /> Answer mode</h2>
        <p className="mt-0.5 text-xs text-text-secondary">Choose who answers visitors. Safety messages (gas smell, fire, flooding) and “I want a person” always get a fixed reply, never a model.</p>
        {!widgetSaved && <p className="mt-1 text-xs text-warning">Save the widget above once first: the install snippet is created then.</p>}
      </div>

      <div role="radiogroup" aria-label="Answer mode" className="space-y-2">
        {MODE_INFO.map((m) => (
          <label key={m.mode} className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-sm ${draft.answer_mode === m.mode ? 'border-accent bg-accent/5' : 'border-border'}`}>
            <input type="radio" name="answer-mode" value={m.mode} checked={draft.answer_mode === m.mode} onChange={() => patch('answer_mode', m.mode as AnswerMode)} className="mt-1" />
            <span>
              <span className="block font-medium text-text-primary">{m.label}</span>
              <span className="block text-xs text-text-secondary">{m.summary}</span>
              <span className="block text-xs text-text-secondary">Needs: {m.needs}</span>
            </span>
          </label>
        ))}
      </div>

      {usesModel && (
        <p className="rounded-xl border border-border bg-bg-primary p-3 text-xs text-text-secondary">
          Visitors see “You are chatting with an AI assistant.” in the widget. Messages are sent to an AI model to produce the answer, and the question is stored (with emails, phone numbers and addresses masked) so you can review it. Check this against your privacy policy and local rules on disclosing AI before you switch it on.
        </p>
      )}

      <div>
        <label htmlFor="ai-brief" className={labelCls}>Business brief ({draft.brief.length}/{AI_LIMITS.brief})</label>
        <textarea id="ai-brief" rows={5} maxLength={AI_LIMITS.brief} value={draft.brief} onChange={(e) => patch('brief', e.target.value)} className={inputCls} placeholder="Services you offer, areas you cover, hours, what you never do. Facts only: the AI will not go beyond this." />
        {showErr('brief') ? <p role="alert" className="mt-1 text-xs text-danger">{showErr('brief')}</p> : <p className="mt-1 text-xs text-text-secondary">Used by “AI from your brief” and as extra context in the AI modes. Don’t put prices you aren’t willing to be quoted on.</p>}
      </div>

      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <span className={labelCls}>Rules ({draft.rules.length}/{AI_LIMITS.rules}). Checked first in every mode except Human only</span>
          <button type="button" onClick={addRule} disabled={draft.rules.length >= AI_LIMITS.rules} className="focus-ring inline-flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-xs text-text-primary hover:bg-bg-tertiary disabled:opacity-60"><Plus size={12} /> Add rule</button>
        </div>
        {draft.rules.map((r, i) => (
          <div key={r.id} className="space-y-2 rounded-xl border border-border bg-bg-primary p-3">
            <div className="flex items-start gap-2">
              <div className="flex-1">
                <label htmlFor={`kw-${r.id}`} className={labelCls}>When the visitor’s message contains (comma separated)</label>
                <input id={`kw-${r.id}`} value={kwText[i] ?? ''} onChange={(e) => { const v = e.target.value; setKwText((k) => k.map((t, j) => (j === i ? v : t))); setRule(i, { keywords: parseKeywords(v) }); }} className={inputCls} placeholder="opening hours, what time do you open" />
              </div>
              <button type="button" aria-label={`Remove rule ${i + 1}`} onClick={() => removeRule(i)} className="focus-ring mt-6 rounded-lg p-2 text-text-secondary hover:text-danger"><Trash2 size={14} /></button>
            </div>
            <div>
              <label htmlFor={`ans-${r.id}`} className={labelCls}>Reply with ({r.answer.length}/{AI_LIMITS.ruleAnswer})</label>
              <textarea id={`ans-${r.id}`} rows={2} maxLength={AI_LIMITS.ruleAnswer} value={r.answer} onChange={(e) => setRule(i, { answer: e.target.value })} className={inputCls} />
            </div>
          </div>
        ))}
        {showErr('rules') && <p role="alert" className="text-xs text-danger">{showErr('rules')}</p>}
      </div>

      {usesModel && (
        <div className="max-w-[220px]">
          <label htmlFor="ai-cap" className={labelCls}>AI replies per day (cost limit)</label>
          <input id="ai-cap" type="number" min={0} max={AI_LIMITS.dailyCapMax} step={1} value={draft.daily_cap} onChange={(e) => patch('daily_cap', e.target.value === '' ? -1 : Number(e.target.value))} className={inputCls} />
          {showErr('daily_cap') ? <p role="alert" className="mt-1 text-xs text-danger">{showErr('daily_cap')}</p> : <p className="mt-1 text-xs text-text-secondary">Past this, visitors are offered a message form instead.</p>}
        </div>
      )}

      <div className="flex items-center gap-3">
        <button type="button" onClick={() => void handleSave()} disabled={saving || !dirty} className="focus-ring inline-flex items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-sm font-medium text-on-accent hover:opacity-90 disabled:opacity-60">
          {saving ? 'Saving…' : 'Save answer mode'}
        </button>
        {dirty && <span className="text-xs text-text-secondary">Unsaved changes</span>}
      </div>

      {saved.answer_mode !== 'human_support' && <AiStatsPanel showReview={saved.answer_mode === 'hitl'} />}

      {saved.answer_mode === 'hitl' && <ReviewQueue accountOwnerId={accountOwnerId} />}
    </Card>
  );
}
