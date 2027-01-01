import { useEffect, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { DashboardLayout } from '@/components/DashboardNav';
import { openPalette } from '@/components/GlobalSearchPalette';
import { UsageAlertBanner } from '@/components/billing/UsageAlertBanner';
import { useAuth } from '@/contexts/AuthContext';
import { useOverviewData } from '@/hooks/useOverviewData';
import { useSystemHealth } from '@/hooks/useSystemHealth';
import { useOverviewT } from '@/i18n/overviewNamespace';
import { hasBusinessHours } from '@/lib/overview/model';
import { toDesignData } from '@/components/commandOverview/adapter';
import { mountCommandCenter } from '@/components/commandOverview/engine';
import '@/components/commandOverview/command.css';

export function OverviewCommandPage() {
  const nav = useNavigate();
  const { profile, isOwner, permissions } = useAuth();
  const data = useOverviewData({ transcripts: false, live: false });
  const { lang } = useOverviewT(data.business?.assistant_name);
  const canMoney = isOwner || !!permissions?.can_view_billing;
  const health = useSystemHealth(isOwner || !!permissions?.can_manage_numbers || canMoney);
  const phone = health.status === 'ready' ? health.checks.find((c) => c.id === 'phone') : undefined;

  const design = useMemo(() => toDesignData({
    rows: data.rows, days: data.days, now: data.now, loading: data.loading, failed: data.issues.includes('calls'), canMoney,
    biz: profile?.company_name ?? '', lineOk: !phone || phone.state === 'green',
    setup: {
      business: !!(profile?.company_name && data.business?.services_offered?.length && hasBusinessHours(data.business?.business_hours)),
      phone: !!profile?.forwarding_number || phone?.state === 'green', tested: data.rows.length > 0,
    },
  }), [data.rows, data.days, data.now, data.loading, data.issues, data.business, canMoney, profile, phone]);

  const host = useRef<HTMLDivElement>(null);
  const engine = useRef<ReturnType<typeof mountCommandCenter> | null>(null);
  const latest = useRef({ design, data, nav });
  latest.current = { design, data, nav };

  useEffect(() => {
    const el = host.current!;
    const portal = document.createElement('div');
    portal.className = 'vcc vcc-portal';
    document.body.appendChild(portal);
    const theme = () => {
      const v = document.documentElement.classList.contains('dark') ? 'dark' : 'light';
      el.dataset.theme = v; portal.dataset.theme = v;
    };
    theme();
    const mo = new MutationObserver(theme);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    portal.lang = lang; portal.dir = lang === 'fa' ? 'rtl' : 'ltr';
    engine.current = mountCommandCenter(el, portal, {
      lang: lang === 'fa' ? 'fa' : 'en',
      data: latest.current.design,
      review: (id: string, on: boolean) => void latest.current.data.setReviewed([id], on),
      retry: () => void latest.current.data.retry(),
      search: () => openPalette(),
      go: (to: string) => {
        const d = latest.current.design;
        const paths: Record<string, string> = { marketing: '/dashboard/marketing', invoicing: '/dashboard/invoicing' };
        const next = d.setup.find((s) => !s.done);
        latest.current.nav(paths[to] ?? d.setup.find((s) => s.cta.en === to || s.cta.fa === to)?.href ?? next?.href ?? '/onboarding/first-call');
      },
    });
    return () => { mo.disconnect(); engine.current?.destroy(); engine.current = null; portal.remove(); };
  }, [lang]);

  useEffect(() => { engine.current?.update(design); }, [design]);

  return (
    <DashboardLayout activeLabel="Overview">
      <UsageAlertBanner onUpgrade={() => nav('/dashboard/billing')} />
      <div ref={host} className="vcc" lang={lang} dir={lang === 'fa' ? 'rtl' : 'ltr'} />
    </DashboardLayout>
  );
}
