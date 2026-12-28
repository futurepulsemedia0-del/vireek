import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { formatCents, type PriceBookItem } from '@/lib/priceBook';

const field = 'focus-ring rounded-xl border border-border bg-bg-primary px-3 py-1.5';

const marginPct = (price: number, cost: number | null) =>
  cost === null || price <= 0 ? null : ((price - cost) / price) * 100;
const show = (m: number | null) => (m === null ? '—' : `${Math.round(m)}%`);

export function PriceMarginPanel() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<PriceBookItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [target, setTarget] = useState(35);
  const [change, setChange] = useState(0);
  const [underOnly, setUnderOnly] = useState(false);

  useEffect(() => {
    if (!open) return;
    setFailed(false);
    void supabase
      .from('price_book_items')
      .select('*')
      .eq('active', true)
      .order('sort_order')
      .then(({ data, error }) => {
        if (error) setFailed(true);
        else setItems((data as PriceBookItem[]) ?? []);
      });
  }, [open]);

  const under = (i: PriceBookItem) => {
    const m = marginPct(i.price_cents, i.cost_cents);
    return m !== null && m < target;
  };
  const rows = (items ?? []).filter((i) => !underOnly || under(i));

  return (
    <section className="rounded-xl border border-border bg-bg-primary p-4 text-sm">
      <button type="button" aria-expanded={open} className={field} onClick={() => setOpen(!open)}>Price book margins</button>
      {open && failed && <p role="alert" className="mt-3">Could not load the price book.</p>}
      {open && !failed && !items && <p role="status" className="mt-3">Loading…</p>}
      {open && !failed && items && (
        <div className="mt-3 space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <label>Target margin % <input type="number" min={0} max={99} value={target} onChange={(e) => setTarget(Number(e.target.value))} className={`${field} w-20`} /></label>
            <label>Preview price change % <input type="number" min={-50} max={100} value={change} onChange={(e) => setChange(Number(e.target.value))} className={`${field} w-20`} /></label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={underOnly} onChange={(e) => setUnderOnly(e.target.checked)} /> Under target only</label>
          </div>
          <p className="text-text-secondary">
            {items.filter(under).length} under target · {items.filter((i) => i.cost_cents === null).length} without a cost
          </p>
          <div className="max-h-96 overflow-auto">
            <table className="w-full">
              <thead>
                <tr className="text-left text-text-secondary">
                  {['Service', 'Cost', 'Price', 'Margin', 'New price', 'New margin'].map((h) => <th key={h} scope="col" className="py-2 pr-3 font-medium">{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {rows.map((i) => {
                  const next = Math.max(0, Math.round(i.price_cents * (1 + change / 100)));
                  return (
                    <tr key={i.id} className="border-t border-border tabular-nums">
                      <td className="py-2 pr-3">{i.service_name}</td>
                      <td className="pr-3">{i.cost_cents === null ? '—' : formatCents(i.cost_cents)}</td>
                      <td className="pr-3">{formatCents(i.price_cents)}</td>
                      <td className="pr-3">{show(marginPct(i.price_cents, i.cost_cents))}{under(i) && ' (low)'}</td>
                      <td className="pr-3">{formatCents(next)}</td>
                      <td>{show(marginPct(next, i.cost_cents))}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!rows.length && <p className="py-4 text-center text-text-secondary">No items to show.</p>}
          </div>
          <p className="text-text-secondary">Preview only, nothing is saved. <Link to="/dashboard/price-book" className="underline">Edit prices in the price book</Link></p>
        </div>
      )}
    </section>
  );
}
