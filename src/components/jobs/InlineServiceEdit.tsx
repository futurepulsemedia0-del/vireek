import { useState, type FormEvent } from 'react';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/contexts/ToastContext';
import { useJobsText } from '@/components/jobs/useJobsText';

interface Props { jobId: string; ownerId: string; value: string | null; onSaved: () => void }

export function InlineServiceEdit({ jobId, ownerId, value, onSaved }: Props) {
  const { toast } = useToast();
  const { tr, dir } = useJobsText();
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (draft === null) {
    return (
      <button type="button" className="focus-ring mt-1 rounded text-xs font-medium text-text-secondary underline underline-offset-2" onClick={() => setDraft(value ?? '')}>
        {tr('Edit service')}
      </button>
    );
  }

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const next = draft.trim();
    if (next === (value ?? '')) return setDraft(null);
    setBusy(true);
    // Optimistic concurrency: only write if nobody changed the value since it was read.
    const query = supabase.from('jobs').update({ service_type: next || null }).eq('id', jobId).eq('user_id', ownerId);
    const { data, error } = await (value === null ? query.is('service_type', null) : query.eq('service_type', value)).select('id');
    setBusy(false);
    // RLS rejections and stale values both return zero rows without an error.
    if (error || !data?.length) {
      toast(tr('Could not save. Reload and try again.'), 'error');
      return;
    }
    setDraft(null);
    onSaved();
  };

  return (
    <form dir={dir} onSubmit={save} className="mt-2 flex flex-wrap gap-2">
      <input
        autoFocus
        aria-label={tr('Service')}
        maxLength={120}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => e.key === 'Escape' && setDraft(null)}
        className="focus-ring min-w-0 rounded-lg border border-border bg-bg-secondary px-3 py-1.5 text-sm text-text-primary"
      />
      <button type="submit" disabled={busy} className="focus-ring rounded-lg bg-accent px-3 py-1.5 text-sm text-on-accent disabled:opacity-60">{tr('Save')}</button>
      <button type="button" disabled={busy} onClick={() => setDraft(null)} className="focus-ring rounded-lg px-3 py-1.5 text-sm text-text-secondary">{tr('Cancel')}</button>
    </form>
  );
}
