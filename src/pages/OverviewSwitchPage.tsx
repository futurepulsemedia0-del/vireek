import { useEffect, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { DashboardLayout } from '@/components/DashboardNav';
import { UsageAlertBanner } from '@/pages/BillingPage';
import { useAuth } from '@/contexts/AuthContext';
import { useOverviewData } from '@/hooks/useOverviewData';
import { useOverviewT } from '@/i18n/overviewNamespace';
import { hasBusinessHours } from '@/lib/overview/model';
import { useOverviewStyle } from '@/lib/overviewStyle';
import { toStyleData } from '@/components/overviewStyles/adapter';
import { OverviewCommandPage } from '@/pages/OverviewCommandPage';
import { mount as mountConversation } from '@/components/overviewStyles/conversation';
import { mount as mountLedger } from '@/components/overviewStyles/ledger';
import { mount as mountMission } from '@/components/overviewStyles/mission';
import { mount as mountSoft } from '@/components/overviewStyles/soft';
import '@/components/overviewStyles/conversation.css';
import '@/components/overviewStyles/ledger.css';
import '@/components/overviewStyles/mission.css';
import '@/components/overviewStyles/soft.css';

const MOUNT = { conversation: mountConversation, ledger: mountLedger, mission: mountMission, soft: mountSoft } as const;

function StyledOverview({ style }: { style: keyof typeof MOUNT }) {
  const nav = useNavigate();
  const { profile, isOwner, permissions } = useAuth();
  const data = useOverviewData();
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

  useEffect(() => {
    engine.current = MOUNT[style](host.current!, {
      lang: lang === 'fa' ? 'fa' : 'en', data: latest.current.design,
      review: (id: string) => void latest.current.data.setReviewed([id], true),
      retry: () => void latest.current.data.retry(),
      go: () => latest.current.nav(latest.current.design.steps.find((s) => !s.done)?.k === 's3' ? '/dashboard/phone-numbers' : '/dashboard/business-profile'),
    });
    return () => { engine.current?.destroy(); engine.current = null; };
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
  return style === 'command' ? <OverviewCommandPage /> : <StyledOverview key={style} style={style} />;
}
