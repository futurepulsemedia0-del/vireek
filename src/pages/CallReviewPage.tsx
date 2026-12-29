import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, X } from 'lucide-react';
import { DashboardLayout } from '@/components/DashboardNav';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { supabase, type Call } from '@/lib/supabase';
import { useSensitiveCall } from '@/lib/privacy/useSensitiveCall';
import { isSealedMarker } from '@/lib/trustPack/envelope';
import { SealedAudio } from '@/components/trust-pack/SealedContent';
import { formatLength, insights, needsReview, reviewReasons, type ReviewCall } from '@/lib/callReview';

const COLUMNS = 'id,caller_name,caller_phone,call_datetime,duration_seconds,summary,status,sentiment,is_emergency,price_accuracy_status,objections_resolved,call_score,missed_opportunity_reason,recommended_follow_up,coaching_tip,booking_outcome,call_reviews(call_id)';
const LIMIT = 500;
const STATUS: Record<Call['status'], string> = { new_lead: 'New lead', booked: 'Booked', missed: 'Missed', callback_requested: 'Callback', spam: 'Spam' };
const VIEWS = {
  review: { label: 'Needs review', test: needsReview },
  all: { label: 'All calls', test: () => true },
  emergency: { label: 'Emergency', test: (c: ReviewCall) => c.is_emergency },
  missed: { label: 'Missed', test: (c: ReviewCall) => c.status === 'missed' },
};
type View = keyof typeof VIEWS;
const FA: Record<string, string> = {
  'Calls review': 'بررسی تماس‌ها', 'Needs review': 'نیازمند بررسی', 'All calls': 'همه‌ی تماس‌ها', Emergency: 'اضطراری', Missed: 'ازدست‌رفته',
  Callback: 'تماس مجدد', Negative: 'منفی', 'Price mismatch': 'مغایرت قیمت', 'Open objection': 'اعتراض حل‌نشده', 'New lead': 'سرنخ جدید', Booked: 'رزرو شده', Spam: 'هرزنامه',
  'Search calls': 'جست‌وجوی تماس', 'Loading calls…': 'در حال بارگذاری…', 'Could not load calls.': 'تماس‌ها بارگذاری نشدند.', Retry: 'تلاش دوباره', 'No calls here.': 'تماسی نیست.',
  'Show more': 'بیشتر', 'Unknown caller': 'تماس‌گیرنده‌ی ناشناس', 'No summary.': 'خلاصه‌ای نیست.', 'Correct the outcome': 'اصلاح نتیجه', Confirm: 'تأیید', 'Saving…': 'در حال ذخیره…',
  'Listen and read transcript': 'شنیدن و خواندن متن', 'Open full call and recording': 'صفحه‌ی کامل تماس', 'QA score': 'امتیاز کیفیت', 'Lost opportunity': 'فرصت ازدست‌رفته',
  'Follow-up': 'پیگیری', Coaching: 'آموزش', Review: 'بررسی', QA: 'کیفیت', Revenue: 'فروش', 'Average score': 'میانگین امتیاز', 'Scored calls': 'تماس‌های امتیازدار',
  'Lowest scores': 'کمترین امتیازها', 'Booking rate': 'نرخ رزرو', 'Not booked': 'رزرو نشده', 'Why calls were not booked': 'دلایل رزرو نشدن', 'No data yet.': 'هنوز داده‌ای نیست.',
  'Open AI Quality': 'صفحه‌ی کیفیت', 'Open revenue ledger': 'دفتر درآمد',
  'Review saved.': 'بررسی ذخیره شد.', 'Could not save the review.': 'ذخیره‌ی بررسی ناموفق بود.', 'Keys: J / K move, C confirm, Esc close.': 'کلیدها: J و K حرکت، C تأیید، Esc بستن.',
};
const box = 'rounded-xl border border-border bg-bg-primary';
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

function Player({ url }: { url: string }) {
  const [rate, setRate] = useState(1);
  return (
    <SealedAudio url={url}>
      {(src) => (
        <div className="space-y-2">
          <audio controls preload="none" src={src} className="w-full" ref={(el) => { if (el) el.playbackRate = rate; }} onPlay={(e) => { e.currentTarget.playbackRate = rate; }} />
          <div className="flex gap-2">
            {[1, 1.5, 2].map((r) => (
              <button key={r} type="button" aria-pressed={rate === r} onClick={() => setRate(r)}
                className={`rounded-lg border px-2 py-1 text-xs ${rate === r ? 'border-accent text-accent' : 'border-border'}`}>{r}×</button>
            ))}
          </div>
        </div>
      )}
    </SealedAudio>
  );
}

/** One logged read per explicit click: recording + transcript of the selected call. */
function Sensitive({ id }: { id: string }) {
  const s = useSensitiveCall(id);
  if (s.status === 'loading') return <p role="status" className="text-sm">Loading recording…</p>;
  if (s.status === 'error') return <p role="alert" className="text-sm text-danger">Recording and transcript are not available here. Open the full call.</p>;
  return (
    <div className="space-y-2">
      {s.recordingUrl ? <Player url={s.recordingUrl} /> : <p className="text-sm">No recording.</p>}
      {!s.transcript ? <p className="text-sm">No transcript.</p>
        : isSealedMarker(s.transcript) ? <p className="text-sm">Encrypted transcript. Open the full call to unlock it.</p>
        : <pre dir="auto" className="max-h-72 overflow-auto whitespace-pre-wrap font-sans text-sm">{s.transcript}</pre>}
    </div>
  );
}

export function CallReviewPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [calls, setCalls] = useState<ReviewCall[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [view, setView] = useState<View>('review');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [transcriptId, setTranscriptId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [shown, setShown] = useState(50);
  const [tab, setTab] = useState<'Review' | 'QA' | 'Revenue'>('Review');
  const [fa, setFa] = useState(false);
  const t = (s: string) => (fa ? FA[s] ?? s : s);
  const stats = useMemo(() => insights(calls), [calls]);
  const open = (id: string) => { setTab('Review'); setView('all'); setSearch(''); setSelectedId(id); };

  const load = useCallback(async () => {
    if (!user) return;
    setState('loading');
    const { data, error } = await supabase.from('calls').select(COLUMNS).order('call_datetime', { ascending: false }).limit(LIMIT);
    if (error) { setState('error'); return; }
    const rows = (data ?? []) as unknown as (ReviewCall & { call_reviews: unknown })[];
    setCalls(rows.map(({ call_reviews, ...c }) => ({ ...c, reviewed: Array.isArray(call_reviews) ? call_reviews.length > 0 : !!call_reviews })));
    setState('ready');
  }, [user]);
  useEffect(() => { void load(); }, [load]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return calls.filter((c) => VIEWS[view].test(c) && (!q || [c.caller_name, c.caller_phone, c.summary].some((v) => v?.toLowerCase().includes(q))));
  }, [calls, view, search]);
  const selected = calls.find((c) => c.id === selectedId) ?? null;

  const review = async (status: Call['status']) => {
    if (!selected || saving) return;
    setSaving(true);
    const { error } = await supabase.rpc('review_call', { p_call_id: selected.id, p_status: status });
    setSaving(false);
    if (error) { toast(t('Could not save the review.'), 'error'); return; }
    const next = rows[rows.findIndex((c) => c.id === selected.id) + 1];
    setCalls((prev) => prev.map((c) => (c.id === selected.id ? { ...c, status, reviewed: true } : c)));
    setSelectedId(view === 'review' ? next?.id ?? null : selected.id);
    toast(t('Review saved.'), 'success');
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (tab !== 'Review' || e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).closest('input,select,textarea')) return;
      if (e.key === 'Escape') setSelectedId(null);
      else if (e.key === 'j' || e.key === 'k') {
        const i = rows.findIndex((c) => c.id === selectedId);
        const n = Math.max(0, Math.min(rows.length - 1, i + (e.key === 'j' ? 1 : -1)));
        setSelectedId(rows[n]?.id ?? null);
        setShown((s) => Math.max(s, n + 1));
      } else if (e.key === 'c' && selected && !e.repeat) void review(selected.status);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <DashboardLayout activeLabel="Call Review">
      <div dir={fa ? 'rtl' : 'ltr'} lang={fa ? 'fa' : 'en'} className="mx-auto max-w-7xl space-y-4">
        <header>
          <h1 className="text-xl font-semibold">{t('Calls review')}</h1>
          <p className="text-sm">{fa ? `${LIMIT} تماس آخر.` : `Latest ${LIMIT} calls.`} {t('Keys: J / K move, C confirm, Esc close.')}</p>
          <div className="mt-3 flex gap-2 border-b border-border">
            {(['Review', 'QA', 'Revenue'] as const).map((k) => (
              <button key={k} type="button" aria-pressed={tab === k} onClick={() => setTab(k)}
                className={`border-b-2 px-3 py-2 text-sm ${tab === k ? 'border-accent text-accent' : 'border-transparent'}`}>{t(k)}</button>
            ))}
            <button type="button" className="ms-auto px-3 text-sm" onClick={() => setFa(!fa)}>{fa ? 'English' : 'فارسی'}</button>
          </div>
        </header>
        <div className={tab === 'Review' ? 'flex flex-wrap items-center gap-2' : 'hidden'}>
          {(Object.keys(VIEWS) as View[]).map((v) => (
            <button key={v} type="button" aria-pressed={view === v} onClick={() => { setView(v); setShown(50); }}
              className={`rounded-lg border px-3 py-2 text-sm ${view === v ? 'border-accent bg-accent/10 text-accent' : 'border-border bg-bg-primary'}`}>
              {t(VIEWS[v].label)} <strong>{calls.filter(VIEWS[v].test).length}</strong>
            </button>
          ))}
          <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('Search calls')} aria-label={t('Search calls')}
            className={`${box} ms-auto px-3 py-2 text-sm`} />
        </div>

        {state === 'loading' && <p role="status">{t('Loading calls…')}</p>}
        {state === 'error' && <div role="alert" className={`${box} p-4`}>{t('Could not load calls.')} <button type="button" className="text-accent underline" onClick={() => void load()}>{t('Retry')}</button></div>}
        {state === 'ready' && tab !== 'Review' && (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-3">
              {(tab === 'QA' ? [['Average score', stats.average], ['Scored calls', stats.scored]] as const
                : [['Booking rate', stats.rate == null ? null : `${stats.rate}%`], ['Booked', stats.booked], ['Not booked', stats.notBooked]] as const)
                .map(([k, v]) => <div key={k} className={`${box} p-4`}><p className="text-sm">{t(k)}</p><p className="text-2xl font-semibold tabular-nums">{v ?? '—'}</p></div>)}
            </div>
            <section className={`${box} p-4`}>
              <h2 className="mb-2 font-semibold">{t(tab === 'QA' ? 'Lowest scores' : 'Why calls were not booked')}</h2>
              {(tab === 'QA' ? stats.lowest.length : stats.reasons.length) === 0 && <p className="text-sm">{t('No data yet.')}</p>}
              <ul className="divide-y divide-border text-sm">
                {tab === 'QA' ? stats.lowest.map((c) => (
                  <li key={c.id}><button type="button" onClick={() => open(c.id)} className="flex w-full justify-between gap-3 py-2 text-start">
                    <span dir="auto">{c.caller_name || c.caller_phone || t('Unknown caller')}</span><strong>{c.call_score}</strong></button></li>
                )) : stats.reasons.map(([r, n]) => <li key={r} className="flex justify-between gap-3 py-2"><span dir="auto">{r}</span><strong>{n}</strong></li>)}
              </ul>
            </section>
            <Link className="text-sm text-accent underline" to={tab === 'QA' ? '/dashboard/ai-quality' : '/dashboard/recovery'}>{t(tab === 'QA' ? 'Open AI Quality' : 'Open revenue ledger')}</Link>
          </div>
        )}
        {state === 'ready' && tab === 'Review' && (
          <div className={`grid gap-4 ${selected ? 'lg:grid-cols-[1fr_24rem]' : ''}`}>
            <div className={`${box} overflow-hidden`}>
              {rows.length === 0 && <p className="p-6 text-center text-sm">{t('No calls here.')}</p>}
              <ul className="divide-y divide-border">
                {rows.slice(0, shown).map((c) => (
                  <li key={c.id}>
                    <button type="button" onClick={() => setSelectedId(c.id)} aria-current={c.id === selectedId}
                      className={`grid w-full grid-cols-[1fr_auto] gap-1 p-3 text-start text-sm md:grid-cols-[8rem_1fr_7rem_1fr_4rem_3rem] ${c.id === selectedId ? 'bg-accent/10' : 'hover:bg-accent/5'}`}>
                      <span>{when(c.call_datetime)}</span>
                      <span className="truncate font-medium">{c.caller_name || c.caller_phone || t('Unknown caller')}</span>
                      <span>{t(STATUS[c.status])}</span>
                      <span className={c.is_emergency ? 'text-danger' : ''}>{reviewReasons(c).map(t).join(' · ')}{c.reviewed ? ' ✓' : ''}</span>
                      <span className="tabular-nums">{formatLength(c.duration_seconds)}</span>
                      <span className="tabular-nums">{c.call_score ?? '—'}</span>
                    </button>
                  </li>
                ))}
              </ul>
              {rows.length > shown && <button type="button" className="w-full border-t border-border p-3 text-sm text-accent" onClick={() => setShown((s) => s + 50)}>{t('Show more')}</button>}
            </div>

            {selected && (
              <aside aria-label="Call preview" className={`${box} fixed inset-x-0 bottom-0 z-40 max-h-[80vh] space-y-3 overflow-auto p-4 lg:sticky lg:top-4 lg:z-0 lg:self-start`}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="font-semibold">{selected.caller_name || t('Unknown caller')}</h2>
                    <p className="text-sm"><bdi dir="ltr">{selected.caller_phone}</bdi> · {when(selected.call_datetime)}</p>
                  </div>
                  <button type="button" aria-label="Close preview" onClick={() => setSelectedId(null)}><X size={18} /></button>
                </div>
                <p dir="auto" className="text-sm">{selected.summary || t('No summary.')}</p>
                <dl className="space-y-1 text-sm">
                  {([['QA score', selected.call_score], ['Lost opportunity', selected.missed_opportunity_reason],
                    ['Follow-up', selected.recommended_follow_up], ['Coaching', selected.coaching_tip]] as const)
                    .filter(([, v]) => v != null && v !== '')
                    .map(([k, v]) => <div key={k}><dt className="inline font-medium">{t(k)}: </dt><dd dir="auto" className="inline">{v}</dd></div>)}
                </dl>
                <label className="block text-sm font-medium">{t('Correct the outcome')}
                  <select value={selected.status} disabled={saving} onChange={(e) => void review(e.target.value as Call['status'])} className={`${box} mt-1 w-full px-3 py-2`}>
                    {Object.entries(STATUS).map(([k, label]) => <option key={k} value={k}>{t(label)}</option>)}
                  </select>
                </label>
                <button type="button" disabled={saving} onClick={() => void review(selected.status)}
                  className="flex w-full items-center justify-center gap-2 rounded-lg bg-accent px-3 py-2 text-sm font-medium text-white disabled:opacity-50">
                  <Check size={16} /> {t(saving ? 'Saving…' : 'Confirm')}
                </button>
                {transcriptId === selected.id ? <Sensitive key={selected.id} id={selected.id} />
                  : <button type="button" className="block text-sm text-accent underline" onClick={() => setTranscriptId(selected.id)}>{t('Listen and read transcript')}</button>}
                <Link to={`/dashboard/calls/${selected.id}`} className="block text-sm text-accent underline">{t('Open full call and recording')}</Link>
              </aside>
            )}
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
