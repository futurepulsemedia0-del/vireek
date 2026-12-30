import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

export const cx = (...a: (string | false | null | undefined)[]): string => a.filter(Boolean).join(' ');
const focus = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[rgb(var(--focus-ring))]';
export const card = 'rounded-[12px] border border-[rgb(var(--border-default))] bg-[rgb(var(--bg-secondary))] p-4';
export const btn = cx(
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-[8px] border border-[rgb(var(--border-strong))] bg-[rgb(var(--bg-secondary))] px-4 text-sm font-medium text-[rgb(var(--text-primary))]',
  'transition-[opacity,transform] duration-[120ms] active:translate-y-px',
  'disabled:cursor-not-allowed disabled:border-transparent disabled:bg-[rgb(var(--disabled-bg))] disabled:text-[rgb(var(--disabled-fg))]', focus,
);
export const btnPrimary = cx(btn, '!border-transparent !bg-[rgb(var(--cta-fill))] !text-[rgb(var(--on-cta))] disabled:!bg-[rgb(var(--disabled-bg))] disabled:!text-[rgb(var(--disabled-fg))]');
export const btnDanger = cx(btn, '!border-[rgb(var(--danger-text))] !bg-[rgb(var(--danger-subtle))] !text-[rgb(var(--danger-text))]');
export const field = cx('min-h-11 rounded-[8px] border border-[rgb(var(--border-strong))] bg-[rgb(var(--bg-secondary))] px-3 text-sm text-[rgb(var(--text-primary))]', focus);
export const focusRing = focus;

const tones = {
  ok: 'bg-[rgb(var(--success-subtle))] text-[rgb(var(--success-text))]',
  no: 'bg-[rgb(var(--danger-subtle))] text-[rgb(var(--danger-text))]',
  wait: 'bg-[rgb(var(--warning-subtle))] text-[rgb(var(--warning-text))]',
  neutral: 'bg-[rgb(var(--bg-tertiary))] text-[rgb(var(--text-secondary))]',
} as const;
export function Tag({ tone = 'neutral', children }: { tone?: keyof typeof tones; children: ReactNode }) {
  return <span className={cx('inline-flex items-center rounded-[6px] px-2 py-0.5 text-xs font-medium', tones[tone])}>{children}</span>;
}

export function useFormat() {
  const { i18n } = useTranslation();
  const lang = i18n.language;
  return useMemo(() => {
    const num = new Intl.NumberFormat(lang);
    const money = new Intl.NumberFormat(lang, { style: 'currency', currency: 'USD' });
    const date = new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeStyle: 'short' });
    return {
      num: (n: number) => num.format(n),
      money: (cents: number) => money.format(cents / 100),
      date: (iso: string) => date.format(new Date(iso)),
    };
  }, [lang]);
}
export function useNow(ms = 60_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const id = setInterval(() => setNow(new Date()), ms); return () => clearInterval(id); }, [ms]);
  return now;
}
export function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => { const id = setTimeout(() => setV(value), ms); return () => clearTimeout(id); }, [value, ms]);
  return v;
}
/** true only after `ms` of continuous truth (no flash for fast loads). */
export function useDelayed(flag: boolean, ms = 150): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!flag) { setOn(false); return; }
    const id = setTimeout(() => setOn(true), ms);
    return () => clearTimeout(id);
  }, [flag, ms]);
  return on;
}
