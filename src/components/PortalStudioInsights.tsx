import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Card } from '@/components/ui/Card';
import { fetchBrandSettings } from '@/lib/branding';
import { supabase } from '@/lib/supabase';

// [portal tab, studio section that hides it, English, Persian]
const TABS = [
  ['jobs', '', 'My Appointments', 'نوبت‌های من'], ['quotes', 'quote', 'Quotes', 'پیش‌فاکتورها'],
  ['equipment', 'equipment', 'Equipment', 'تجهیزات'], ['referral', '', 'Refer & Earn', 'معرفی دوستان'],
  ['request', 'submit', 'Request Service', 'درخواست خدمت'], ['profile', '', 'My Info', 'اطلاعات من'],
] as const;
// studio sections shown inside the appointments tab
const BLOCKS = [
  ['booking', 'Book new service', 'رزرو خدمت'], ['pay', 'Pay now', 'پرداخت'],
  ['wallet', 'Wallet pass', 'کارت کیف پول'], ['history', 'Past Service', 'سوابق'],
] as const;

export function PortalPhonePreview({ owner, business, surfaces }: {
  owner?: string; business?: string | null; surfaces: Record<string, boolean>;
}) {
  const { i18n } = useTranslation();
  const fa = !!i18n.language?.startsWith('fa');
  const [active, setActive] = useState<string>('jobs');
  const [color, setColor] = useState('');
  useEffect(() => {
    let live = true;
    if (owner) fetchBrandSettings(owner).then((b) => live && setColor(b?.primary_color ?? '')).catch(() => undefined);
    return () => { live = false; };
  }, [owner]);

  const tabs = TABS.filter(([, s]) => !s || surfaces[s]);
  const current = tabs.find(([k]) => k === active) ?? tabs[0];

  return (
    <aside aria-label={fa ? 'پیش‌نمایش' : 'Preview'} className="mx-auto w-full max-w-xs overflow-hidden rounded-[2rem] border-4 border-border bg-bg-primary lg:sticky lg:top-20">
      <div className="border-b border-border p-4 font-semibold text-text-primary" style={{ borderTop: `4px solid ${color || 'transparent'}` }}>{business}</div>
      <div className="flex flex-wrap gap-1 p-2">
        {tabs.map(([k, , en, f]) => (
          <button key={k} type="button" aria-pressed={k === current[0]} onClick={() => setActive(k)}
            className="min-h-11 rounded-control border border-border px-2 text-xs text-text-primary aria-pressed:bg-bg-tertiary aria-pressed:font-semibold">
            {fa ? f : en}
          </button>
        ))}
      </div>
      <div className="min-h-72 space-y-2 p-3">
        {current[0] === 'jobs'
          ? BLOCKS.filter(([k]) => surfaces[k]).map(([k, en, f]) => (
              <div key={k} className="rounded-2xl border border-border bg-bg-secondary p-4 text-sm text-text-primary">{fa ? f : en}</div>
            ))
          : <div className="rounded-2xl border border-border bg-bg-secondary p-4 text-sm font-semibold text-text-primary">{fa ? current[3] : current[2]}</div>}
      </div>
    </aside>
  );
}

export function PortalJourneyStats() {
  const { i18n } = useTranslation();
  const fa = !!i18n.language?.startsWith('fa');
  const [stats, setStats] = useState<Record<string, number> | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    void supabase.rpc('get_portal_tab_stats').then(({ data, error }) => {
      if (error) setFailed(true);
      else setStats(Object.fromEntries(((data ?? []) as { tab: string; customers: number }[]).map((r) => [r.tab, Number(r.customers)])));
    });
  }, []);
  const max = Math.max(1, ...Object.values(stats ?? {}));

  return (
    <Card className="space-y-2 p-4">
      <h2 className="font-semibold text-text-primary">{fa ? 'مشتریان بازدیدکننده در ۳۰ روز' : 'Customers by section, last 30 days'}</h2>
      {failed && <p role="alert" className="text-sm text-text-primary">{fa ? 'آمار بارگذاری نشد.' : 'Could not load stats.'}</p>}
      {stats && TABS.map(([k, , en, f]) => (
        <div key={k} className="text-sm text-text-primary">
          <div className="flex justify-between"><span>{fa ? f : en}</span><span>{stats[k] ?? 0}</span></div>
          <div className="h-2 rounded-full bg-bg-tertiary"><div className="h-2 rounded-full bg-accent" style={{ width: `${((stats[k] ?? 0) / max) * 100}%` }} /></div>
        </div>
      ))}
    </Card>
  );
}
