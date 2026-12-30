import { useCallback, useEffect, useState } from 'react';
import { StatTile } from '@/components/hr/HrUi';
import { HiringCosts } from '@/components/workforce/HiringCosts';
import { useWorkforceT } from '@/i18n/workforceNamespace';
import { supabase } from '@/lib/supabase';
import { PIPELINE, summarizeHiring, type ApplicationFact } from '@/lib/workforceHiring';

const ROW_CAP = 1000;

export function HiringReport({ ownerId }: { ownerId: string }) {
  const { t } = useWorkforceT();
  const [apps, setApps] = useState<ApplicationFact[] | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    const { data, error } = await supabase
      .from('talent_applications')
      .select('status, created_at, decided_at')
      .eq('account_owner_id', ownerId)
      .order('created_at', { ascending: false })
      .limit(ROW_CAP);
    if (error) setFailed(true);
    else setApps((data ?? []) as ApplicationFact[]);
  }, [ownerId]);

  useEffect(() => { void load(); }, [load]);

  const summary = apps ? summarizeHiring(apps) : null;

  return (
    <section className="space-y-3" aria-labelledby="wf-hiring">
      <h2 id="wf-hiring" className="text-lg font-semibold text-text-primary">{t('hiring.title')}</h2>
      {failed ? (
        <button type="button" onClick={() => void load()} className="focus-ring min-h-[44px] rounded text-sm font-semibold text-accent underline">{t('retry')}</button>
      ) : !summary || !apps ? (
        <p role="status" className="text-sm text-text-secondary">{t('loading')}</p>
      ) : apps.length === 0 ? (
        <p className="text-sm text-text-secondary">{t('hiring.empty')}</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
            {PIPELINE.map((s) => <StatTile key={s} label={t(`hiring.${s}`)} value={summary.open[s]} />)}
            <StatTile label={t('hiring.hires')} value={summary.hires} />
            {summary.medianDaysToHire !== null && <StatTile label={t('hiring.median')} value={summary.medianDaysToHire} />}
          </div>
          {apps.length === ROW_CAP && <p className="text-xs text-text-secondary">{t('capped')}</p>}
        </>
      )}
      {summary && <HiringCosts ownerId={ownerId} hires={summary.hires} />}
    </section>
  );
}
