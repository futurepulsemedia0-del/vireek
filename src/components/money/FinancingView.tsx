import { Link } from 'react-router-dom';
import { fetchFinancingOffers, FINANCING_STATUS_META } from '@/lib/financing';
import { estimateMonthlyCents, providerName } from '@/lib/financingCenter';
import { linkButton, money, Panel, Pending, Table, useDesk, useLoad } from './shared';

const load = () => fetchFinancingOffers();

export function FinancingView() {
  const { t, date } = useDesk();
  const { data: offers, failed, reload } = useLoad(load);
  if (!offers || failed) return <Pending failed={failed} onRetry={reload} />;
  const featured = offers.find((o) => estimateMonthlyCents(o) !== null);
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <Panel title={t('applications')} actions={<Link to="/dashboard/financing" className={linkButton}>{t('openFinancing')}</Link>}>
        <Table empty={t('noOffers')} head={[t('customer'), t('statusCol'), t('term'), t('date'), t('amount')]}
          rows={offers.map((o) => ({
            key: o.id,
            cells: [<><strong>{o.customer_name}</strong><span className="block text-xs text-text-secondary">{providerName(o.provider)}</span></>,
              FINANCING_STATUS_META[o.status]?.label ?? o.status, o.term_months ? t('months', { n: o.term_months }) : '—', date(o.created_at),
              money(o.approved_amount_cents ?? o.requested_amount_cents)],
          }))} />
      </Panel>
      {featured && (
        <Panel title={t('customerSees')}>
          <p className="text-sm text-text-secondary">{featured.customer_name}</p>
          <p className="font-display text-3xl tabular-nums text-text-primary">{money(estimateMonthlyCents(featured)!)} <span className="text-sm text-text-secondary">{t('monthly')}</span></p>
          <p className="mt-2 text-xs text-text-secondary">{money(featured.approved_amount_cents ?? featured.requested_amount_cents)} · {t('months', { n: featured.term_months })}</p>
        </Panel>
      )}
    </div>
  );
}
