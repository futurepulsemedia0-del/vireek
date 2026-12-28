import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { createTransfer } from '@/lib/truckOps';
import { createPurchaseOrder } from '@/lib/truckStock';
import type { loadHub } from '@/lib/assetHub';

type Hub = Awaited<ReturnType<typeof loadHub>>;
type Alert = { id: string; title: string; message: string; severity: string };
const EN = { recall: 'Active recall alerts', none: 'No recall alerts on record.', recallErr: 'Could not load recall alerts. Do not assume there are none.', transfer: 'New transfer', from: 'From', to: 'To', part: 'Part', qty: 'Quantity', send: 'Create transfer', same: 'Choose a part, two different places and a whole quantity above zero.', result: 'Server response', po: 'Create purchase order for short truck stock', confirm: 'Press again to create it', done: 'Purchase order created. Review it before sending.', fail: 'The action failed', check: 'Check existing orders before retrying.' };
const FA: typeof EN = { recall: 'هشدارهای فعال فراخوان', none: 'هشدار فراخوانی ثبت نشده است.', recallErr: 'هشدارهای فراخوان بارگیری نشد. فرض نکنید که هشداری وجود ندارد.', transfer: 'انتقال جدید', from: 'از', to: 'به', part: 'قطعه', qty: 'تعداد', send: 'ساخت انتقال', same: 'قطعه، دو محل متفاوت و تعداد صحیح بیشتر از صفر انتخاب کنید.', result: 'پاسخ سرور', po: 'ساخت سفارش خرید برای کسری کامیون‌ها', confirm: 'برای ساخت دوباره بزنید', done: 'سفارش خرید ساخته شد. پیش از ارسال بررسی کنید.', fail: 'عملیات انجام نشد', check: 'پیش از تلاش دوباره، سفارش‌های موجود را بررسی کنید.' };
const card = 'rounded-xl border border-accent/30 bg-bg-secondary p-4';
const field = 'min-h-11 rounded-lg border border-accent/30 bg-bg-secondary px-3';

export function HubActions({ hub }: { hub: Hub }) {
  const t = document.documentElement.lang.startsWith('fa') ? FA : EN;
  const [places, setPlaces] = useState<{ id: string; name: string }[]>([]);
  const [alerts, setAlerts] = useState<{ list?: Alert[]; error?: boolean }>({});
  const [form, setForm] = useState({ from: '', to: '', part: '', qty: '1' });
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [po, setPo] = useState<'idle' | 'confirm' | 'locked'>('idle');

  useEffect(() => {
    let live = true;
    supabase.from('inventory_locations').select('id,name').eq('active', true).order('name')
      .then(({ data, error }) => { if (live) { setPlaces(data ?? []); if (error) setMsg(`${t.fail}: ${error.message}`); } });
    supabase.from('equipment_oem_alerts').select('id,title,message,severity').eq('alert_type', 'recall').eq('is_dismissed', false).order('created_at', { ascending: false })
      .then(({ data, error }) => live && setAlerts(error ? { error: true } : { list: data as Alert[] }));
    return () => { live = false; };
  }, [t]);

  const need = new Map<string, number>();
  const trucks = new Set(hub.trucks.map((x) => x.id));
  for (const s of hub.stock) {
    const p = hub.parts.find((x) => x.id === s.part_id);
    if (!p || !trucks.has(s.location_id) || s.quantity_on_hand > p.reorder_point) continue;
    const q = p.reorder_point + p.reorder_quantity - s.quantity_on_hand;
    if (q > 0) need.set(p.id, (need.get(p.id) ?? 0) + q);
  }

  const run = async (action: () => Promise<string>) => {
    setBusy(true); setMsg('');
    try { setMsg(await action()); } catch (e) { setMsg(`${t.fail}: ${(e as { message?: string }).message ?? ''} ${t.check}`); }
    setBusy(false);
  };
  const transfer = () => {
    const quantity = Number(form.qty);
    if (!form.from || !form.to || !form.part || form.from === form.to || !Number.isInteger(quantity) || quantity < 1) return setMsg(t.same);
    void run(async () => {
      const r = await createTransfer({ fromLocationId: form.from, toLocationId: form.to, lines: [{ part_id: form.part, quantity }] });
      setForm({ from: '', to: '', part: '', qty: '1' });
      return `${t.result}: ${r?.status ?? '—'}`;
    });
  };
  const order = () => {
    if (po === 'idle') return setPo('confirm');
    setPo('locked'); // stays locked even on failure: the server may already have created it
    void run(async () => { await createPurchaseOrder(null, [...need].map(([part_id, quantity]) => ({ part_id, quantity }))); return t.done; });
  };
  const select = (key: 'from' | 'to' | 'part', label: string, items: { id: string; name: string }[]) => (
    <select aria-label={label} className={field} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })}>
      <option value="">{label}</option>
      {items.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
    </select>
  );

  return (
    <>
      <section className={card}>
        <h2 className="mb-2 font-semibold">{t.recall}</h2>
        {alerts.error ? <p role="alert" className="text-warning">{t.recallErr}</p> : !alerts.list ? <p aria-busy="true">…</p> : !alerts.list.length ? <p>{t.none}</p> :
          alerts.list.map((a) => <div key={a.id} className="border-t border-accent/10 py-2"><b className="text-warning">{a.title} · {a.severity}</b><p>{a.message}</p></div>)}
      </section>
      <section className={card}>
        <h2 className="mb-2 font-semibold">{t.transfer}</h2>
        <div className="flex flex-wrap gap-2">
          {select('part', t.part, hub.parts)}
          {select('from', t.from, places)}
          {select('to', t.to, places)}
          <input aria-label={t.qty} type="number" min={1} step={1} className={`${field} w-24`} value={form.qty} onChange={(e) => setForm({ ...form, qty: e.target.value })} />
          <button className={field} disabled={busy} onClick={transfer}>{t.send}</button>
          <button className={field} disabled={busy || po === 'locked' || !need.size || hub.truncated} onClick={order}>{po === 'confirm' ? t.confirm : `${t.po} (${need.size})`}</button>
        </div>
        <p role="status" className="mt-2">{msg}</p>
      </section>
    </>
  );
}
