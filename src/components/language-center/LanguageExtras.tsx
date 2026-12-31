import { useEffect, useState, useSyncExternalStore } from 'react';
import {
  INTERP_LANGUAGES, NON_ENGLISH, DEFAULT_GREETINGS, interpLabel, loadInterpreterSettings, saveInterpreterSettings,
  translateLine, type InterpLang, type InterpreterSettings, type NonEnglish, type TranslateResponse,
} from '@/lib/interpreter';
import { SAFETY_INSTRUCTIONS } from '../../../supabase/functions/_shared/interpreter/safety';
import { localeCoverage } from '@/lib/localeCoverage';

const card = 'space-y-3 rounded-xl border border-border bg-bg-secondary p-4';
const control = 'min-h-11 rounded-lg border border-border-strong bg-bg-secondary px-3 text-sm';

export function Orb() {
  return (
    <svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true" fill="currentColor">
      {[6, 10, 14, 10, 6].map((h, i) => <rect key={i} x={6 + i * 6} y={20 - h / 2} width="3" height={h} rx="1.5" />)}
      <circle cx="20" cy="20" r="18" fill="none" stroke="currentColor" strokeWidth="1.5" opacity="0.4" />
    </svg>
  );
}

const subscribe = (cb: () => void) => {
  window.addEventListener('online', cb);
  window.addEventListener('offline', cb);
  return () => { window.removeEventListener('online', cb); window.removeEventListener('offline', cb); };
};

export function OfflineNotice({ fa }: { fa: boolean }) {
  const online = useSyncExternalStore(subscribe, () => navigator.onLine, () => true);
  return online ? null : <p role="status" className={card}>{fa ? 'آفلاین هستید. ممکن است داده‌ها قدیمی باشند.' : 'You’re offline. Data may be out of date.'}</p>;
}

function LangSelect({ value, onChange, label }: { value: InterpLang; onChange: (l: InterpLang) => void; label: string }) {
  return (
    <label className="flex flex-wrap items-center gap-2 text-sm">{label}
      <select className={control} value={value} onChange={(e) => onChange(e.target.value as InterpLang)}>
        {INTERP_LANGUAGES.map((l) => <option key={l} value={l}>{interpLabel(l)}</option>)}
      </select>
    </label>
  );
}

export function VoiceLanguages({ fa }: { fa: boolean }) {
  const [lang, setLang] = useState<InterpLang>('es');
  const [settings, setSettings] = useState<InterpreterSettings | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  useEffect(() => { loadInterpreterSettings().then(setSettings).catch(() => setError(true)); }, []);

  const extra = (NON_ENGLISH as readonly string[]).includes(lang) ? (lang as NonEnglish) : null;
  const active = !!extra && !!settings?.enabled_languages.includes(extra);
  const coverage = localeCoverage().find((r) => r.lang === lang)?.percent ?? 0;

  async function toggle() {
    if (!extra) return;
    if (!active && coverage < 60 && !confirm) return setConfirm(true);
    setBusy(true);
    setError(false);
    try {
      // Reload first so a change saved elsewhere on this page is not overwritten.
      const fresh = await loadInterpreterSettings();
      const set = new Set(fresh.enabled_languages);
      if (active) set.delete(extra); else set.add(extra);
      const next = { ...fresh, enabled_languages: [...set] };
      await saveInterpreterSettings(next);
      setSettings(next);
      setConfirm(false);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={card}>
      <LangSelect value={lang} label={fa ? 'زبان' : 'Language'} onChange={(l) => { setLang(l); setConfirm(false); }} />
      <h2 className="font-semibold">{fa ? 'متن خوشامدگویی مترجم' : 'Interpreter greeting'}</h2>
      <blockquote dir="auto" className="font-display text-xl">{settings?.greetings?.[lang] || DEFAULT_GREETINGS[lang]}</blockquote>
      {confirm && <p role="alert" className="text-sm">{fa ? `ترجمه‌ی رابط این زبان ${coverage}٪ است. برای تأیید دوباره بزنید.` : `Interface translation is ${coverage}% for this language. Press again to confirm.`}</p>}
      {error && <p role="alert" className="text-sm">{fa ? 'تنظیمات بارگذاری یا ذخیره نشد.' : 'Couldn’t load or save settings.'}</p>}
      {extra && settings && (
        <button type="button" className={control} disabled={busy} aria-pressed={active} onClick={() => void toggle()}>
          {active ? (fa ? 'غیرفعال کن' : 'Disable') : (fa ? 'فعال کن' : 'Enable')}
        </button>
      )}
    </section>
  );
}

export function LiveTranslator({ fa }: { fa: boolean }) {
  const [to, setTo] = useState<InterpLang>('es');
  const [text, setText] = useState('');
  const [result, setResult] = useState<TranslateResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function run() {
    setBusy(true);
    setError('');
    setResult(null);
    try {
      setResult(await translateLine(text.trim(), 'en', to, 'staff'));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={card}>
      <LangSelect value={to} label={fa ? 'ترجمه به' : 'Translate to'} onChange={(l) => { setTo(l); setResult(null); }} />
      <h2 className="font-semibold">{fa ? 'دستورهای ایمنی آماده' : 'Prepared safety instructions'}</h2>
      <ul className="space-y-2 text-sm">
        {Object.entries(SAFETY_INSTRUCTIONS).map(([key, lines]) => (
          <li key={key} className="rounded-lg border border-border p-3"><p dir="auto">{lines[to]}</p><p dir="ltr" className="text-text-secondary">{lines.en}</p></li>
        ))}
      </ul>
      <label className="block text-sm">{fa ? 'جمله‌ی انگلیسی' : 'English sentence'}
        <textarea dir="ltr" maxLength={500} value={text} onChange={(e) => { setText(e.target.value); setResult(null); }} className={`${control} mt-1 w-full py-2`} />
      </label>
      <button type="button" className={control} disabled={busy || !text.trim() || to === 'en'} onClick={() => void run()}>
        {busy ? '…' : fa ? 'ترجمه کن' : 'Translate'}
      </button>
      {error && <p role="alert" className="text-sm">{error}</p>}
      {result && (
        <div role="status">
          <p dir="auto" className="font-display text-xl">{result.translated}</p>
          <p className="text-sm text-text-secondary">{fa ? 'ترجمه‌ی ماشینی؛ ممکن است اشتباه باشد.' : 'Machine translated. May be wrong.'}</p>
          {!result.verification.critical_ok && <p role="alert" className="text-sm font-semibold">{fa ? 'جزئیات مهم (عدد، آدرس یا زمان) را بررسی کنید.' : 'Check critical details (numbers, address or time).'}</p>}
        </div>
      )}
    </section>
  );
}

export function FormatPreview({ fa }: { fa: boolean }) {
  const [locale, setLocale] = useState('en-US');
  const rows = [
    [fa ? 'تاریخ' : 'Date', new Intl.DateTimeFormat(locale, { dateStyle: 'full', timeStyle: 'short' }).format(new Date())],
    [fa ? 'پول' : 'Money', new Intl.NumberFormat(locale, { style: 'currency', currency: 'USD' }).format(1284.5)],
    [fa ? 'عدد' : 'Number', new Intl.NumberFormat(locale).format(1234567.89)],
  ];
  return (
    <section className={card}>
      <select aria-label={fa ? 'منطقه' : 'Region'} className={control} value={locale} onChange={(e) => setLocale(e.target.value)}>
        {['en-US', 'es-US', 'fa-IR', 'ar-SA', 'de-DE', 'fr-FR', 'ja-JP', 'hi-IN', 'zh-CN'].map((l) => <option key={l}>{l}</option>)}
      </select>
      <table className="w-full text-sm">
        <tbody>{rows.map(([k, v]) => <tr key={k} className="border-t border-border"><th scope="row" className="p-2 text-start font-medium">{k}</th><td className="p-2"><bdi>{v}</bdi></td></tr>)}</tbody>
      </table>
    </section>
  );
}
