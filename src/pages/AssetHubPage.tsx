import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { DashboardLayout } from '@/components/DashboardNav';
import { listPassports, type PassportListItem } from '@/lib/equipmentPassport';
import { fitJobs, loadHub, loadLedger, LEDGER_PAGE, type Move } from '@/lib/assetHub';
import { HubExtras } from '@/components/assetHub/HubExtras';
import { HubActions } from '@/components/assetHub/HubActions';
import { LoadConfirm } from '@/components/assetHub/LoadConfirm';

const EN = { title: 'Equipment, Inventory & Fleet', trucks: 'Trucks', jobs: 'Jobs tomorrow', low: 'Lowest stock', ok: 'On the truck', miss: 'Missing', pass: 'Equipment passports', ledger: 'Stock ledger', all: 'All', none: 'Nothing to show yet.', err: 'Could not load this section.', retry: 'Retry', load: 'Loading…', cut: 'Only the first 1,000 rows are included; results may be incomplete.', prev: 'Previous', next: 'Next', manage: 'Manage inventory', warranty: 'Warranty until' };
const FA: typeof EN = { title: 'تجهیزات، انبار و ناوگان', trucks: 'کامیون‌ها', jobs: 'کارهای فردا', low: 'کم‌ترین موجودی', ok: 'روی کامیون هست', miss: 'کم است', pass: 'پاسپورت تجهیزات', ledger: 'دفتر حرکات', all: 'همه', none: 'هنوز چیزی برای نمایش نیست.', err: 'این بخش بارگیری نشد.', retry: 'تلاش دوباره', load: 'در حال بارگیری…', cut: 'فقط ۱۰۰۰ ردیف اول لحاظ شده؛ نتیجه ممکن است ناقص باشد.', prev: 'قبلی', next: 'بعدی', manage: 'مدیریت انبار', warranty: 'گارانتی تا' };
const TYPES = ['', 'receipt', 'usage', 'transfer_in', 'transfer_out', 'return', 'adjustment'];
const card = 'rounded-xl border border-accent/30 bg-bg-secondary p-4';
const btn = 'min-h-11 rounded-lg border border-accent/30 px-3 disabled:opacity-50';
const row = 'flex items-center justify-between gap-3 border-t border-accent/10 py-2';

function useLoad<T>(fn: () => Promise<T>) {
  const [state, set] = useState<{ data?: T; error?: boolean }>({});
  const [n, setN] = useState(0);
  useEffect(() => {
    let live = true;
    set({});
    fn().then((data) => live && set({ data }), () => live && set({ error: true }));
    return () => { live = false; };
  }, [fn, n]);
  return { ...state, retry: () => setN((x) => x + 1) };
}

export function AssetHubPage() {
  const t = document.documentElement.lang.startsWith('fa') ? FA : EN;
  const [truckId, setTruck] = useState('');
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const sync = () => setOnline(navigator.onLine);
    window.addEventListener('online', sync);
    window.addEventListener('offline', sync);
    return () => { window.removeEventListener('online', sync); window.removeEventListener('offline', sync); };
  }, []);
  const [type, setType] = useState('');
  const [page, setPage] = useState(0);
  const hub = useLoad(useCallback(() => loadHub(), []));
  const ledger = useLoad<Move[]>(useCallback(() => loadLedger(type, page), [type, page]));
  const passports = useLoad<PassportListItem[]>(listPassports);

  const wait = (s: { error?: boolean; retry: () => void }) => s.error
    ? <div role="alert">{t.err} <button className={btn} onClick={s.retry}>{t.retry}</button></div>
    : <p aria-busy="true">{t.load}</p>;

  const d = hub.data;
  const truck = d?.trucks.find((x) => x.id === truckId) ?? d?.trucks[0];
  const part = new Map(d?.parts.map((p) => [p.id, p]));
  const place = new Map(d?.trucks.map((x) => [x.id, x.name]));
  const fits = d && truck ? fitJobs(truck, d.jobs, d.needs, d.stock) : [];
  const low = (d?.stock ?? []).flatMap((s) => {
    const p = part.get(s.part_id);
    if (!p || s.location_id !== truck?.id) return [];
    const max = Math.max(1, p.reorder_point + p.reorder_quantity);
    return [{ p, qty: s.quantity_on_hand, max, ratio: s.quantity_on_hand / max }];
  }).sort((a, b) => a.ratio - b.ratio).slice(0, 6);

  return (
    <DashboardLayout activeLabel="Asset Hub">
      <div className="mx-auto max-w-6xl space-y-4">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-semibold">{t.title}</h1>
          <Link className="text-accent" to="/dashboard/inventory">{t.manage}</Link>
        </header>
        {!online && <p role="status" className="text-warning">{t === FA ? 'آفلاین هستید. داده‌ها ممکن است قدیمی باشند و ثبت غیرفعال است.' : 'You are offline. Data may be stale and saving is disabled.'}</p>}
        {!d ? wait(hub) : !truck ? <p className={card}>{t.none}</p> : (
          <>
            {d.truncated && <p role="status" className="text-warning">{t.cut}</p>}
            <HubExtras hub={d} truck={truck} onTruck={setTruck} />
            <fieldset disabled={!online} className="min-w-0 space-y-4"><HubActions hub={d} /></fieldset>
            <div className="grid gap-4 md:grid-cols-[260px_1fr]">
              <section className={card}>
                <h2 className="mb-2 font-semibold">{t.trucks}</h2>
                {d.trucks.map((x) => {
                  const f = fitJobs(x, d.jobs, d.needs, d.stock);
                  const ready = f.filter((j) => !j.missing.length).length;
                  return (
                    <button key={x.id} aria-pressed={x.id === truck.id} onClick={() => setTruck(x.id)} className={`${btn} mb-1 flex w-full items-center justify-between ${x.id === truck.id ? 'bg-accent/10' : ''}`}>
                      <span>{x.name}</span>
                      <span className={ready === f.length ? 'text-success' : 'text-warning'}>{ready}/{f.length}</span>
                    </button>
                  );
                })}
              </section>
              <section className={card}>
                <h2 className="font-semibold">{truck.name}</h2>
                <fieldset disabled={!online}><LoadConfirm key={truck.id} truckId={truck.id} /></fieldset>
                <h3 className="mt-3 text-sm font-semibold">{t.jobs}</h3>
                {!fits.length && <p>{t.none}</p>}
                {fits.map(({ job, missing }) => (
                  <div key={job.id} className={row}>
                    <span>{job.customer_name} · {job.service_type}</span>
                    <span className={missing.length ? 'text-warning' : 'text-success'}>
                      {missing.length ? `${t.miss}: ${missing.map((m) => part.get(m.part_id)?.name ?? '—').join(', ')}` : t.ok}
                    </span>
                  </div>
                ))}
                <h3 className="mt-3 text-sm font-semibold">{t.low}</h3>
                {!low.length && <p>{t.none}</p>}
                {low.map(({ p, qty, max, ratio }) => (
                  <div key={p.id} className={row}>
                    <span className="flex-1">{p.name}</span>
                    <span aria-hidden className="h-2 w-32 overflow-hidden rounded bg-accent/10">
                      <span className={`block h-full ${qty <= p.reorder_point ? 'bg-warning' : 'bg-accent'}`} style={{ width: `${Math.min(100, Math.max(0, ratio * 100))}%` }} />
                    </span>
                    <span className="tabular-nums">{qty}/{max}</span>
                  </div>
                ))}
              </section>
            </div>
          </>
        )}
        <section className={card}>
          <h2 className="mb-2 font-semibold">{t.pass}</h2>
          {!passports.data ? wait(passports) : !passports.data.length ? <p>{t.none}</p> : passports.data.slice(0, 8).map((p, i) => (
            <div key={p.code ?? i} className={row}>
              {p.code ? <Link className="text-accent" to={`/dashboard/equipment-passports/${p.code}`}>{p.equipment_type} · {p.make} {p.model}</Link> : <span>{p.equipment_type} · {p.make} {p.model}</span>}
              <span>{p.warranty_expires_at && `${t.warranty} ${p.warranty_expires_at}`}</span>
            </div>
          ))}
        </section>
        <section className={card}>
          <h2 className="mb-2 font-semibold">{t.ledger}</h2>
          <select aria-label={t.ledger} className={`${btn} bg-bg-secondary`} value={type} onChange={(e) => { setType(e.target.value); setPage(0); }}>
            {TYPES.map((x) => <option key={x} value={x}>{x || t.all}</option>)}
          </select>
          {!ledger.data ? wait(ledger) : !ledger.data.length ? <p>{t.none}</p> : ledger.data.map((m) => (
            <div key={m.id} className={row}>
              <span>{new Date(m.created_at).toLocaleDateString()}</span>
              <span className="flex-1">{part.get(m.part_id)?.name ?? '—'} · {place.get(m.location_id) ?? ''}</span>
              <span>{m.transaction_type}</span>
              <span dir="ltr" className="tabular-nums">{m.quantity_delta > 0 ? '+' : ''}{m.quantity_delta}</span>
            </div>
          ))}
          <div className="mt-2 flex gap-2">
            <button className={btn} disabled={!page} onClick={() => setPage(page - 1)}>{t.prev}</button>
            <button className={btn} disabled={(ledger.data?.length ?? 0) < LEDGER_PAGE} onClick={() => setPage(page + 1)}>{t.next}</button>
          </div>
        </section>
      </div>
    </DashboardLayout>
  );
}
