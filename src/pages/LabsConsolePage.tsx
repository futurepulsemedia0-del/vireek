import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { DashboardLayout } from '@/components/DashboardNav';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';
import manifest from '@/lib/surface/surface.manifest.json';
import { plainLabel } from '@/lib/surface/surface';

import { labState, needsReview, type LabRow as Row, type LabStatus as Status } from '@/lib/labsState';

const TEXT = {
  en: { title: 'Labs', banner: 'Experimental pages. Review each one before its expiry date.', total: 'Labs', registered: 'Registered', expired: 'Expired', retired: 'Retired', unset: 'Not registered', experimental: 'Experimental', beta: 'Beta', stable: 'Stable', graduated: 'Graduated', all: 'All', search: 'Search Labs', name: 'Name', status: 'Status', owner: 'Owner', expiry: 'Expires', save: 'Save', extend: 'Extend 90 days', evidence: 'Evidence (required to extend)', retire: 'Mark retired', restore: 'Restore', open: 'Open page', close: 'Close', error: 'The request failed. Try again.', retry: 'Retry', loading: 'Loading…', denied: 'Only the account owner can manage Labs.', empty: 'No matching Labs.', category: 'Category', ops: 'Operations', ai: 'AI', an: 'Analytics', net: 'Network', rating: 'Rated useful', catalog: 'Catalog', review: 'Quarterly review', policy: 'Policy', useful: 'Useful', notUseful: 'Not useful', wrong_numbers: 'Wrong numbers', hard_to_use: 'Hard to use', not_needed: 'Not needed', thanks: 'Saved.', confirm: 'Confirm retire', cancel: 'Cancel', undo: 'Undo', keep: 'Suggestion: review and extend', drop: 'Suggestion: retire (negative feedback)', rules: ['Every Lab has an owner and a status.', 'A new review record expires after 90 days.', 'Extension needs evidence, at most twice.', 'Retiring records the decision; it does not block the page.', 'Only the account owner can change records.'] },
  fa: { title: 'آزمایشگاه (Labs)', banner: 'صفحه‌های آزمایشی؛ هرکدام را پیش از انقضا مرور کنید.', total: 'کل Labs', registered: 'ثبت‌شده', expired: 'منقضی', retired: 'بازنشسته', unset: 'ثبت‌نشده', experimental: 'آزمایشی', beta: 'بتا', stable: 'پایدار', graduated: 'ارتقایافته', all: 'همه', search: 'جستجو در Labs', name: 'نام', status: 'وضعیت', owner: 'مالک', expiry: 'انقضا', save: 'ذخیره', extend: 'تمدید ۹۰ روزه', evidence: 'شواهد (برای تمدید الزامی)', retire: 'بازنشسته کن', restore: 'بازگردانی', open: 'باز کردن صفحه', close: 'بستن', error: 'درخواست ناموفق بود. دوباره تلاش کنید.', retry: 'تلاش دوباره', loading: 'در حال بارگذاری…', denied: 'فقط مالک حساب می‌تواند Labs را مدیریت کند.', empty: 'موردی پیدا نشد.', category: 'دسته', ops: 'عملیات', ai: 'هوش مصنوعی', an: 'تحلیل', net: 'شبکه', rating: 'رأی مفید', catalog: 'کاتالوگ', review: 'مرور فصلی', policy: 'سیاست', useful: 'مفید', notUseful: 'مفید نبود', wrong_numbers: 'عدد اشتباه', hard_to_use: 'استفاده سخت', not_needed: 'نیازی نیست', thanks: 'ثبت شد.', confirm: 'تأیید بازنشستگی', cancel: 'انصراف', undo: 'بازگردانی', keep: 'پیشنهاد: مرور و تمدید', drop: 'پیشنهاد: بازنشستگی (بازخورد منفی)', rules: ['هر Lab مالک و وضعیت دارد.', 'هر پرونده‌ی تازه پس از ۹۰ روز منقضی می‌شود.', 'تمدید شواهد می‌خواهد و حداکثر دو بار است.', 'بازنشستگی فقط تصمیم را ثبت می‌کند و صفحه را نمی‌بندد.', 'فقط مالک حساب پرونده‌ها را تغییر می‌دهد.'] },
};
const STATUSES: Status[] = ['experimental', 'beta', 'stable', 'graduated'];
const label = (p: string) => plainLabel(p, p.split('/').pop()!.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()));
const field = 'min-h-11 rounded-lg border border-[rgb(var(--border-strong))] bg-[rgb(var(--bg-secondary))] px-3 text-[rgb(var(--text-primary))]';
const muted = 'text-[rgb(var(--text-secondary))]';
const CATS = ['ops', 'ai', 'an', 'net'] as const;
type Cat = (typeof CATS)[number];
const MARK: Record<string, string> = { experimental: '▲', beta: '■', stable: '●', graduated: '✓', expired: '✕', retired: '—', unset: '○' };
const REASONS = ['wrong_numbers', 'hard_to_use', 'not_needed'] as const;

export function LabsConsolePage() {
  const { i18n } = useTranslation();
  const fa = i18n.language.startsWith('fa');
  const t = TEXT[fa ? 'fa' : 'en'];
  const { isOwner } = useAuth();
  const [rows, setRows] = useState<Map<string, Row>>(new Map());
  const [state, setState] = useState<'loading' | 'ok' | 'error'>('loading');
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('all');
  const [cat, setCat] = useState('all');
  const [category, setCategory] = useState('');
  const [ratings, setRatings] = useState<Map<string, [number, number]>>(new Map());
  const [path, setPath] = useState<string | null>(null);
  const [owner, setOwner] = useState('');
  const [status, setStatus] = useState<Status>('experimental');
  const [evidence, setEvidence] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [tab, setTab] = useState<'catalog' | 'review' | 'policy'>('catalog');
  const [sort, setSort] = useState({ key: 0, dir: 1 });
  const [votes, setVotes] = useState<Map<string, boolean>>(new Map());
  const [asking, setAsking] = useState<'' | 'retire' | 'reason'>('');
  const [note, setNote] = useState<{ text: string; undo?: string } | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);

  const close = useCallback(() => { setPath(null); opener.current?.focus(); }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = document.activeElement as HTMLElement;
      if (e.key === 'Escape' && path) close();
      if (e.key === '/' && !path && !/INPUT|TEXTAREA|SELECT/.test(el.tagName)) { e.preventDefault(); searchRef.current?.focus(); }
      if (e.key === 'Tab' && path && panelRef.current) {
        const f = [...panelRef.current.querySelectorAll<HTMLElement>('button:not([disabled]),input,select,textarea,a[href]')];
        const i = f.indexOf(el);
        if (e.shiftKey ? i <= 0 : i === f.length - 1) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0]?.focus(); }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [path, close]);
  useEffect(() => { if (!note) return; const id = setTimeout(() => setNote(null), 6000); return () => clearTimeout(id); }, [note]);

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('lab_reviews').select('path,owner_name,status,expires_at,extensions,evidence,retired_at,category');
    if (error) return setState('error');
    const fb = await supabase.from('lab_feedback').select('path,useful').order('created_at').limit(1000);
    if (fb.error) return setState('error');
    setVotes(new Map(fb.data.map((v) => [v.path as string, v.useful as boolean])));
    setRows(new Map((data as Row[]).map((r) => [r.path, r])));
    const sums = new Map<string, [number, number]>();
    for (const v of fb.data) { const [up, all] = sums.get(v.path) ?? [0, 0]; sums.set(v.path, [up + (v.useful ? 1 : 0), all + 1]); }
    setRatings(sums);
    setState('ok');
  }, []);
  useEffect(() => { if (isOwner) void load(); }, [isOwner, load]);

  const stateOf = (p: string) => labState(rows.get(p));
  const date = (p: string) => { const r = rows.get(p); return r ? new Intl.DateTimeFormat(fa ? 'fa-IR' : 'en-US', { dateStyle: 'medium' }).format(new Date(r.expires_at)) : '—'; };
  const open = (p: string) => { opener.current = document.activeElement as HTMLElement; setAsking(''); const r = rows.get(p); setPath(p); setOwner(r?.owner_name ?? ''); setStatus(r?.status ?? 'experimental'); setCategory(r?.category ?? ''); setEvidence(''); setFailed(false); };

  const write = async (patch: Partial<Row>) => {
    if (!path) return;
    setBusy(true); setFailed(false);
    const base = { owner_name: owner.trim(), status, category: category || null, ...patch };
    const { error } = rows.has(path)
      ? await supabase.from('lab_reviews').update(base).eq('path', path)
      : await supabase.from('lab_reviews').insert({ path, ...base });
    if (error) setFailed(true);
    else { setEvidence(''); setAsking(''); setNote({ text: `${label(path)}: ${t.thanks}`, undo: patch.retired_at ? path : undefined }); await load(); }
    setBusy(false);
  };

  const restore = async (p: string) => {
    const { error } = await supabase.from('lab_reviews').update({ retired_at: null }).eq('path', p);
    setNote(error ? { text: t.error } : null);
    if (!error) await load();
  };
  const vote = async (useful: boolean, reason?: string) => {
    const { error } = await supabase.from('lab_feedback').insert({ path, useful, reason });
    setAsking(''); setFailed(!!error);
    if (!error) { setNote({ text: t.thanks }); await load(); }
  };
  const cells = (p: string) => [label(p), t[stateOf(p) as Status], rows.get(p)?.owner_name ?? '', rows.get(p)?.expires_at ?? '9999'];

  const list = manifest.labs.filter((p) => (filter === 'all' || stateOf(p) === filter) && (cat === 'all' || rows.get(p)?.category === cat) && `${label(p)} ${rows.get(p)?.owner_name ?? ''}`.toLowerCase().includes(q.trim().toLowerCase()))
    .sort((x, y) => cells(x)[sort.key].localeCompare(cells(y)[sort.key], i18n.language) * sort.dir);
  const due = manifest.labs.filter((p) => needsReview(rows.get(p)));
  const count = (s: string) => manifest.labs.filter((p) => stateOf(p) === s).length;
  const chip = (p: string) => { const s = stateOf(p); return <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-medium ${s === 'expired' || s === 'experimental' ? 'bg-[rgb(var(--accent-subtle))]' : 'bg-[rgb(var(--bg-tertiary))]'}`}><span aria-hidden="true">{MARK[s]}</span>{t[s as Status]}</span>; };
  const rating = (p: string) => { const r = ratings.get(p); return r ? `${t.rating}: ${r[0]}/${r[1]}` : ''; };
  const current = path ? rows.get(path) : undefined;

  return (
    <DashboardLayout>
      <div dir={fa ? 'rtl' : 'ltr'} className="mx-auto max-w-6xl space-y-4 p-4 tabular-nums">
        <h1 className="font-display text-3xl font-medium">{t.title}</h1>
        <p className={`rounded-lg border border-[rgb(var(--accent-subtle-border))] bg-[rgb(var(--accent-subtle))] p-3 text-sm ${muted}`}>{t.banner}</p>
        {!isOwner ? <Card><p className="p-4">{t.denied}</p></Card>
        : state === 'loading' ? <div role="status" aria-label={t.loading} className="space-y-2">{[1, 2, 3, 4, 5].map((n) => <div key={n} className="h-11 animate-pulse rounded-lg bg-[rgb(var(--bg-tertiary))] motion-reduce:animate-none" />)}</div>
        : state === 'error' ? <div role="alert">{t.error} <Button onClick={() => void load()}>{t.retry}</Button></div>
        : <>
          <nav className="flex gap-1 border-b border-[rgb(var(--border-default))]">
            {(['catalog', 'review', 'policy'] as const).map((k) => <button key={k} type="button" aria-current={tab === k ? 'page' : undefined} onClick={() => setTab(k)} className={`min-h-11 border-b-2 px-4 ${tab === k ? 'border-[rgb(var(--accent-primary))] font-semibold' : `border-transparent ${muted}`}`}>{t[k]}</button>)}
          </nav>
          {tab === 'policy' && <Card><ol className="list-decimal space-y-3 p-4 ps-8">{t.rules.map((x) => <li key={x}>{x}</li>)}</ol></Card>}
          {tab === 'review' && (due.length ? <div className="grid gap-3 md:grid-cols-2">{due.map((p) => <Card key={p}><div className="space-y-2 p-4"><h2 className="font-semibold">{label(p)}</h2><p className={muted}>{t[stateOf(p) as Status]} · {date(p)}</p><p className={muted}>{rating(p)}</p><p>{votes.get(p) === false ? t.drop : t.keep}</p><Button onClick={() => open(p)}>{t.review}</Button></div></Card>)}</div> : <p>{t.empty}</p>)}
          {tab === 'catalog' && <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {[[t.total, manifest.labs.length], [t.registered, rows.size], [t.expired, count('expired')], [t.retired, count('retired')]].map(([k, v]) => (
              <Card key={k}><div className="p-3"><b className="block font-display text-3xl font-medium">{v}</b><span className="text-sm text-[rgb(var(--text-secondary))]">{k}</span></div></Card>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <input ref={searchRef} type="search" className={`${field} flex-1`} value={q} onChange={(e) => setQ(e.target.value)} placeholder={t.search} aria-label={t.search} />
            <select className={field} value={filter} onChange={(e) => setFilter(e.target.value)} aria-label={t.status}>
              {(['all', 'unset', ...STATUSES, 'expired', 'retired'] as const).map((s) => <option key={s} value={s}>{t[s]}</option>)}
            </select>
            <select className={field} value={cat} onChange={(e) => setCat(e.target.value)} aria-label={t.category}>
              {(['all', ...CATS] as const).map((c) => <option key={c} value={c}>{t.category}: {t[c]}</option>)}
            </select>
          </div>
          <Card>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead><tr>{[t.name, t.status, t.owner, t.expiry].map((h, n) => <th key={h} scope="col" aria-sort={sort.key !== n ? 'none' : sort.dir > 0 ? 'ascending' : 'descending'} className={`p-3 text-start font-medium ${muted}`}><button type="button" className="min-h-11" onClick={() => setSort({ key: n, dir: sort.key === n ? -sort.dir : 1 })}>{h}</button></th>)}</tr></thead>
                <tbody>{list.map((p) => (
                  <tr key={p} className="border-t border-black/10 dark:border-white/10">
                    <td className="p-3"><button type="button" className="min-h-11 font-semibold" onClick={() => open(p)}>{label(p)}</button><div className={`text-xs ${muted}`}>{rows.get(p)?.category ? t[rows.get(p)!.category as Cat] : ''} {rating(p)}</div></td>
                    <td className="p-3">{chip(p)}</td>
                    <td className="p-3">{rows.get(p)?.owner_name ?? '—'}</td>
                    <td className="p-3">{date(p)}</td>
                  </tr>
                ))}</tbody>
              </table>
              {!list.length && <p className="p-4">{t.empty}</p>}
            </div>
          </Card>
          </>}
        </>}
        {note && <div role="status" className="fixed bottom-4 start-4 z-[60] flex items-center gap-3 rounded-xl bg-[rgb(var(--text-primary))] px-4 py-3 text-[rgb(var(--bg-primary))]">{note.text}{note.undo && <button type="button" className="min-h-11 underline" onClick={() => void restore(note.undo!)}>{t.undo}</button>}</div>}
        {path && (
          <div role="dialog" aria-modal="true" aria-label={label(path)} className="fixed inset-0 z-50 flex justify-end bg-black/40">
            <div ref={panelRef} className="flex w-full max-w-lg flex-col gap-3 overflow-y-auto bg-[rgb(var(--bg-primary))] p-5 text-[rgb(var(--text-primary))]">
              <h2 className="font-display text-2xl font-medium">{label(path)}</h2>
              <p>{t[stateOf(path) as Status]} · {date(path)}</p>
              <input autoFocus className={field} value={owner} maxLength={80} onChange={(e) => setOwner(e.target.value)} placeholder={t.owner} aria-label={t.owner} />
              <select className={field} value={status} onChange={(e) => setStatus(e.target.value as Status)} aria-label={t.status}>{STATUSES.map((s) => <option key={s} value={s}>{t[s]}</option>)}</select>
              <select className={field} value={category} onChange={(e) => setCategory(e.target.value)} aria-label={t.category}><option value="">{t.category}</option>{CATS.map((c) => <option key={c} value={c}>{t[c]}</option>)}</select>
              <Button disabled={busy || !owner.trim()} onClick={() => void write({})}>{t.save}</Button>
              {current && <>
                <textarea className={`${field} py-2`} value={evidence} maxLength={2000} onChange={(e) => setEvidence(e.target.value)} placeholder={t.evidence} aria-label={t.evidence} />
                <Button disabled={busy || !owner.trim() || !evidence.trim() || current.extensions >= 2} onClick={() => void write({ evidence: evidence.trim(), extensions: current.extensions + 1 })}>{t.extend} ({current.extensions}/2)</Button>
                <Button disabled={busy || !owner.trim()} onClick={() => current.retired_at ? void write({ retired_at: null }) : setAsking('retire')}>{current.retired_at ? t.restore : t.retire}</Button>
                {asking === 'retire' && <div className="flex gap-2"><Button variant="danger" disabled={busy} onClick={() => void write({ retired_at: new Date().toISOString() })}>{t.confirm}</Button><Button variant="secondary" onClick={() => setAsking('')}>{t.cancel}</Button></div>}
              </>}
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" onClick={() => void vote(true)}>{t.useful}</Button>
                <Button variant="secondary" onClick={() => setAsking('reason')}>{t.notUseful}</Button>
                {asking === 'reason' && REASONS.map((x) => <Button key={x} variant="ghost" onClick={() => void vote(false, x)}>{t[x]}</Button>)}
              </div>
              {failed && <p role="alert">{t.error}</p>}
              <a className="underline" href={path}>{t.open}</a>
              <Button onClick={close}>{t.close}</Button>
            </div>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
