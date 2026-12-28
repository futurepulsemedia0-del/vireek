import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { fitJobs, type loadHub, type Truck } from '@/lib/assetHub';

type Hub = Awaited<ReturnType<typeof loadHub>>;
type Inspection = { vehicle_id: string; created_at: string; declared_unsafe: boolean };
const EN = { tech: 'Technician', disp: 'Dispatcher', own: 'Owner', pur: 'Purchasing', ready: 'jobs ready on this truck', none: 'Nothing to show.', short: 'Stock lines at or below reorder point', order: 'to order', open: 'Open inventory to transfer or order', search: 'Search parts ( / )', dvir: 'Vehicle inspections, last 30 days', sent: 'submitted', unsafe: 'unsafe', err: 'Could not load inspections.', keys: 'J / K: next or previous truck' };
const FA: typeof EN = { tech: 'تکنسین', disp: 'دیسپچر', own: 'مالک', pur: 'خرید', ready: 'کار روی این کامیون آماده است', none: 'چیزی برای نمایش نیست.', short: 'ردیف‌های موجودی در حد سفارش مجدد یا کمتر', order: 'برای سفارش', open: 'انتقال یا سفارش در صفحه‌ی انبار', search: 'جستجوی قطعه ( / )', dvir: 'بازرسی خودروها، ۳۰ روز اخیر', sent: 'ثبت‌شده', unsafe: 'ناایمن', err: 'بازرسی‌ها بارگیری نشد.', keys: 'J / K: کامیون بعدی یا قبلی' };
const ROLES = ['tech', 'disp', 'own', 'pur'] as const;
const card = 'rounded-xl border border-accent/30 bg-bg-secondary p-4';
const row = 'flex items-center justify-between gap-3 border-t border-accent/10 py-2';

export function HubExtras({ hub, truck, onTruck }: { hub: Hub; truck: Truck; onTruck: (id: string) => void }) {
  const t = document.documentElement.lang.startsWith('fa') ? FA : EN;
  const [role, setRole] = useState<(typeof ROLES)[number]>('tech');
  const [q, setQ] = useState('');
  const [dvir, setDvir] = useState<{ list?: Inspection[]; names?: Map<string, string>; error?: boolean }>({});
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let live = true;
    const since = new Date(Date.now() - 30 * 864e5).toISOString();
    Promise.all([
      supabase.from('vehicle_inspections').select('vehicle_id,created_at,declared_unsafe').gte('created_at', since).limit(1000),
      supabase.from('vehicles').select('*'),
    ]).then(([i, v]) => {
      if (!live) return;
      if (i.error || v.error) return setDvir({ error: true });
      const names = new Map((v.data ?? []).map((x) => [String(x.id), String(x.name ?? x.license_plate ?? x.id)]));
      setDvir({ list: i.data as Inspection[], names });
    }, () => live && setDvir({ error: true }));
    return () => { live = false; };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || /INPUT|SELECT|TEXTAREA/.test((e.target as HTMLElement).tagName)) return;
      if (e.key === '/') { e.preventDefault(); input.current?.focus(); return; }
      const step = e.code === 'KeyJ' ? 1 : e.code === 'KeyK' ? -1 : 0;
      if (!step) return;
      const n = hub.trucks.length;
      onTruck(hub.trucks[(hub.trucks.findIndex((x) => x.id === truck.id) + step + n) % n].id);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [hub, truck, onTruck]);

  const parts = new Map(hub.parts.map((p) => [p.id, p]));
  const places = new Map(hub.trucks.map((x) => [x.id, x.name]));
  const short = hub.stock.flatMap((s) => {
    const p = parts.get(s.part_id);
    return p && places.has(s.location_id) && s.quantity_on_hand <= p.reorder_point
      ? [{ s, p, need: p.reorder_point + p.reorder_quantity - s.quantity_on_hand }] : [];
  });
  const fits = fitJobs(truck, hub.jobs, hub.needs, hub.stock);
  const found = q.trim() ? hub.parts.filter((p) => `${p.name} ${p.part_number ?? ''}`.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 8) : [];

  return (
    <>
      <section className={card}>
        <div className="flex flex-wrap gap-2">
          {ROLES.map((r) => (
            <button key={r} aria-pressed={role === r} onClick={() => setRole(r)} className={`min-h-11 rounded-lg border border-accent/30 px-3 ${role === r ? 'bg-accent/10' : ''}`}>{t[r]}</button>
          ))}
        </div>
        {role === 'tech' && <p className="mt-3">{truck.name}: {fits.filter((f) => !f.missing.length).length}/{fits.length} {t.ready}</p>}
        {role === 'disp' && (hub.jobs.length ? hub.jobs.map((job) => {
          const able = hub.trucks.filter((x) => !fitJobs({ ...x, assigned_technician_id: 'any' }, [{ ...job, assigned_technician_id: 'any' }], hub.needs, hub.stock)[0].missing.length);
          return <div key={job.id} className={row}><span>{job.customer_name} · {job.service_type}</span><span>{able.map((x) => x.name).join(', ') || '—'}</span></div>;
        }) : <p className="mt-3">{t.none}</p>)}
        {role === 'own' && <p className="mt-3">{t.short}: <b className="text-warning">{short.length}</b></p>}
        {role === 'pur' && (short.length ? short.slice(0, 20).map(({ s, p, need }) => (
          <div key={`${s.location_id}${p.id}`} className={row}><span>{p.name} · {places.get(s.location_id)}</span><span>{need} {t.order}</span></div>
        )) : <p className="mt-3">{t.none}</p>)}
        <Link className="mt-3 inline-block text-accent" to="/dashboard/inventory">{t.open}</Link>
      </section>
      <section className={card}>
        <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => {
          // A barcode scanner types the code and presses Enter.
          if (e.key === 'Enter') e.currentTarget.select();
        }} aria-label={t.search} placeholder={t.search} className="min-h-11 w-full rounded-lg border border-accent/30 bg-bg-secondary px-3" />
        {q.trim() && !found.length && <p className="mt-2">{t.none}</p>}
        {found.map((p) => <div key={p.id} className={row}><span>{p.name} · {p.part_number}</span><span>{hub.stock.filter((s) => s.part_id === p.id && places.has(s.location_id)).map((s) => `${places.get(s.location_id)}: ${s.quantity_on_hand - s.quantity_reserved}`).join(' · ') || '—'}</span></div>)}
        <p className="mt-2 text-sm opacity-70">{t.keys}</p>
      </section>
      <section className={card}>
        <h2 className="mb-2 font-semibold">{t.dvir}</h2>
        {dvir.error ? <p role="alert">{t.err}</p> : !dvir.list ? <p aria-busy="true">…</p> : !dvir.list.length ? <p>{t.none}</p> :
          [...(dvir.names ?? [])].map(([id, name]) => {
            const mine = dvir.list!.filter((x) => x.vehicle_id === id);
            const bad = mine.filter((x) => x.declared_unsafe).length;
            return <div key={id} className={row}><span>{name}</span><span>{mine.length} {t.sent}{bad > 0 && <b className="text-warning"> · {bad} {t.unsafe}</b>}</span></div>;
          })}
      </section>
    </>
  );
}
