import { Suspense, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { DashboardLayout } from '@/components/DashboardNav';
import { UsageAlertBanner } from '@/components/billing/UsageAlertBanner';
import { useAuth } from '@/contexts/AuthContext';
import { useOverviewData } from '@/hooks/useOverviewData';
import { useOverviewT } from '@/i18n/overviewNamespace';
import { hasBusinessHours } from '@/lib/overview/model';
import { getOverviewStyle, useOverviewStyle } from '@/lib/overviewStyle';
import { CardSkeleton } from '@/components/loading/skeletons';
import { toStyleData } from '@/components/overviewStyles/adapter';
import { safeLazy } from '@/lib/safeLazy';
import '@/components/overviewStyles/conversation.css';
import '@/components/overviewStyles/ledger.css';
import '@/components/overviewStyles/mission.css';
import '@/components/overviewStyles/soft.css';

// Only the chosen style's code is downloaded.
const LOAD = {
  conversation: () => import('@/components/overviewStyles/conversation'),
  ledger: () => import('@/components/overviewStyles/ledger'),
  mission: () => import('@/components/overviewStyles/mission'),
  soft: () => import('@/components/overviewStyles/soft'),
} as const;

const loadCommand = () => import('@/pages/OverviewCommandPage').then((m) => ({ default: m.OverviewCommandPage }));
const OverviewCommandPage = safeLazy(loadCommand);
// Start downloading the default style together with this chunk, not after it has rendered.
if (getOverviewStyle() === 'command') void loadCommand().catch(() => {});

function OverviewLoading() {
  return (
    <DashboardLayout activeLabel="Overview">
      <div className="space-y-4" aria-busy="true">
        <CardSkeleton rows={2} />
        <CardSkeleton rows={4} />
      </div>
    </DashboardLayout>
  );
}

function StyledOverview({ style }: { style: keyof typeof LOAD }) {
  const nav = useNavigate();
  const { profile, isOwner, permissions } = useAuth();
  const data = useOverviewData({ live: false });
  const { lang } = useOverviewT(data.business?.assistant_name);
  const canMoney = isOwner || !!permissions?.can_view_billing;
  const design = useMemo(() => toStyleData({
    rows: data.rows, days: data.days, now: data.now, loading: data.loading, failed: data.issues.includes('calls'), canMoney,
    biz: profile?.company_name ?? '', phone: profile?.forwarding_number ?? '',
    done: { business: !!(profile?.company_name && hasBusinessHours(data.business?.business_hours)), phone: !!profile?.forwarding_number },
  }), [data.rows, data.days, data.now, data.loading, data.issues, data.business, canMoney, profile]);

  const host = useRef<HTMLDivElement>(null);
  const engine = useRef<{ update(d: unknown): void; destroy(): void } | null>(null);
  const latest = useRef({ design, data, nav });
  latest.current = { design, data, nav };

  // The style sheets read data-theme, so keep it in step with the app theme (the .dark class on <html>),
  // not with the operating system. Set before paint, so there is no flash of the wrong theme.
  useLayoutEffect(() => {
    const el = host.current;
    if (!el) return;
    const sync = () => {
      el.dataset.theme = document.documentElement.classList.contains('dark') ? 'dark' : 'light';
    };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, [style]);

  useEffect(() => {
    let cancelled = false;
    void LOAD[style]().then(({ mount }) => {
      if (cancelled || !host.current) return;
      engine.current = mount(host.current, {
        lang: lang === 'fa' ? 'fa' : 'en', data: latest.current.design,
        review: (id: string) => void latest.current.data.setReviewed([id], true),
        retry: () => void latest.current.data.retry(),
        go: () => latest.current.nav(latest.current.design.steps.find((s) => !s.done)?.k === 's3' ? '/dashboard/phone-numbers' : '/dashboard/business-profile'),
      });
    });
    return () => { cancelled = true; engine.current?.destroy(); engine.current = null; };
  }, [style, lang]);
  useEffect(() => { engine.current?.update(design); }, [design]);

  return (
    <DashboardLayout activeLabel="Overview">
      <UsageAlertBanner onUpgrade={() => nav('/dashboard/billing')} />
      <div ref={host} className={`vks-${style}`} />
    </DashboardLayout>
  );
}

export function OverviewSwitchPage() {
  const style = useOverviewStyle();
  return style === 'command'
    ? <Suspense fallback={<OverviewLoading />}><OverviewCommandPage /></Suspense>
    : <StyledOverview key={style} style={style} />;
}
