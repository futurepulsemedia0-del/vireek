/**
 * Staff view: /staff/sales-pipeline (wrapped in <StaffRoute>). Vireek staff only. Read-only.
 * Vireek's OWN deals live in the existing CRM module (crm_deals) inside a Vireek-owned account; deals are edited on
 * /dashboard/sales-pipeline in that account. This page only reads them through staff_sales_pipeline() (database-enforced
 * staff check, staff-owned accounts only) and rolls them up with the same buildForecast() the account page uses.
 * Setup and rules: docs/sales/pipeline.md.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { EmptyState } from '@/components/EmptyState';
import { SkeletonPage } from '@/components/Skeleton';
import { Card } from '@/components/ui/Card';
import { PageHeader } from '@/components/ui/PageHeader';
import { Select } from '@/components/ui/Select';
import { useSalesPipelineT } from '@/i18n/salesPipelineNamespace';
import { buildForecast } from '@/lib/salesPipeline';
import { type StaffPipelineSnapshot, ownerLabel } from '@/lib/salesPipelineStaff';
import { StaffPipelineApiError, fetchStaffPipeline } from '@/lib/salesPipelineStaffApi';

type Load = 'loading' | 'ready' | 'error' | 'forbidden';

export function StaffSalesPipelinePage() {
  const { t, language } = useSalesPipelineT();
  const [load, setLoad] = useState<Load>('loading');
  const [snap, setSnap] = useState<StaffPipelineSnapshot | null>(null);
  const [accountId, setAccountId] = useState<string | null>(null);

  const refresh = useCallback(async (id: string | null) => {
    try {
      const next = await fetchStaffPipeline(id);
      setSnap(next);
      setAccountId(next.account);
      setLoad('ready');
    } catch (e) {
      setLoad(e instanceof StaffPipelineApiError && e.code === 'forbidden' ? 'forbidden' : 'error');
    }
  }, []);

  useEffect(() => {
    setLoad('loading');
    void refresh(null);
  }, [refresh]);

  const money = useCallback((cents: number, currency: string | null): string => {
    const value = cents / 100;
    if (!currency) return value.toLocaleString(language, { maximumFractionDigits: 0 });
    try { return new Intl.NumberFormat(language, { style: 'currency', currency, maximumFractionDigits: 0 }).format(value); }
    catch { return `${value.toLocaleString(language, { maximumFractionDigits: 0 })} ${currency}`; }
  }, [language]);
  const dateFmt = useMemo(() => new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeZone: 'UTC' }), [language]);
  const fmtDay = (iso: string | null) => (iso ? dateFmt.format(new Date(`${iso}T00:00:00Z`)) : t('pipeline.noDate'));

  const forecast = useMemo(
    () => (snap ? buildForecast(snap.deals, snap.stages, { now: new Date() }) : null),
    [snap],
  );
  const openDeals = useMemo(() => (snap ? snap.deals.filter((d) => d.status === 'open') : []), [snap]);

  if (load === 'loading') return <SkeletonPage />;

  if (load === 'forbidden' || load === 'error') {
    const forbidden = load === 'forbidden';
    return (
      <main className="mx-auto max-w-6xl p-4 sm:p-6">
        <EmptyState
          icon={AlertTriangle}
          variant={forbidden ? 'no-permission' : 'load-failed'}
          title={t(forbidden ? 'staff.forbiddenTitle' : 'page.loadFailedTitle')}
          description={t(forbidden ? 'staff.forbiddenBody' : 'page.loadFailedBody')}
          action={forbidden ? undefined : { label: t('page.retry'), onClick: () => { setLoad('loading'); void refresh(accountId); } }}
        />
      </main>
    );
  }

  const th = 'px-3 py-2 text-start text-xs font-medium text-text-secondary';
  const td = 'px-3 py-2 text-sm text-text-primary align-top';

  if (!snap || !forecast || !snap.account) {
    return (
      <main className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
        <PageHeader title={t('staff.title')} context={t('staff.subtitle')} />
        <EmptyState compact icon={AlertTriangle} title={t('staff.noAccountTitle')} description={t('staff.noAccountBody')} />
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
      <PageHeader title={t('staff.title')} context={t('staff.subtitle')} />

      {snap.accounts.length > 1 && (
        <div className="max-w-sm">
          <Select
            label={t('staff.account')}
            value={accountId ?? ''}
            onChange={(e) => { setLoad('loading'); void refresh(e.target.value || null); }}
          >
            {snap.accounts.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
          </Select>
        </div>
      )}

      {snap.truncated && <p role="status" className="text-xs text-warning">{t('page.truncated', { count: snap.deals.length })}</p>}
      {snap.dropped > 0 && <p role="status" className="text-xs text-warning">{t('staff.dropped', { count: snap.dropped })}</p>}

      {snap.stages.length === 0 ? (
        <EmptyState compact title={t('pipeline.noStagesTitle')} />
      ) : forecast.currency === null && openDeals.length > 0 ? (
        <EmptyState compact title={t('forecast.noCurrency')} />
      ) : (
        <section aria-labelledby="sp-forecast" className="space-y-4">
          <h2 id="sp-forecast" className="text-base font-semibold text-text-primary">{t('tabs.forecast')}</h2>
          <p className="text-xs text-text-secondary">{t('forecast.currencyLabel', { currency: forecast.currency ?? '—' })} · {t('forecast.note')}</p>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {([
              ['forecast.weighted', forecast.open],
              ['forecast.commit', forecast.byCategory.commit],
              ['forecast.bestCase', forecast.byCategory.best_case],
              ['forecast.pipeline', forecast.byCategory.pipeline],
            ] as const).map(([k, v]) => (
              <Card key={k} padding="md" interactive={false}>
                <h3 className="text-sm text-text-secondary">{t(k)}</h3>
                <p className="mt-1 text-2xl font-semibold text-text-primary">{money(v.weightedCents, forecast.currency)}</p>
                <p className="mt-1 text-xs text-text-secondary">{t('forecast.unweighted', { amount: money(v.amountCents, forecast.currency), count: v.count })}</p>
              </Card>
            ))}
          </div>

          <Card padding="sm" interactive={false}>
            <h3 className="px-3 pt-2 text-sm font-semibold text-text-primary">{t('staff.byStage')}</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-start">
                <caption className="sr-only">{t('staff.byStage')}</caption>
                <thead>
                  <tr>
                    {(['stage', 'prob', 'deals', 'amount', 'weighted'] as const).map((c) => <th key={c} scope="col" className={th}>{t(`staff.cols.${c}`)}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {forecast.byStage.map((r) => (
                    <tr key={r.stage.id} className="border-t border-border">
                      <th scope="row" className={`${td} font-medium`}>{r.stage.label} <span className="font-normal text-text-secondary">· {t(`category.${r.stage.forecast_category}`)}</span></th>
                      <td className={td}>{r.stage.win_probability_pct}%</td>
                      <td className={td}>{r.count}</td>
                      <td className={td}>{money(r.amountCents, forecast.currency)}</td>
                      <td className={td}>{money(r.weightedCents, forecast.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <Card padding="sm" interactive={false}>
            <h3 className="px-3 pt-2 text-sm font-semibold text-text-primary">{t('forecast.byMonth')}</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-start">
                <caption className="sr-only">{t('forecast.byMonth')}</caption>
                <thead>
                  <tr>
                    <th scope="col" className={th}>{t('forecast.month')}</th>
                    <th scope="col" className={th}>{t('forecast.commit')}</th>
                    <th scope="col" className={th}>{t('forecast.bestCase')}</th>
                    <th scope="col" className={th}>{t('forecast.pipeline')}</th>
                    <th scope="col" className={th}>{t('forecast.weighted')}</th>
                  </tr>
                </thead>
                <tbody>
                  {forecast.byMonth.map((m) => (
                    <tr key={m.month} className="border-t border-border">
                      <th scope="row" className={`${td} font-medium`}>{m.month}</th>
                      <td className={td}>{money(m.commit, forecast.currency)}</td>
                      <td className={td}>{money(m.best_case, forecast.currency)}</td>
                      <td className={td}>{money(m.pipeline, forecast.currency)}</td>
                      <td className={td}>{money(m.weightedCents, forecast.currency)}</td>
                    </tr>
                  ))}
                  {([['forecast.overdue', forecast.overdue], ['forecast.noCloseDate', forecast.noCloseDate], ['forecast.later', forecast.later]] as const).map(([k, v]) => (
                    <tr key={k} className="border-t border-border">
                      <th scope="row" className={`${td} font-medium`}>{t(k)}</th>
                      <td className={td} colSpan={3}>{t('forecast.deals', { count: v.count })}</td>
                      <td className={td}>{money(v.weightedCents, forecast.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          {Object.values(forecast.excluded).some((n) => n > 0) && (
            <div role="status" className="rounded-md border border-border p-3 text-xs text-text-secondary">
              <p className="font-medium">{t('forecast.excludedTitle')}</p>
              {forecast.excluded.unmappedStage > 0 && <p>{t('forecast.excludedUnmapped', { count: forecast.excluded.unmappedStage })}</p>}
              {forecast.excluded.omittedStage > 0 && <p>{t('forecast.excludedOmitted', { count: forecast.excluded.omittedStage })}</p>}
              {forecast.excluded.noAmount > 0 && <p>{t('forecast.excludedNoAmount', { count: forecast.excluded.noAmount })}</p>}
              {forecast.excluded.otherCurrency > 0 && <p>{t('forecast.excludedOtherCurrency', { count: forecast.excluded.otherCurrency })}</p>}
            </div>
          )}
        </section>
      )}

      <section aria-labelledby="sp-deals" className="space-y-3">
        <h2 id="sp-deals" className="text-base font-semibold text-text-primary">{t('staff.openDeals')}</h2>
        {openDeals.length === 0 ? (
          <EmptyState compact title={t('pipeline.noDeals')} />
        ) : (
          <Card padding="sm" interactive={false}>
            <div className="overflow-x-auto">
              <table className="w-full text-start">
                <caption className="sr-only">{t('staff.openDeals')}</caption>
                <thead>
                  <tr>
                    <th scope="col" className={th}>{t('pipeline.columns.deal')}</th>
                    <th scope="col" className={th}>{t('pipeline.stage')}</th>
                    <th scope="col" className={th}>{t('pipeline.columns.amount')}</th>
                    <th scope="col" className={th}>{t('pipeline.columns.close')}</th>
                    <th scope="col" className={th}>{t('source.label')}</th>
                    <th scope="col" className={th}>{t('staff.owner')}</th>
                  </tr>
                </thead>
                <tbody>
                  {openDeals.map((d) => (
                    <tr key={d.id} className="border-t border-border">
                      <th scope="row" className={`${td} font-medium`}>{d.title}</th>
                      <td className={td}>{d.stage ?? '—'}</td>
                      <td className={td}>{d.amount === null ? t('pipeline.noAmount') : money(Math.round(d.amount * 100), d.currency)}</td>
                      <td className={td}>{fmtDay(d.close_date)}</td>
                      <td className={td}>{d.source ? t(`source.${d.source}`) : t('source.none')}</td>
                      <td className={td}>{ownerLabel(d) ?? t('staff.noOwner')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )}
      </section>
    </main>
  );
}
