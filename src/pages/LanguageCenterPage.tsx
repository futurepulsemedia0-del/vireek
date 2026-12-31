import { useCallback, useEffect, useMemo, useState, type KeyboardEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { DashboardLayout } from '@/components/DashboardNav';
import { InterpreterSettingsCard } from '@/components/interpreter/InterpreterSettingsCard';
import { RegionalSettingsCard } from '@/components/settings/RegionalSettingsCard';
import { supabase } from '@/lib/supabase';
import { localeCoverage, type UiLang } from '@/lib/localeCoverage';
import { TranslationReview } from '@/components/language-center/TranslationReview';
import { Orb, OfflineNotice, VoiceLanguages, LiveTranslator, FormatPreview } from '@/components/language-center/LanguageExtras';

const TABS = ['coverage', 'sarah', 'interpreter', 'translations', 'regional'] as const;
type Tab = (typeof TABS)[number];

const TEXT = {
  en: {
    title: 'Language Center', sub: 'Interface translation, customer languages, interpreter and regional formats.',
    coverage: 'Coverage', sarah: 'Sarah voice', interpreter: 'Interpreter', translations: 'Translations', regional: 'Regional formats',
    language: 'Language', ui: 'Interface', customers: 'Customers', complete: 'Complete', partial: 'Partial', low: 'Experimental',
    none: 'No customers use this language yet.', staff: 'Set by staff', auto: 'Detected from call', self: 'Set by customer',
    loading: 'Loading…', error: 'Couldn’t load customers.', retry: 'Retry', unnamed: 'Unnamed customer',
    voice: 'Per-language voice quality is not measured yet, so no error rates are shown.',
    missing: 'missing keys', copy: 'Copy keys', copied: 'Copied', copyFail: 'Copy failed', done: 'Nothing is missing.', more: 'more',
  },
  fa: {
    title: 'مرکز زبان', sub: 'ترجمه‌ی رابط، زبان مشتریان، مترجم و فرمت منطقه‌ای.',
    coverage: 'پوشش', sarah: 'صدای Sarah', interpreter: 'مترجم', translations: 'ترجمه‌ها', regional: 'فرمت منطقه',
    language: 'زبان', ui: 'رابط', customers: 'مشتریان', complete: 'کامل', partial: 'جزئی', low: 'آزمایشی',
    none: 'هنوز مشتری‌ای با این زبان نیست.', staff: 'ثبت‌شده توسط تیم', auto: 'تشخیص از تماس', self: 'ثبت‌شده توسط مشتری',
    loading: 'در حال بارگذاری…', error: 'مشتریان بارگذاری نشدند.', retry: 'تلاش دوباره', unnamed: 'مشتری بدون نام',
    voice: 'کیفیت صدا برای هر زبان هنوز اندازه‌گیری نشده، پس نرخ خطایی نمایش داده نمی‌شود.',
    missing: 'کلید ترجمه‌نشده', copy: 'کپی کلیدها', copied: 'کپی شد', copyFail: 'کپی نشد', done: 'چیزی کم نیست.', more: 'مورد دیگر',
  },
};

type Customer = { id: string; name: string | null; preferred_language: string | null; preferred_language_source: string | null };

const card = 'rounded-xl border border-border bg-bg-secondary p-4';
const button = 'min-h-11 rounded-lg border border-border-strong px-4 text-sm';
const nativeName = (code: string) => new Intl.DisplayNames([code], { type: 'language' }).of(code) ?? code;

export function LanguageCenterPage() {
  const { i18n } = useTranslation();
  const t = i18n.language.startsWith('fa') ? TEXT.fa : TEXT.en;
  const { hash } = useLocation();
  const navigate = useNavigate();
  const tab: Tab = TABS.find((x) => `#${x}` === hash) ?? 'coverage';
  const rows = useMemo(localeCoverage, []);
  const [selected, setSelected] = useState<UiLang>('es');
  const [customers, setCustomers] = useState<Customer[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [copyState, setCopyState] = useState('');

  const load = useCallback(async () => {
    setFailed(false);
    setCustomers(null);
    // RLS scopes rows to the signed-in account. Page through: PostgREST caps each response.
    const all: Customer[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase
        .from('customers')
        .select('id, name, preferred_language, preferred_language_source')
        .not('preferred_language', 'is', null)
        .order('id')
        .range(from, from + 999);
      if (error) return setFailed(true);
      all.push(...((data ?? []) as Customer[]));
      if ((data?.length ?? 0) < 1000) break;
    }
    setCustomers(all);
  }, []);
  useEffect(() => void load(), [load]);

  const open = (next: Tab) => navigate({ hash: next }, { replace: true });
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const dir = document.documentElement.dir === 'rtl' ? -1 : 1;
    const next = TABS[(TABS.indexOf(tab) + step * dir + TABS.length) % TABS.length];
    open(next);
    document.getElementById(`lc-tab-${next}`)?.focus();
  };

  const current = rows.find((r) => r.lang === selected)!;
  const mine = customers?.filter((c) => c.preferred_language === selected) ?? [];
  const source: Record<string, string> = { staff: t.staff, auto_detected: t.auto, customer: t.self };
  const status = (p: number) => (p >= 95 ? `● ${t.complete}` : p >= 60 ? `◐ ${t.partial}` : `○ ${t.low}`);

  const customerState = failed ? (
    <p role="alert" className="text-sm">{t.error} <button type="button" className={button} onClick={() => void load()}>{t.retry}</button></p>
  ) : !customers ? (
    <p role="status" className="text-sm text-text-secondary">{t.loading}</p>
  ) : null;

  const picker = (
    <label className="flex items-center gap-2 text-sm">
      {t.language}
      <select className={`${button} bg-bg-secondary`} value={selected} onChange={(e) => { setSelected(e.target.value as UiLang); setCopyState(''); }}>
        {rows.map((r) => <option key={r.lang} value={r.lang}>{nativeName(r.lang)}</option>)}
      </select>
    </label>
  );

  return (
    <DashboardLayout activeLabel="Language Center">
      <div className="mx-auto max-w-6xl space-y-4 p-4 text-text-primary sm:p-6">
        <header>
          <h1 className="flex items-center gap-3 font-display text-2xl"><Orb />{t.title}</h1>
          <OfflineNotice fa={i18n.language.startsWith('fa')} />
          <p className="mt-1 text-sm text-text-secondary">{t.sub}</p>
        </header>
        <div role="tablist" aria-label={t.title} onKeyDown={onKey} className="flex gap-1 overflow-x-auto border-b border-border">
          {TABS.map((x) => (
            <button key={x} id={`lc-tab-${x}`} type="button" role="tab" aria-selected={tab === x} aria-controls="lc-panel" tabIndex={tab === x ? 0 : -1} onClick={() => open(x)}
              className={`min-h-11 whitespace-nowrap border-b-2 px-4 text-sm ${tab === x ? 'border-current font-semibold' : 'border-transparent text-text-secondary'}`}>
              {t[x]}
            </button>
          ))}
        </div>
        <div id="lc-panel" role="tabpanel" aria-labelledby={`lc-tab-${tab}`} className="space-y-4">
          {tab === 'coverage' && (
            <div className="grid gap-4 lg:grid-cols-2">
              <div className={`${card} overflow-x-auto`}>
                <table className="w-full text-sm">
                  <thead><tr className="text-text-secondary">{[t.language, t.ui, t.customers, ''].map((h, i) => <th key={i} scope="col" className="p-2 text-start font-medium">{h}</th>)}</tr></thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.lang} className="border-t border-border">
                        <th scope="row" className="p-1 text-start"><button type="button" aria-pressed={r.lang === selected} onClick={() => setSelected(r.lang)} className={`${button} w-full text-start ${r.lang === selected ? 'font-semibold ring-2 ring-current' : ''}`}>{nativeName(r.lang)}</button></th>
                        <td className="p-2">{r.percent}%</td>
                        <td className="p-2">{customers ? customers.filter((c) => c.preferred_language === r.lang).length : '—'}</td>
                        <td className="p-2">{status(r.percent)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <section className={card}>
                <h2 className="mb-2 font-semibold">{nativeName(selected)} · {t.customers}</h2>
                {customerState ?? (mine.length ? (
                  <ul className="max-h-96 space-y-1 overflow-y-auto text-sm">
                    {mine.map((c) => <li key={c.id} className="flex justify-between gap-3 rounded-lg border border-border p-3"><bdi>{c.name || t.unnamed}</bdi><span className="text-text-secondary">{source[c.preferred_language_source ?? '']}</span></li>)}
                  </ul>
                ) : <p className="text-sm text-text-secondary">{t.none}</p>)}
              </section>
            </div>
          )}
          {tab === 'sarah' && <><p className={`${card} text-sm`}>{t.voice}</p><VoiceLanguages fa={i18n.language.startsWith('fa')} /></>}
          {tab === 'interpreter' && <><LiveTranslator fa={i18n.language.startsWith('fa')} /><InterpreterSettingsCard /></>}
          {tab === 'translations' && (
            <section className={`${card} space-y-3`}>
              {picker}
              <p className="text-sm">{current.missing.length ? `${current.missing.length} ${t.missing}` : t.done}</p>
              {current.missing.length > 0 && (
                <>
                  <button type="button" className={button} onClick={() => navigator.clipboard.writeText(current.missing.join('\n')).then(() => setCopyState(t.copied), () => setCopyState(t.copyFail))}>{t.copy}</button>
                  <span role="status" className="ms-2 text-sm">{copyState}</span>
                  <ul dir="ltr" className="max-h-96 overflow-auto font-mono text-xs">{current.missing.slice(0, 200).map((k) => <li key={k}>{k}</li>)}</ul>
                  {current.missing.length > 200 && <p className="text-sm text-text-secondary">+{current.missing.length - 200} {t.more}</p>}
                </>
              )}
            </section>
          )}
          {tab === 'translations' && <TranslationReview lang={selected} missing={current.missing} fa={i18n.language.startsWith('fa')} />}
          {tab === 'regional' && <><FormatPreview fa={i18n.language.startsWith('fa')} /><RegionalSettingsCard /></>}
        </div>
      </div>
    </DashboardLayout>
  );
}
