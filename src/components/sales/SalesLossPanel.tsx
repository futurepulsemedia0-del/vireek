import { useState } from 'react';
import { useToast } from '@/contexts/ToastContext';
import { supabase, type Lead } from '@/lib/supabase';

const REASONS = {
  price: 'Price',
  competitor: 'Went with a competitor',
  timing: 'Bad timing',
  financing: 'Financing',
  not_needed: 'No longer needed',
  no_reply: 'No reply',
} as const;
type Reason = keyof typeof REASONS;
type SalesLead = Lead & { lost_reason?: Reason | null; stage_updated_at?: string | null };

function medianDaysToClose(leads: SalesLead[]): number | null {
  const days = leads
    .filter((l) => l.stage === 'won' && l.quote_sent_at && l.stage_updated_at)
    .map((l) => (Date.parse(l.stage_updated_at!) - Date.parse(l.quote_sent_at!)) / 86400000)
    .filter((d) => d >= 0)
    .sort((a, b) => a - b);
  if (!days.length) return null;
  const mid = Math.floor(days.length / 2);
  return Math.round(days.length % 2 ? days[mid] : (days[mid - 1] + days[mid]) / 2);
}

export function SalesLossPanel({ leads, userId, onSaved }: { leads: Lead[]; userId: string; onSaved: () => Promise<void> }) {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const all = leads as SalesLead[];
  const lost = all.filter((l) => l.stage === 'lost');
  const median = medianDaysToClose(all);

  const save = async (id: string, reason: string) => {
    setBusy(true);
    const { data, error } = await supabase
      .from('leads')
      .update({ lost_reason: reason || null })
      .eq('id', id)
      .eq('user_id', userId)
      .select('id');
    if (error || !data?.length) toast('Could not save the reason', 'error');
    else await onSaved();
    setBusy(false);
  };

  return (
    <section className="rounded-xl border border-border bg-bg-primary p-4 text-sm">
      <h2 className="mb-1 font-semibold">Why quotes were lost</h2>
      <p className="mb-3 text-text-secondary">
        Median days to close: <span className="tabular-nums">{median ?? '—'}</span>
      </p>
      {Object.entries(REASONS).map(([key, label]) => (
        <div key={key} className="flex justify-between py-0.5">
          <span>{label}</span>
          <span className="tabular-nums">{lost.filter((l) => l.lost_reason === key).length}</span>
        </div>
      ))}
      {lost.filter((l) => !l.lost_reason).slice(0, 5).map((l) => (
        <label key={l.id} className="mt-2 flex items-center justify-between gap-2 border-t border-border pt-2">
          <span className="min-w-0 truncate">{l.name}</span>
          <select className="focus-ring rounded-xl border border-border bg-bg-primary px-2 py-1" value="" disabled={busy} onChange={(e) => void save(l.id, e.target.value)}>
            <option value="">Choose reason</option>
            {Object.entries(REASONS).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
          </select>
        </label>
      ))}
    </section>
  );
}
