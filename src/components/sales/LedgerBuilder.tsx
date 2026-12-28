import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { formatCents, type PriceBookItem } from '@/lib/priceBook';
import { emptyTaxSelection, taxColumnsFromSelection } from '@/lib/salesTax';
import { checkMarginGuardrail, type MarginGuardrailResult } from '@/lib/marginGuardrail';
import { useToast } from '@/contexts/ToastContext';
import { CallDraftPicker } from '@/components/sales/CallDraftPicker';
import { CustomerPreview } from '@/components/sales/CustomerPreview';

type Line = { id: string; description: string; quantity: number; unit_price_cents: number };
const field = 'focus-ring rounded-xl border border-border bg-bg-primary px-3 py-1.5';

export function LedgerBuilder({ userId }: { userId: string }) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<PriceBookItem[]>([]);
  const [lines, setLines] = useState<Line[]>([]);
  const [customer, setCustomer] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [check, setCheck] = useState<MarginGuardrailResult | null>(null);

  useEffect(() => {
    if (!open) return;
    void supabase
      .from('price_book_items')
      .select('*')
      .eq('active', true)
      .order('sort_order')
      .then(({ data, error }) => {
        if (error) toast('Could not load the price book', 'error');
        else setItems((data as PriceBookItem[]) ?? []);
      });
  }, [open, toast]);

  const change = (next: Line[]) => {
    setLines(next);
    setSaved(false);
    setCheck(null);
  };
  const patch = (id: string, value: Partial<Line>) => change(lines.map((l) => (l.id === id ? { ...l, ...value } : l)));
  const add = (id: string) => {
    const item = items.find((i) => i.id === id);
    if (item) change([...lines, { id: crypto.randomUUID(), description: item.service_name, quantity: 1, unit_price_cents: item.price_cents }]);
  };
  const subtotal = lines.reduce((s, l) => s + Math.round(l.quantity * l.unit_price_cents), 0);

  const save = async () => {
    setSaving(true);
    const { data, error } = await supabase
      .from('quotes')
      .insert({
        user_id: userId,
        customer_name: customer.trim(),
        line_items: lines.map(({ description, quantity, unit_price_cents }) => ({ description, quantity, unit_price_cents })),
        ...taxColumnsFromSelection(emptyTaxSelection()),
      })
      .select('id')
      .single();
    if (error || !data) {
      toast('Could not save the quote', 'error');
    } else {
      setSaved(true);
      toast('Quote saved', 'success');
      try {
        setCheck(await checkMarginGuardrail(data.id));
      } catch {
        toast('Saved, but the margin check failed. Check it before sending.', 'error');
      }
    }
    setSaving(false);
  };

  return (
    <section className="rounded-xl border border-border bg-bg-primary p-4 text-sm">
      <button type="button" aria-expanded={open} className={field} onClick={() => setOpen(!open)}>Project ledger</button>
      {open && (
        <div className="mt-3 space-y-3">
          <div className="flex flex-wrap gap-2">
            {!lines.length && <CallDraftPicker userId={userId} items={items} onDraft={(name, next) => { setCustomer(name); change(next); }} />}
            <input aria-label="Customer name" placeholder="Customer name" value={customer} onChange={(e) => { setCustomer(e.target.value); setSaved(false); }} className={field} />
            <select aria-label="Add price book item" value="" onChange={(e) => add(e.target.value)} className={`${field} min-w-0 max-w-full`}>
              <option value="">Add from price book</option>
              {items.map((i) => <option key={i.id} value={i.id}>{i.service_name} · {formatCents(i.price_cents)}</option>)}
            </select>
          </div>
          {lines.map((l) => (
            <div key={l.id} className="flex flex-wrap items-center gap-2 border-t border-border pt-2">
              <span className="min-w-0 flex-1">{l.description}</span>
              <input type="number" min={0} step="any" aria-label={`Quantity of ${l.description}`} value={l.quantity} onChange={(e) => patch(l.id, { quantity: Math.max(0, Number(e.target.value)) })} className={`${field} w-24`} />
              <input type="number" min={0} step="0.01" aria-label={`Unit price of ${l.description}`} value={l.unit_price_cents / 100} onChange={(e) => patch(l.id, { unit_price_cents: Math.max(0, Math.round(Number(e.target.value) * 100)) })} className={`${field} w-32`} />
              <span className="tabular-nums">{formatCents(Math.round(l.quantity * l.unit_price_cents))}</span>
              <button type="button" className={field} onClick={() => change(lines.filter((x) => x.id !== l.id))}>Remove</button>
            </div>
          ))}
          <CustomerPreview customer={customer} lines={lines} />
          <p className="font-semibold">Subtotal before tax: {formatCents(subtotal)}</p>
          <button type="button" className={`${field} disabled:opacity-50`} disabled={saving || saved || !customer.trim() || !lines.length} onClick={() => void save()}>
            {saving ? 'Saving…' : saved ? 'Saved' : 'Save quote'}
          </button>
          {check && (
            <p role="status">
              Margin: {check.margin_pct ?? '—'}% (floor {check.margin_floor_pct}%). {check.can_send ? 'Within the floor.' : 'Below the floor: do not send without approval.'}
            </p>
          )}
          {saved && <Link to="/dashboard/quotes" className="underline">Open Quotes to set tax and send</Link>}
        </div>
      )}
    </section>
  );
}
