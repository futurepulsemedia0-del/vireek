import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Building2, Inbox } from 'lucide-react';
import { Panel } from '@/components/ui/Panel';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { DataTable } from '@/components/ui/DataTable';
import { EmptyState, EmptyStateError } from '@/components/EmptyState';
import { useToast } from '@/contexts/ToastContext';
import { usePayerT } from '@/i18n/payerPipelineNamespace';
import { fetchIntakes } from '@/lib/thirdPartyIntakeApi';
import type { ThirdPartyWorkOrder } from '@/lib/thirdPartyIntake';
import { DOC_KEYS, PAYER_CATEGORIES, scorecard, type DocKey, type PayerCategory, type PipelineClaim } from '@/lib/payerPipeline';
import { fetchBenchmark, fetchPayerTerms, savePayerTerms, setBenchmarkOptIn } from '@/lib/payerPipelineApi';

/** Loading / error / retry wrapper around one async read. */
function useLoad<T>(read: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [failed, setFailed] = useState(false);
  const reload = useCallback(async () => {
    setFailed(false);
    try {
      setData(await read());
    } catch {
      setFailed(true);
    }
  }, [read]);
  useEffect(() => { void reload(); }, [reload]);
  return { data, failed, reload };
}

function Gate({ state, children }: { state: { data: unknown; failed: boolean; reload: () => Promise<void> }; children: ReactNode }) {
  const { t } = usePayerT();
  if (state.failed) return <EmptyStateError icon={Building2} title={t('loadError')} description="" onRetry={() => void state.reload()} />;
  if (state.data === null) return <p role="status" className="text-sm text-text-secondary">{t('loading')}</p>;
  return <>{children}</>;
}

export function ScorecardView({ claims }: { claims: PipelineClaim[] }) {
  const { t, num } = usePayerT();
  const cards = scorecard(claims);
  if (!cards.length) return <EmptyState icon={Building2} title={t('tabs.scorecard')} description={t('score.empty')} />;
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {cards.map((p) => (
        <Panel key={p.payerId} title={p.name}>
          <p className="text-2xl font-semibold tabular-nums">{p.medianDays === null ? '—' : t('kpi.daysValue', { count: p.medianDays })}</p>
          <p className="text-xs text-text-secondary">{t('score.days')}</p>
          <dl className="mt-3 grid grid-cols-2 gap-y-1 text-sm">
            <dt className="text-text-secondary">{t('score.claims')}</dt><dd className="text-end tabular-nums">{num(p.claims)}</dd>
            <dt className="text-text-secondary">{t('score.denied')}</dt><dd className="text-end tabular-nums">{num(p.denied)}</dd>
            <dt className="text-text-secondary">{t('score.top')}</dt><dd className="text-end">{p.topReason ? t(`reason.${p.topReason}`) : '—'}</dd>
          </dl>
        </Panel>
      ))}
    </div>
  );
}

export function IntakeView({ accountOwnerId, claims }: { accountOwnerId: string; claims: PipelineClaim[] }) {
  const { t, money, date } = usePayerT();
  const read = useCallback(async () => (await fetchIntakes(accountOwnerId)).filter((r: ThirdPartyWorkOrder) => r.status === 'new'), [accountOwnerId]);
  const state = useLoad(read);
  const known = new Set(claims.map((c) => c.authorization_number?.toLowerCase()).filter(Boolean));
  const isDuplicate = (r: ThirdPartyWorkOrder) => [r.authorization_ref, r.external_ref].some((v) => v && known.has(v.toLowerCase()));
  return (
    <Gate state={state}>
      {state.data?.length === 0 ? (
        <EmptyState icon={Inbox} title={t('tabs.intake')} description={t('intake.empty')} />
      ) : (
        <ul className="space-y-3">
          {state.data?.map((r) => (
            <li key={r.id}>
              <Panel title={`${r.payer_name} · ${r.title}`} actions={<span>{date(r.received_at)}</span>}>
                <p className="text-sm text-text-secondary">{[r.customer_name, r.service_address, r.nte_cents === null ? null : money(r.nte_cents)].filter(Boolean).join(' · ')}</p>
                {isDuplicate(r) && <p className="mt-2 text-sm text-warning">{t('intake.duplicate')}</p>}
                {r.needs_review && <p className="mt-2 text-sm text-warning">{t('intake.review')}</p>}
                <a className="mt-3 inline-block text-sm text-accent underline" href="/dashboard/third-party-intake">{t('intake.open')}</a>
              </Panel>
            </li>
          ))}
        </ul>
      )}
    </Gate>
  );
}

export function NetworkView({ isOwner }: { isOwner: boolean }) {
  const { t, money } = usePayerT();
  const { toast } = useToast();
  const state = useLoad(fetchBenchmark);
  const [busy, setBusy] = useState(false);
  async function toggle(on: boolean) {
    setBusy(true);
    try {
      await setBenchmarkOptIn(on);
      await state.reload();
    } catch (e) {
      toast(e instanceof Error ? e.message : t('loadError'), 'error');
    } finally {
      setBusy(false);
    }
  }
  const data = state.data;
  return (
    <Gate state={state}>
      {data && (
        <div className="space-y-3">
          <Panel title={t('tabs.network')}>
            <p className="mb-3 text-sm text-text-secondary">{t('net.body')}</p>
            <Button type="button" size="sm" variant={data.opted_in ? 'secondary' : 'primary'} loading={busy} disabled={!isOwner} disabledReason={t('net.owner')} onClick={() => void toggle(!data.opted_in)}>
              {t(data.opted_in ? 'net.leave' : 'net.join')}
            </Button>
          </Panel>
          {data.opted_in && (
            <DataTable
              caption={t('tabs.network')}
              rows={data.rows}
              getRowId={(r) => r.job_type}
              minWidth={320}
              empty={<p className="text-sm text-text-secondary">{t('net.empty')}</p>}
              columns={[
                { key: 'type', header: t('net.type'), cell: (r) => r.job_type },
                { key: 'mine', header: t('net.mine'), numeric: true, cell: (r) => money(r.mine_cents) },
                { key: 'network', header: t('net.network'), numeric: true, cell: (r) => (r.network_cents === null ? <span className="text-text-muted">{t('net.hidden')}</span> : money(r.network_cents)) },
              ]}
            />
          )}
        </div>
      )}
    </Gate>
  );
}

type Terms = Awaited<ReturnType<typeof fetchPayerTerms>>[number];

function TermsRow({ payer, onSaved }: { payer: Terms; onSaved: () => Promise<void> }) {
  const { t } = usePayerT();
  const { toast } = useToast();
  const [category, setCategory] = useState<PayerCategory>(payer.category);
  const [docs, setDocs] = useState<DocKey[]>(payer.required_docs);
  const [days, setDays] = useState(payer.filing_window_days?.toString() ?? '');
  const [busy, setBusy] = useState(false);
  async function save() {
    const n = days.trim() === '' ? null : Number(days);
    if (n !== null && (!Number.isInteger(n) || n < 1 || n > 730)) return toast(t('terms.badWindow'), 'error');
    setBusy(true);
    try {
      await savePayerTerms(payer.id, category, docs, n);
      await onSaved();
      toast(t('drawer.saved'), 'success');
    } catch (e) {
      toast(e instanceof Error ? e.message : t('loadError'), 'error');
    } finally {
      setBusy(false);
    }
  }
  return (
    <fieldset className="space-y-3 border-b border-border pb-4 last:border-0">
      <legend className="text-sm font-medium">{payer.name}</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        <Select label={t('terms.category')} value={category} onChange={(e) => setCategory(e.target.value as PayerCategory)}>
          {PAYER_CATEGORIES.map((c) => <option key={c} value={c}>{t(`category.${c}`)}</option>)}
        </Select>
        <Input label={t('terms.window')} inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value)} />
      </div>
      <div className="flex flex-wrap gap-4 text-sm" role="group" aria-label={t('terms.docs')}>
        {DOC_KEYS.map((d) => (
          <label key={d} className="flex items-center gap-2">
            <input type="checkbox" className="focus-ring h-4 w-4" checked={docs.includes(d)} onChange={() => setDocs(docs.includes(d) ? docs.filter((x) => x !== d) : [...docs, d])} />
            {t(`doc.${d}`)}
          </label>
        ))}
      </div>
      <Button type="button" size="xs" variant="secondary" loading={busy} onClick={() => void save()}>{t('drawer.save')}</Button>
    </fieldset>
  );
}

/** Remount (key) after payers change so new names appear. */
export function PayerTermsPanel({ onSaved }: { onSaved: () => Promise<void> }) {
  const { t } = usePayerT();
  const state = useLoad(fetchPayerTerms);
  return (
    <Gate state={state}>
      {!!state.data?.length && (
        <Panel title={t('terms.title')}>
          <div className="space-y-4">
            {state.data.map((p) => <TermsRow key={p.id} payer={p} onSaved={onSaved} />)}
          </div>
        </Panel>
      )}
    </Gate>
  );
}
