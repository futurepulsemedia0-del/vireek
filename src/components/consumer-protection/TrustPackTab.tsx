import { useConsumerProtectionT } from '@/i18n/consumerProtectionNamespace';
import { fetchPlanTerms } from '@/lib/consumerProtection';
import { BUTTON, CARD, Pending, useLoad } from './shared';

/** Customer handout built only from the account's own data plus mechanism descriptions that match the code. */
export function TrustPackTab({ businessName, paymentsEnabled }: { businessName: string | null; paymentsEnabled: boolean }) {
  const { t } = useConsumerProtectionT();
  const plans = useLoad(fetchPlanTerms);
  if (!plans.data) return <Pending failed={plans.failed} onRetry={plans.reload} />;
  return (
    <>
      <article data-trust-pack className={`${CARD} space-y-5`}>
        <header>
          <h2 className="font-display text-3xl text-text-primary">{t('pack.title')}</h2>
          {businessName && <p className="text-sm text-text-secondary">{t('pack.from', { name: businessName })}</p>}
        </header>
        <section className="max-w-prose">
          <h3 className="font-semibold text-text-primary">{t('pack.cancelTitle')}</h3>
          <p className="text-sm text-text-secondary">{t('pack.cancelBody')}</p>
        </section>
        {paymentsEnabled && (
          <section className="max-w-prose">
            <h3 className="font-semibold text-text-primary">{t('pack.payTitle')}</h3>
            <p className="text-sm text-text-secondary">{t('pack.payBody')}</p>
          </section>
        )}
        <section>
          <h3 className="font-semibold text-text-primary">{t('pack.plans')}</h3>
          {plans.data.length === 0 && <p className="text-sm text-text-secondary">{t('pack.noPlans')}</p>}
          {plans.data.map((p) => (
            <div key={p.id} className="mt-3 max-w-prose break-inside-avoid text-sm text-text-secondary">
              <h4 className="font-medium text-text-primary">{p.name}</h4>
              <p>{t('pack.term', { n: p.term_months })}. {t('pack.freeLook', { n: p.free_look_days })}. {t('pack.waiting', { n: p.waiting_period_days })}.</p>
              {([['pack.covered', p.covered_items], ['pack.excluded', p.exclusions]] as const).map(([key, items]) => items.length > 0 && (
                <div key={key} className="mt-1"><p className="text-text-primary">{t(key)}</p><ul className="list-disc ps-5">{items.map((i) => <li key={i}>{i}</li>)}</ul></div>
              ))}
            </div>
          ))}
        </section>
      </article>
      <p className="text-sm text-text-secondary print:hidden">{t('pack.review')}</p>
      <button type="button" className={`${BUTTON} print:hidden`} onClick={() => window.print()}>{t('pack.print')}</button>
      <style>{'@media print{body *{visibility:hidden}[data-trust-pack],[data-trust-pack] *{visibility:visible}[data-trust-pack]{position:absolute;inset:0 0 auto 0;border:0}}'}</style>
    </>
  );
}
