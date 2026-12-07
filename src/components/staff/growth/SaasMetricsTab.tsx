import { useMemo, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { useGrowthT } from '@/i18n/growthNamespace';
import { deleteProfitMargin, fetchSaasMetrics, upsertProfitMargin, type ProfitBasis, type SaasMetricsData } from '@/lib/growth/growthApi';
import {
  cacPaybackFromRow, grrFromRow, magicNumberFromInput, nrrFromRow, ruleOf40FromInput,
  type CacPaybackRow, type RetentionRow, type SaasInputRow, type SaasMetric,
} from '@/lib/growth/saasMetrics';
import { AsyncBoundary, DataTable, MetricTile, Notice, SectionTitle, Td, useAsync, useFormatters, type AsyncState } from './growthShared';

const HISTORY_MONTHS = 19; // 12 months for year-over-year growth + the 7 months shown
const SHOWN_MONTHS = 7;
const BASES: ProfitBasis[] = ['operating', 'ebitda', 'fcf'];

/** Window ending today. 19 months is about 580 days, inside the 800-day limit of the staff RPCs. */
function historyWindow(now: Date): { from: Date; to: Date } {
  return {
    from: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (HISTORY_MONTHS - 1), 1)),
    to: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())),
  };
}

const NO_RETENTION: RetentionRow = { nrr_bp: null, grr_bp: null, cohort_accounts: 0, availability: 'not_available_history_too_short' };
const NO_CAC: CacPaybackRow = { cac_cents: null, payback_months: null, new_logos: 0, availability: 'not_available_no_spend' };

interface MonthMetrics { month: string; row: SaasInputRow; ruleOf40: SaasMetric; magic: SaasMetric; nrr: SaasMetric; grr: SaasMetric; cac: SaasMetric }

function buildMonths(data: SaasMetricsData, currency: string): MonthMetrics[] {
  const ret12 = new Map(data.retention.filter((r) => r.currency === currency && r.windowMonths === 12).map((r) => [r.month, r]));
  const cac = new Map(data.cac.filter((r) => r.currency === currency).map((r) => [r.month, r]));
  return data.inputs
    .filter((r) => r.currency === currency)
    .sort((a, b) => (a.month < b.month ? 1 : a.month > b.month ? -1 : 0))
    .map((row) => {
      const rr = ret12.get(row.month) ?? NO_RETENTION;
      return {
        month: row.month,
        row,
        ruleOf40: ruleOf40FromInput(row),
        magic: magicNumberFromInput(row),
        nrr: nrrFromRow(rr),
        grr: grrFromRow(rr),
        cac: cacPaybackFromRow(cac.get(row.month) ?? NO_CAC),
      };
    });
}

export function SaasMetricsTab() {
  const { t } = useGrowthT();
  const { from, to } = useMemo(() => historyWindow(new Date()), []);
  const data = useAsync(() => fetchSaasMetrics(from, to), 'saas');
  const [currency, setCurrency] = useState<string | null>(null);

  return (
    <div className="space-y-6">
      <section aria-labelledby="g-saas" className="space-y-3">
        <SectionTitle id="g-saas" hint={t('saas.hint')}>{t('saas.title')}</SectionTitle>
        <AsyncBoundary state={data}>
          {(d) => <Overview data={d} currency={currency} onCurrency={setCurrency} />}
        </AsyncBoundary>
      </section>
      <MarginEditor state={data} />
    </div>
  );
}

function Overview({ data, currency, onCurrency }: { data: SaasMetricsData; currency: string | null; onCurrency: (c: string) => void }) {
  const { t } = useGrowthT();
  const f = useFormatters();
  const currencies = useMemo(() => [...new Set(data.inputs.map((r) => r.currency))].sort(), [data.inputs]);
  const active = currency && currencies.includes(currency) ? currency : currencies[0];
  const months = useMemo(() => (active ? buildMonths(data, active) : []), [data, active]);

  if (!active || months.length === 0) return <Notice>{t('saas.noHistory')}</Notice>;

  const latest = months.find((m) => !m.row.isPartial);
  const pct = (v: number) => f.pct(v);
  const cell = (m: SaasMetric, format: (v: number) => string) =>
    m.value === null ? (
      <span className="text-text-secondary" title={m.reason ? t(`reason.${m.reason}`) : undefined}>{t('common.insufficient')}</span>
    ) : (
      <>
        {format(m.value)}
        {m.status === 'low_sample' && <span className="ml-1 text-[11px] text-text-secondary">({t('common.lowSampleShort')})</span>}
      </>
    );
  const monthsFmt = (v: number) => `${f.num(v)} ${t('acq.months')}`;

  return (
    <div className="space-y-4">
      {currencies.length > 1 && (
        <div className="flex items-center gap-2">
          <label htmlFor="g-saas-cur" className="text-xs text-text-secondary">{t('common.currency')}</label>
          <select id="g-saas-cur" className="focus-ring rounded-lg border border-border bg-bg-secondary px-2 py-1 text-sm text-text-primary" value={active} onChange={(e) => onCurrency(e.target.value)}>
            {currencies.map((c) => <option key={c} value={c}>{c.toUpperCase()}</option>)}
          </select>
          <span className="text-xs text-text-secondary">{t('revenue.noFx')}</span>
        </div>
      )}

      {latest ? (
        <>
          <p className="text-xs text-text-secondary">{t('saas.latestComplete', { month: latest.month.slice(0, 7) })}</p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <MetricTile label={t('saas.ruleOf40')} formula={t('saas.ruleOf40Formula')} metric={latest.ruleOf40} format={pct} />
            <MetricTile label={t('saas.magic')} formula={t('saas.magicFormula')} metric={latest.magic} format={(v) => f.num(v, 2)} />
            <MetricTile label={t('saas.nrr12')} formula={t('revenue.nrrFormula')} metric={latest.nrr} format={pct} />
            <MetricTile label={t('saas.grr12')} formula={t('revenue.grrFormula')} metric={latest.grr} format={pct} />
            <MetricTile label={t('saas.payback')} formula={t('acq.paybackFormula')} metric={latest.cac} format={monthsFmt} />
          </div>
          {latest.ruleOf40.growth.value !== null && latest.ruleOf40.value === null && (
            <p className="text-xs text-text-secondary">{t('saas.growthOnly', { growth: f.pct(latest.ruleOf40.growth.value) })}</p>
          )}
        </>
      ) : (
        <Notice>{t('saas.onlyPartial')}</Notice>
      )}

      <DataTable
        caption={t('saas.tableCaption')}
        head={[t('saas.month'), t('saas.ruleOf40'), t('saas.magic'), t('saas.nrr12'), t('saas.grr12'), t('saas.payback')]}
      >
        {months.slice(0, SHOWN_MONTHS).map((m) => (
          <tr key={m.month}>
            <Td>{m.month.slice(0, 7)}{m.row.isPartial ? ` ${t('revenue.partial')}` : ''}</Td>
            <Td>{cell(m.ruleOf40, pct)}</Td>
            <Td>{cell(m.magic, (v) => f.num(v, 2))}</Td>
            <Td>{cell(m.nrr, pct)}</Td>
            <Td>{cell(m.grr, pct)}</Td>
            <Td>{cell(m.cac, monthsFmt)}</Td>
          </tr>
        ))}
      </DataTable>
      <p className="text-[11px] text-text-secondary">{t('saas.footnote')}</p>
    </div>
  );
}

function MarginEditor({ state }: { state: AsyncState<SaasMetricsData> }) {
  const { t } = useGrowthT();
  const f = useFormatters();
  const [month, setMonth] = useState('');
  const [percent, setPercent] = useState('');
  const [basis, setBasis] = useState<ProfitBasis>('ebitda');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const currentMonth = new Date().toISOString().slice(0, 7);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const pctValue = Number(percent);
    const bp = Math.round(pctValue * 100);
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || month > currentMonth || percent.trim() === '' || !Number.isFinite(pctValue) || bp < -100000 || bp > 10000) {
      setErr(t('saas.marginInvalid'));
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      await upsertProfitMargin({ month: `${month}-01`, marginBp: bp, basis, note: note.trim() });
      setPercent('');
      setNote('');
      state.reload();
    } catch {
      setErr(t('saas.marginSaveFailed'));
    } finally {
      setBusy(false);
    }
  };
  const input = 'focus-ring rounded-lg border border-border bg-bg-secondary px-2 py-1 text-sm text-text-primary';
  return (
    <section aria-labelledby="g-margin" className="space-y-3 rounded-xl border border-border p-4">
      <h3 id="g-margin" className="text-sm font-semibold text-text-primary">{t('saas.marginTitle')}</h3>
      <p className="text-xs text-text-secondary">{t('saas.marginHint')}</p>
      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-4" noValidate>
        <div className="flex flex-col gap-1"><label htmlFor="pm-mo" className="text-xs text-text-secondary">{t('spend.month')}</label><input id="pm-mo" type="month" max={currentMonth} className={input} value={month} onChange={(e) => setMonth(e.target.value)} required /></div>
        <div className="flex flex-col gap-1"><label htmlFor="pm-pc" className="text-xs text-text-secondary">{t('saas.marginPercent')}</label><input id="pm-pc" inputMode="decimal" className={input} value={percent} onChange={(e) => setPercent(e.target.value)} required aria-describedby="pm-pc-help" /><span id="pm-pc-help" className="text-[11px] text-text-secondary">{t('saas.marginPercentHelp')}</span></div>
        <div className="flex flex-col gap-1">
          <label htmlFor="pm-ba" className="text-xs text-text-secondary">{t('saas.basis')}</label>
          <select id="pm-ba" className={input} value={basis} onChange={(e) => setBasis(e.target.value as ProfitBasis)}>
            {BASES.map((b) => <option key={b} value={b}>{t(`saas.basis_${b}`)}</option>)}
          </select>
        </div>
        <div className="flex flex-col gap-1"><label htmlFor="pm-no" className="text-xs text-text-secondary">{t('spend.note')}</label><input id="pm-no" maxLength={300} className={input} value={note} onChange={(e) => setNote(e.target.value)} /></div>
        <div className="sm:col-span-4"><Button type="submit" size="sm" loading={busy}>{t('common.save')}</Button></div>
      </form>
      {err && <p role="alert" className="text-xs text-danger">{err}</p>}
      <AsyncBoundary state={state}>
        {(d) => d.margins.length === 0 ? <p className="text-xs text-text-secondary">{t('saas.marginEmpty')}</p> : (
          <DataTable caption={t('saas.marginTitle')} head={[t('spend.month'), t('saas.marginPercent'), t('saas.basis'), t('spend.note'), t('common.actions')]}>
            {d.margins.map((r) => (
              <tr key={r.month}>
                <Td>{r.month.slice(0, 7)}</Td>
                <Td>{f.num(r.marginBp / 100, 2)}%</Td>
                <Td>{t(`saas.basis_${r.basis}`)}</Td>
                <Td>{r.note ?? ''}</Td>
                <Td><Button size="xs" variant="ghost" onClick={async () => { try { await deleteProfitMargin(r.month); } finally { state.reload(); } }}>{t('common.delete')}<span className="sr-only"> {r.month.slice(0, 7)}</span></Button></Td>
              </tr>
            ))}
          </DataTable>
        )}
      </AsyncBoundary>
    </section>
  );
}
