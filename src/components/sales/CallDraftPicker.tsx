import { useEffect, useState } from 'react';
import { supabase, type Call } from '@/lib/supabase';
import type { PriceBookItem } from '@/lib/priceBook';
import { useToast } from '@/contexts/ToastContext';

export interface DraftLine {
  id: string;
  description: string;
  quantity: number;
  unit_price_cents: number;
}

type CallRow = Pick<Call, 'id' | 'caller_name' | 'caller_phone' | 'call_datetime' | 'summary' | 'transcript'>;

function mentions(text: string, term: string): boolean {
  const clean = term.trim().toLowerCase();
  if (clean.length < 3) return false;
  const escaped = clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}($|[^\\p{L}\\p{N}])`, 'u').test(text);
}

export function CallDraftPicker({
  userId,
  items,
  onDraft,
}: {
  userId: string;
  items: PriceBookItem[];
  onDraft: (customer: string, lines: DraftLine[]) => void;
}) {
  const { toast } = useToast();
  const [calls, setCalls] = useState<CallRow[]>([]);

  useEffect(() => {
    void supabase
      .from('calls')
      .select('id, caller_name, caller_phone, call_datetime, summary, transcript')
      .eq('user_id', userId)
      .neq('status', 'spam')
      .order('call_datetime', { ascending: false })
      .limit(30)
      .then(({ data, error }) => {
        if (error) toast('Could not load calls', 'error');
        else setCalls((data as CallRow[]) ?? []);
      });
  }, [userId, toast]);

  const draft = (id: string) => {
    const call = calls.find((c) => c.id === id);
    if (!call) return;
    const text = `${call.summary ?? ''}\n${call.transcript ?? ''}`.toLowerCase();
    const lines = items
      .filter((i) => [i.service_name, ...(i.keywords ?? [])].some((term) => mentions(text, term)))
      .map((i) => ({ id: crypto.randomUUID(), description: i.service_name, quantity: 1, unit_price_cents: i.price_cents }));
    if (!lines.length) {
      toast('No price book items were mentioned in this call', 'info');
      return;
    }
    onDraft(call.caller_name ?? '', lines);
  };

  return (
    <select aria-label="Draft from a call" value="" onChange={(e) => draft(e.target.value)} className="focus-ring min-w-0 max-w-full rounded-xl border border-border bg-bg-primary px-3 py-1.5">
      <option value="">Draft from a call</option>
      {calls.map((c) => (
        <option key={c.id} value={c.id}>
          {c.caller_name ?? c.caller_phone ?? 'Unknown'} · {new Date(c.call_datetime).toLocaleDateString()}
        </option>
      ))}
    </select>
  );
}
