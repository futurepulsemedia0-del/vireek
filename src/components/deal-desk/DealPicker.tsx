import { useState, type ReactNode } from 'react';
import { fieldCls } from '@/components/acquisitions/acquisitionUi';
import type { Deal } from '@/lib/dealDesk';
import { fetchDeals } from '@/lib/dealDeskApi';
import { Loadable, Panel, useLoad, type TabProps } from './ui';

/** Chooses the target that the diligence and valuation tabs work on. */
export function DealPicker({ ownerId, t, children }: TabProps & { children: (deal: Deal, reload: () => Promise<void>) => ReactNode }) {
  const load = useLoad(() => fetchDeals(ownerId), ownerId);
  const [picked, setPicked] = useState('');
  return (
    <Loadable load={load} t={t}>
      {(deals) => {
        const deal = deals.find((d) => d.id === picked) ?? deals.find((d) => d.stage === 5) ?? deals[0];
        if (!deal) return <Panel><p className="text-sm text-text-secondary">{t('needDeal')}</p></Panel>;
        return (
          <>
            <label className="block max-w-sm text-xs font-medium text-text-secondary">
              {t('deal')}
              <select value={deal.id} onChange={(e) => setPicked(e.target.value)} className={`${fieldCls} mt-1`}>
                {deals.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </label>
            <div key={deal.id} className="space-y-5">{children(deal, load.reload)}</div>
          </>
        );
      }}
    </Loadable>
  );
}
