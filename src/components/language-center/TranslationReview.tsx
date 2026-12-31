import { useEffect, useState } from 'react';
import { translateLine, type InterpLang } from '@/lib/interpreter';
import type { UiLang } from '@/lib/localeCoverage';

const files = import.meta.glob<Record<string, unknown>>(['../../locales/en/*.json', '../../locales/*/en.json'], { eager: true, import: 'default' });

function english() {
  const out = new Map<string, string>();
  const walk = (ns: string, value: unknown, prefix: string) => {
    if (typeof value === 'string') out.set(`${ns}:${prefix}`, value);
    else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) walk(ns, v, prefix ? `${prefix}.${k}` : k);
  };
  for (const [path, json] of Object.entries(files)) {
    const [a, b] = path.replace(/^.*\/locales\//, '').replace(/\.json$/, '').split('/');
    walk(a === 'en' ? b : a, json, '');
  }
  return out;
}

const placeholders = (s: string) => (s.match(/\{\{[^}]+\}\}|<\/?[\w]+\/?>/g) ?? []).sort().join('|');
type Item = { text: string; approved: boolean };
type Store = Record<string, Item>;

const read = (key: string): Store => {
  try { return JSON.parse(localStorage.getItem(key) ?? '{}') as Store; } catch { return {}; }
};

/** Drafts live in this browser only. Approved strings are copied out and committed to src/locales. */
export function TranslationReview({ lang, missing, fa }: { lang: UiLang; missing: string[]; fa: boolean }) {
  const storageKey = `vireek-translation-review:${lang}`;
  const [source] = useState(english);
  const [store, setStore] = useState<Store>(() => read(storageKey));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => { setStore(read(storageKey)); setMessage(''); }, [storageKey]);

  // Plural bases have no single source string, so they are not queued.
  const queue = missing.filter((k) => source.has(k) && !store[k]?.approved);
  const key = queue[0];
  const original = key ? source.get(key)! : '';
  const draft = key ? store[key]?.text ?? '' : '';
  const valid = !!draft.trim() && placeholders(draft) === placeholders(original);
  const approved = Object.entries(store).filter(([k, v]) => v.approved && missing.includes(k));

  function save(k: string, item: Item) {
    setStore((prev) => {
      const next = { ...prev, [k]: item };
      try { localStorage.setItem(storageKey, JSON.stringify(next)); } catch { setMessage(fa ? 'در این مرورگر ذخیره نشد.' : 'Couldn’t save in this browser.'); }
      return next;
    });
  }

  async function suggest() {
    const k = key;
    setBusy(true);
    setMessage('');
    try {
      const res = await translateLine(original, 'en', lang as InterpLang, 'staff');
      save(k, { text: res.translated, approved: false });
    } catch (e) {
      setMessage(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    const out: Record<string, Record<string, string>> = {};
    for (const [k, v] of approved) {
      const at = k.indexOf(':');
      (out[k.slice(0, at)] ??= {})[k.slice(at + 1)] = v.text;
    }
    try {
      await navigator.clipboard.writeText(JSON.stringify(out, null, 2));
      setMessage(fa ? 'کپی شد.' : 'Copied.');
    } catch {
      setMessage(fa ? 'کپی نشد.' : 'Copy failed.');
    }
  }

  const button = 'min-h-11 rounded-lg border border-border-strong px-4 text-sm';
  return (
    <section className="space-y-3 rounded-xl border border-border bg-bg-secondary p-4 text-sm">
      <h2 className="font-semibold">{fa ? 'صف بازبینی' : 'Review queue'} · {queue.length}</h2>
      {lang === 'en' || !key ? <p>{fa ? 'صف خالی است.' : 'The queue is empty.'}</p> : (
        <>
          <p dir="ltr" className="font-mono text-xs text-text-secondary">{key}</p>
          <p dir="ltr">{original}</p>
          <textarea dir="auto" aria-label={fa ? 'ترجمه' : 'Translation'} value={draft} onChange={(e) => save(key, { text: e.target.value, approved: false })} className="min-h-24 w-full rounded-lg border border-border-strong bg-bg-secondary p-3" />
          {!!draft && !valid && <p role="alert">{fa ? 'متغیرها و تگ‌ها باید مثل متن اصلی بمانند.' : 'Keep the same variables and tags as the source.'}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="button" className={button} disabled={busy} onClick={() => void suggest()}>{busy ? '…' : fa ? 'پیشنهاد ماشینی' : 'Machine draft'}</button>
            <button type="button" className={button} disabled={!valid} onClick={() => save(key, { text: draft, approved: true })}>{fa ? 'تأیید' : 'Approve'}</button>
          </div>
        </>
      )}
      <button type="button" className={button} disabled={!approved.length} onClick={() => void copy()}>{fa ? 'کپی تأییدشده‌ها' : 'Copy approved'} ({approved.length})</button>
      <p role="status">{message}</p>
    </section>
  );
}
