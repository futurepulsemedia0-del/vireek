import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { supabase } from '@/lib/supabase';
import { featureLabel, formatHours, formatMoney, monthLabel } from '@/lib/valueScoreboard';

interface Snapshot {
  company: string | null; month: string; currency: string; measured: number; estimated: number; minutes: number;
  lines: { feature: string; cents: number }[]; expires_at: string;
}

export function SharedStatementPage() {
  const fa = useTranslation().i18n.language.startsWith('fa');
  const tr = (en: string, f: string) => (fa ? f : en);
  const [state, setState] = useState<Snapshot | 'loading' | 'gone' | 'error'>('loading');

  useEffect(() => {
    const meta = document.createElement('meta');
    meta.name = 'robots'; meta.content = 'noindex, nofollow';
    document.head.appendChild(meta);
    const token = window.location.hash.slice(1);
    if (!token) setState('gone');
    else void supabase.rpc('value_share_read', { p_token: token }).then(({ data, error }) => setState(error ? 'error' : (data as Snapshot | null) ?? 'gone'));
    return () => meta.remove();
  }, []);

  if (typeof state === 'string') {
    const text = state === 'loading' ? tr('Loading…', 'در حال بارگذاری…')
      : state === 'gone' ? tr('This link has expired or was revoked.', 'این لینک منقضی یا لغو شده است.')
        : tr('Could not load. Refresh to try again.', 'بارگذاری نشد. صفحه را تازه کنید.');
    return <main dir={fa ? 'rtl' : 'ltr'} className="min-h-screen bg-bg-primary p-8 text-center text-text-secondary" role="status">{text}</main>;
  }
  const money = (c: number) => formatMoney(c, state.currency);
  const rows: [string, string][] = [
    ...state.lines.map((l): [string, string] => [featureLabel(l.feature), money(l.cents)]),
    [tr('Measured', 'اندازه‌گیری‌شده'), money(state.measured)],
    [tr('Estimated (separate)', 'تخمینی (جدا)'), money(state.estimated)],
    [tr('Time saved (estimated)', 'زمان صرفه‌جویی‌شده (تخمینی)'), formatHours(state.minutes)],
  ];
  return (
    <main dir={fa ? 'rtl' : 'ltr'} className="min-h-screen bg-bg-primary px-4 py-10">
      <div className="mx-auto max-w-2xl rounded-2xl border border-border bg-bg-secondary p-6">
        <h1 className="text-2xl font-bold text-text-primary">{tr('Value statement', 'صورت‌حساب ارزش')} · {monthLabel(state.month)}</h1>
        <p className="mt-1 text-sm text-text-secondary">{state.company} · {tr('Revenue, not profit.', 'درآمد است، نه سود.')}</p>
        <table className="mt-5 w-full text-sm tabular-nums">
          <tbody>{rows.map(([k, v]) => (<tr key={k} className="border-t border-border"><th scope="row" className="py-3 text-start font-medium text-text-primary">{k}</th><td className="py-3 text-end text-text-primary">{v}</td></tr>))}</tbody>
        </table>
        <p className="mt-4 text-xs text-text-secondary">{tr('Link expires', 'انقضای لینک')}: {new Date(state.expires_at).toLocaleDateString(fa ? 'fa-IR' : 'en-US')}</p>
      </div>
    </main>
  );
}
