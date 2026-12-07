/**
 * Staff view — /staff/cap-table (wrapped in <StaffRoute>). Allowlisted staff only (cap_table_access).
 * Holders, instruments, vesting, option pool, and a hypothetical-round dilution calculator.
 * Pure maths: src/lib/capTable.ts. Schema and access model: supabase/migrations/20290314000002_cap_table.sql.
 * Illustrative arithmetic only: not valuation, legal or tax advice. TODO(counsel)
 */
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { AlertTriangle } from 'lucide-react';
import { useCapTableT } from '@/i18n/capTableNamespace';
import { useToast } from '@/contexts/ToastContext';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input, Textarea } from '@/components/ui/Input';
import { PageHeader } from '@/components/ui/PageHeader';
import { Select } from '@/components/ui/Select';
import { EmptyState } from '@/components/EmptyState';
import { SkeletonPage } from '@/components/Skeleton';
import {
  CapTableApiError, cancelInstrument, createHolder, createInstrument, enterCapTable, fetchCapTable, savePoolReserved, setExercised,
  setHolderStatus, type CapTableData,
} from '@/lib/capTableApi';
import {
  HOLDER_KINDS, INSTRUMENT_KINDS, LIMITS, VEST_EVERY_OPTIONS, buildCapTable, emptyInstrumentDraft, holderKeyFrom, isExercisable, parseAmount,
  simulateRound, validateHolderDraft, validateInstrumentDraft, validatePoolReserved,
  type CapInstrument, type HolderDraft, type HolderDraftErrors, type HolderKind, type InstrumentDraft, type InstrumentDraftErrors, type InstrumentKind,
  type RoundResult, type RoundError,
} from '@/lib/capTable';

type Load = 'loading' | 'ready' | 'error' | 'forbidden';
const todayUtc = () => new Date().toISOString().slice(0, 10);
const randomSuffix = () => Math.random().toString(36).slice(2, 8);

export function StaffCapTablePage() {
  const { t, language } = useCapTableT();
  const { toast } = useToast();
  const [load, setLoad] = useState<Load>('loading');
  const [data, setData] = useState<CapTableData>({ holders: [], instruments: [], optionPoolReserved: 0 });
  const [asOf, setAsOf] = useState(todayUtc);
  const [holderDraft, setHolderDraft] = useState<HolderDraft>({ displayName: '', holderKind: '', note: '' });
  const [holderErrors, setHolderErrors] = useState<HolderDraftErrors>({});
  const [instDraft, setInstDraft] = useState<InstrumentDraft>(emptyInstrumentDraft);
  const [instErrors, setInstErrors] = useState<InstrumentDraftErrors>({});
  const [poolInput, setPoolInput] = useState('');
  const [poolError, setPoolError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [exerciseInput, setExerciseInput] = useState<Record<string, string>>({});
  const [roundIn, setRoundIn] = useState({ pre: '', inv: '', pool: '' });
  const [round, setRound] = useState<RoundResult | { ok: false; error: RoundError } | null>(null);

  const num = useMemo(() => new Intl.NumberFormat(language, { maximumFractionDigits: 0 }), [language]);
  const price = useMemo(() => new Intl.NumberFormat(language, { minimumFractionDigits: 4, maximumFractionDigits: 6 }), [language]);
  const money = useMemo(() => new Intl.NumberFormat(language, { maximumFractionDigits: 0 }), [language]);
  const pctFmt = useMemo(() => new Intl.NumberFormat(language, { style: 'percent', minimumFractionDigits: 2, maximumFractionDigits: 2 }), [language]);
  const points = useMemo(() => new Intl.NumberFormat(language, { minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: 'exceptZero' }), [language]);
  const date = useMemo(() => new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeZone: 'UTC' }), [language]);
  const day = (d: string) => date.format(new Date(`${d}T00:00:00Z`));

  const refresh = useCallback(async () => {
    try {
      const next = await fetchCapTable();
      setData(next);
      setPoolInput(String(next.optionPoolReserved));
      setLoad('ready');
    } catch (e) {
      setLoad(e instanceof CapTableApiError && e.code === 'forbidden' ? 'forbidden' : 'error');
    }
  }, []);

  useEffect(() => {
    let alive = true;
    setLoad('loading');
    // The RPC proves access (42501 when not allowlisted) and writes the audit row for this view.
    enterCapTable()
      .then(() => (alive ? refresh() : undefined))
      .catch((e: unknown) => { if (alive) setLoad(e instanceof CapTableApiError && e.code === 'forbidden' ? 'forbidden' : 'error'); });
    return () => { alive = false; };
  }, [refresh]);

  const summary = useMemo(
    () => buildCapTable(data.holders, data.instruments, { option_pool_reserved: data.optionPoolReserved }, asOf),
    [data, asOf],
  );
  const holderName = useMemo(() => new Map(data.holders.map((h) => [h.id, h.display_name])), [data.holders]);

  const run = async (fn: () => Promise<void>, okKey: string, failKey: string): Promise<boolean> => {
    if (busy) return false;
    setBusy(true);
    try {
      await fn();
      toast(t(okKey), 'success');
      await refresh();
      return true;
    } catch (e) {
      toast(t(e instanceof CapTableApiError && e.code === 'forbidden' ? 'page.forbiddenBody' : failKey), 'error');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const onAddHolder = async (e: FormEvent) => {
    e.preventDefault();
    const v = validateHolderDraft(holderDraft);
    if (!v.ok) { setHolderErrors(v.errors); return; }
    setHolderErrors({});
    const ok = await run(() => createHolder({ holder_key: holderKeyFrom(v.payload.display_name, randomSuffix()), ...v.payload }), 'holders.saved', 'holders.saveFailed');
    if (ok) setHolderDraft({ displayName: '', holderKind: '', note: '' });
  };

  const onAddInstrument = async (e: FormEvent) => {
    e.preventDefault();
    const v = validateInstrumentDraft(instDraft, todayUtc());
    if (!v.ok) { setInstErrors(v.errors); return; }
    setInstErrors({});
    const ok = await run(() => createInstrument(v.payload), 'instruments.saved', 'instruments.saveFailed');
    if (ok) setInstDraft(emptyInstrumentDraft());
  };

  const onExercise = (i: CapInstrument) => {
    const raw = (exerciseInput[i.id] ?? String(i.exercised_quantity)).replace(/[,\s]/g, '');
    const n = /^\d{1,13}$/.test(raw) ? Number(raw) : Number.NaN;
    if (!(n >= i.exercised_quantity && n <= i.quantity)) { toast(t('errors.exercised'), 'error'); return; }
    void run(() => setExercised(i.id, n), 'instruments.exerciseSaved', 'instruments.exerciseFailed');
  };

  const onSavePool = (e: FormEvent) => {
    e.preventDefault();
    const v = validatePoolReserved(poolInput);
    if (!v.ok) { setPoolError(true); return; }
    setPoolError(false);
    void run(() => savePoolReserved(v.value), 'pool.saved', 'pool.failed');
  };

  const onRound = (e: FormEvent) => {
    e.preventDefault();
    const target = roundIn.pool.trim() === '' ? null : parseAmount(roundIn.pool);
    setRound(simulateRound(summary, { preMoney: parseAmount(roundIn.pre), investment: parseAmount(roundIn.inv), poolTargetPct: target }));
  };

  if (load === 'loading') return <main className="mx-auto max-w-6xl p-4 sm:p-6" aria-busy="true"><SkeletonPage /></main>;

  if (load === 'forbidden' || load === 'error') {
    const forbidden = load === 'forbidden';
    return (
      <main className="mx-auto max-w-6xl p-4 sm:p-6">
        <EmptyState
          icon={AlertTriangle}
          variant={forbidden ? 'no-permission' : 'load-failed'}
          title={t(forbidden ? 'page.forbiddenTitle' : 'page.loadFailedTitle')}
          description={t(forbidden ? 'page.forbiddenBody' : 'page.loadFailedBody')}
          action={forbidden ? undefined : { label: t('page.retry'), onClick: () => { setLoad('loading'); void enterCapTable().then(refresh).catch(() => setLoad('error')); } }}
        />
      </main>
    );
  }

  const err = (key: string | undefined) => (key ? t(`errors.${key}`) : undefined);
  const kind = instDraft.kind as InstrumentKind | '';

  return (
    <main className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
      <PageHeader title={t('page.title')} context={t('page.subtitle')} />
      <p className="text-xs text-text-secondary">{t('page.counsel')}</p>

      {summary.warnings.length > 0 && (
        <ul role="status" className="space-y-1">
          {summary.warnings.map((w) => <li key={w} className="text-sm text-warning">{t(`warnings.${w}`)}</li>)}
        </ul>
      )}

      <section aria-labelledby="ct-summary" className="space-y-4">
        <h2 id="ct-summary" className="text-base font-semibold text-text-primary">{t('summary.title')}</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {([
            ['summary.outstanding', summary.outstanding],
            ['summary.unexercised', summary.unexercised],
            ['summary.pool', summary.poolUnallocated],
            ['summary.fullyDiluted', summary.fullyDiluted],
          ] as const).map(([k, v]) => (
            <Card key={k} padding="md" interactive={false}>
              <h3 className="text-sm text-text-secondary">{t(k)}</h3>
              <p className="mt-1 text-2xl font-semibold text-text-primary">{num.format(v)}</p>
            </Card>
          ))}
        </div>
        <div className="max-w-xs">
          <Input label={t('summary.asOf')} type="date" value={asOf} min={LIMITS.minDate} onChange={(ev) => setAsOf(ev.target.value || todayUtc())} />
        </div>
        <Card padding="sm" interactive={false}>
          <div className="overflow-x-auto">
            <table className="w-full text-start text-sm">
              <caption className="sr-only">{t('summary.title')}</caption>
              <thead>
                <tr className="text-text-secondary">
                  {(['holder', 'shares', 'exercised', 'unexercised', 'vested', 'unvested', 'total', 'pct'] as const).map((c) => (
                    <th key={c} scope="col" className="px-3 py-2 text-start font-medium">{t(`summary.cols.${c}`)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {summary.rows.map((r) => (
                  <tr key={r.holder.id} className="border-t border-border">
                    <th scope="row" className="px-3 py-2 text-start font-medium text-text-primary">{r.holder.display_name}</th>
                    <td className="px-3 py-2">{num.format(r.shares)}</td>
                    <td className="px-3 py-2">{num.format(r.exercised)}</td>
                    <td className="px-3 py-2">{num.format(r.unexercised)}</td>
                    <td className="px-3 py-2">{num.format(r.vested)}</td>
                    <td className="px-3 py-2">{num.format(r.unvested)}</td>
                    <td className="px-3 py-2">{num.format(r.fullyDiluted)}</td>
                    <td className="px-3 py-2">{pctFmt.format(r.pct)}</td>
                  </tr>
                ))}
                <tr className="border-t border-border">
                  <th scope="row" className="px-3 py-2 text-start font-medium text-text-primary">{t('summary.poolRow')}</th>
                  <td className="px-3 py-2" colSpan={5} />
                  <td className="px-3 py-2">{num.format(summary.poolUnallocated)}</td>
                  <td className="px-3 py-2">{pctFmt.format(summary.fullyDiluted > 0 ? summary.poolUnallocated / summary.fullyDiluted : 0)}</td>
                </tr>
                <tr className="border-t border-border font-medium text-text-primary">
                  <th scope="row" className="px-3 py-2 text-start">{t('summary.totalRow')}</th>
                  <td className="px-3 py-2" colSpan={5} />
                  <td className="px-3 py-2">{num.format(summary.fullyDiluted)}</td>
                  <td className="px-3 py-2">{summary.fullyDiluted > 0 ? pctFmt.format(1) : '—'}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </Card>
        <p className="text-xs text-text-secondary">{t('summary.note')}</p>
      </section>

      <section aria-labelledby="ct-holders" className="space-y-3">
        <h2 id="ct-holders" className="text-base font-semibold text-text-primary">{t('holders.title')}</h2>
        {data.holders.length === 0 ? (
          <EmptyState compact icon={AlertTriangle} title={t('holders.empty')} />
        ) : (
          <ul className="space-y-2">
            {data.holders.map((h) => (
              <li key={h.id}>
                <Card padding="sm" interactive={false}>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-sm text-text-primary">
                      <span className="font-medium">{h.display_name}</span>{' '}
                      <span className="text-xs text-text-secondary">{t(`holderKinds.${h.holder_kind}`)} · {t(`statuses.${h.status}`)}</span>
                    </p>
                    <Button size="xs" variant="secondary" disabled={busy}
                      onClick={() => void run(() => setHolderStatus(h.id, h.status === 'active' ? 'inactive' : 'active'), 'holders.statusChanged', 'holders.saveFailed')}>
                      {t(h.status === 'active' ? 'holders.deactivate' : 'holders.activate')}
                    </Button>
                  </div>
                </Card>
              </li>
            ))}
          </ul>
        )}
        <Card padding="md" interactive={false}>
          <h3 className="mb-4 text-sm font-semibold text-text-primary">{t('holders.newTitle')}</h3>
          <form onSubmit={(ev) => void onAddHolder(ev)} noValidate className="grid gap-4 md:grid-cols-2">
            <Input label={t('holders.name')} helperText={t('holders.nameHelp')} value={holderDraft.displayName} maxLength={LIMITS.displayName + 20}
              error={err(holderErrors.displayName)} onChange={(ev) => setHolderDraft((d) => ({ ...d, displayName: ev.target.value }))} required />
            <Select label={t('holders.kind')} value={holderDraft.holderKind} error={err(holderErrors.holderKind)}
              onChange={(ev) => setHolderDraft((d) => ({ ...d, holderKind: ev.target.value as HolderKind | '' }))} required>
              <option value="">{t('holders.kindChoose')}</option>
              {HOLDER_KINDS.map((k) => <option key={k} value={k}>{t(`holderKinds.${k}`)}</option>)}
            </Select>
            <div className="md:col-span-2">
              <Textarea label={t('holders.note')} rows={2} value={holderDraft.note} error={err(holderErrors.note)} onChange={(ev) => setHolderDraft((d) => ({ ...d, note: ev.target.value }))} />
            </div>
            <div className="md:col-span-2"><Button type="submit" loading={busy} loadingLabel={t('holders.saving')}>{t('holders.save')}</Button></div>
          </form>
        </Card>
      </section>

      <section aria-labelledby="ct-instruments" className="space-y-3">
        <h2 id="ct-instruments" className="text-base font-semibold text-text-primary">{t('instruments.title')}</h2>
        {data.instruments.length === 0 ? (
          <EmptyState compact icon={AlertTriangle} title={t('instruments.empty')} />
        ) : (
          <ul className="space-y-2">
            {data.instruments.map((i) => (
              <li key={i.id}>
                <Card padding="sm" interactive={false}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 text-sm">
                      <p className="font-medium text-text-primary">
                        {holderName.get(i.holder_id) ?? '—'} · {t(`instrumentKinds.${i.kind}`)} · <span className="text-xs text-text-secondary">{t(`statuses.${i.status}`)}</span>
                      </p>
                      <p className="text-xs text-text-secondary">
                        {t('instruments.summaryLine', { quantity: num.format(i.quantity), date: day(i.issued_on) })}
                        {i.strike_price !== null ? ` · ${price.format(i.strike_price)} ${i.currency}` : ''}
                      </p>
                      <p className="text-xs text-text-secondary">
                        {i.vest_months > 0 ? t('instruments.schedule', { months: i.vest_months, cliff: i.cliff_months, every: i.vest_every_months }) : t('instruments.noSchedule')}
                      </p>
                    </div>
                    {i.status === 'active' && (
                      <div className="flex flex-wrap items-end gap-2">
                        {isExercisable(i.kind) && (
                          <>
                            <Input label={t('instruments.exercisedLabel')} helperText={t('instruments.exerciseHelp')} inputMode="numeric"
                              value={exerciseInput[i.id] ?? String(i.exercised_quantity)} onChange={(ev) => setExerciseInput((m) => ({ ...m, [i.id]: ev.target.value }))} />
                            <Button size="xs" variant="secondary" disabled={busy} onClick={() => onExercise(i)}>{t('instruments.exerciseSave')}</Button>
                          </>
                        )}
                        {confirmId === i.id ? (
                          <>
                            <Button size="xs" variant="danger" disabled={busy}
                              onClick={() => void run(() => cancelInstrument(i.id), 'instruments.cancelled', 'instruments.cancelFailed').then(() => setConfirmId(null))}>
                              {t('instruments.confirmCancel')}
                            </Button>
                            <Button size="xs" variant="ghost" onClick={() => setConfirmId(null)}>{t('instruments.keep')}</Button>
                          </>
                        ) : (
                          <Button size="xs" variant="ghost" onClick={() => setConfirmId(i.id)}>{t('instruments.cancel')}</Button>
                        )}
                      </div>
                    )}
                  </div>
                </Card>
              </li>
            ))}
          </ul>
        )}

        <Card padding="md" interactive={false}>
          <h3 className="mb-1 text-sm font-semibold text-text-primary">{t('instruments.newTitle')}</h3>
          <p className="mb-4 text-xs text-text-secondary">{t('instruments.immutableNote')}</p>
          <form onSubmit={(ev) => void onAddInstrument(ev)} noValidate className="grid gap-4 md:grid-cols-3">
            <Select label={t('instruments.holder')} value={instDraft.holderId} error={err(instErrors.holderId)} onChange={(ev) => setInstDraft((d) => ({ ...d, holderId: ev.target.value }))} required>
              <option value="">{t('instruments.holderChoose')}</option>
              {data.holders.filter((h) => h.status === 'active').map((h) => <option key={h.id} value={h.id}>{h.display_name}</option>)}
            </Select>
            <Select label={t('instruments.kind')} value={instDraft.kind} error={err(instErrors.kind)} onChange={(ev) => setInstDraft((d) => ({ ...d, kind: ev.target.value as InstrumentKind | '' }))} required>
              <option value="">{t('instruments.kindChoose')}</option>
              {INSTRUMENT_KINDS.map((k) => <option key={k} value={k}>{t(`instrumentKinds.${k}`)}</option>)}
            </Select>
            <Input label={t('instruments.quantity')} inputMode="numeric" value={instDraft.quantity} error={err(instErrors.quantity)} onChange={(ev) => setInstDraft((d) => ({ ...d, quantity: ev.target.value }))} required />
            <Input label={t('instruments.strike')} helperText={t('instruments.strikeHelp')} inputMode="decimal" value={instDraft.strikePrice} disabled={kind !== '' && !isExercisable(kind)}
              error={err(instErrors.strikePrice)} onChange={(ev) => setInstDraft((d) => ({ ...d, strikePrice: ev.target.value }))} />
            <Input label={t('instruments.currency')} value={instDraft.currency} maxLength={3} error={err(instErrors.currency)} onChange={(ev) => setInstDraft((d) => ({ ...d, currency: ev.target.value }))} />
            <Input label={t('instruments.issuedOn')} type="date" value={instDraft.issuedOn} min={LIMITS.minDate} error={err(instErrors.issuedOn)} onChange={(ev) => setInstDraft((d) => ({ ...d, issuedOn: ev.target.value }))} required />
            <Input label={t('instruments.vestStart')} type="date" value={instDraft.vestStartOn} min={LIMITS.minDate} error={err(instErrors.vestStartOn)} onChange={(ev) => setInstDraft((d) => ({ ...d, vestStartOn: ev.target.value }))} />
            <Input label={t('instruments.vestMonths')} helperText={t('instruments.vestMonthsHelp')} inputMode="numeric" value={instDraft.vestMonths} error={err(instErrors.vestMonths)} onChange={(ev) => setInstDraft((d) => ({ ...d, vestMonths: ev.target.value }))} />
            <Input label={t('instruments.cliff')} inputMode="numeric" value={instDraft.cliffMonths} error={err(instErrors.cliffMonths)} onChange={(ev) => setInstDraft((d) => ({ ...d, cliffMonths: ev.target.value }))} />
            <Select label={t('instruments.vestEvery')} value={instDraft.vestEvery} error={err(instErrors.vestEvery)} onChange={(ev) => setInstDraft((d) => ({ ...d, vestEvery: ev.target.value }))}>
              {VEST_EVERY_OPTIONS.map((m) => <option key={m} value={String(m)}>{m}</option>)}
            </Select>
            <Input label={t('instruments.approvedOn')} type="date" value={instDraft.approvedOn} min={LIMITS.minDate} error={err(instErrors.approvedOn)} onChange={(ev) => setInstDraft((d) => ({ ...d, approvedOn: ev.target.value }))} />
            <Input label={t('instruments.approvalRef')} helperText={t('instruments.approvalRefHelp')} value={instDraft.approvalRef} maxLength={LIMITS.approvalRef + 20} error={err(instErrors.approvalRef)} onChange={(ev) => setInstDraft((d) => ({ ...d, approvalRef: ev.target.value }))} />
            <div className="md:col-span-3">
              <Textarea label={t('instruments.note')} rows={2} value={instDraft.note} error={err(instErrors.note)} onChange={(ev) => setInstDraft((d) => ({ ...d, note: ev.target.value }))} />
            </div>
            <div className="md:col-span-3"><Button type="submit" loading={busy} loadingLabel={t('instruments.saving')}>{t('instruments.save')}</Button></div>
          </form>
        </Card>
      </section>

      <section aria-labelledby="ct-pool">
        <Card padding="md" interactive={false}>
          <h2 id="ct-pool" className="mb-1 text-base font-semibold text-text-primary">{t('pool.title')}</h2>
          <p className="mb-4 text-xs text-text-secondary">{t('pool.help')}</p>
          <form onSubmit={onSavePool} noValidate className="flex flex-wrap items-end gap-3">
            <Input label={t('pool.reserved')} inputMode="numeric" value={poolInput} error={poolError ? t('errors.pool') : undefined} onChange={(ev) => setPoolInput(ev.target.value)} />
            <Button type="submit" loading={busy} loadingLabel={t('holders.saving')}>{t('pool.save')}</Button>
          </form>
        </Card>
      </section>

      <section aria-labelledby="ct-round" className="space-y-3">
        <Card padding="md" interactive={false}>
          <h2 id="ct-round" className="mb-1 text-base font-semibold text-text-primary">{t('round.title')}</h2>
          <p className="mb-4 text-xs text-text-secondary">{t('round.intro')}</p>
          <form onSubmit={onRound} noValidate className="grid gap-4 md:grid-cols-3">
            <Input label={t('round.preMoney')} inputMode="decimal" value={roundIn.pre} onChange={(ev) => setRoundIn((r) => ({ ...r, pre: ev.target.value }))} required />
            <Input label={t('round.investment')} inputMode="decimal" value={roundIn.inv} onChange={(ev) => setRoundIn((r) => ({ ...r, inv: ev.target.value }))} required />
            <Input label={t('round.poolTarget')} helperText={t('round.poolTargetHelp')} inputMode="decimal" value={roundIn.pool} onChange={(ev) => setRoundIn((r) => ({ ...r, pool: ev.target.value }))} />
            <div className="md:col-span-3"><Button type="submit">{t('round.run')}</Button></div>
          </form>
        </Card>

        {round && !round.ok && <p role="alert" className="text-sm text-danger">{t(`round.errors.${round.error}`)}</p>}
        {round && round.ok && (
          <div className="space-y-3" aria-live="polite">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {([
                ['round.result.price', price.format(round.pricePerShare)],
                ['round.result.newPool', num.format(round.newPoolShares)],
                ['round.result.investor', num.format(round.investorShares)],
                ['round.result.postShares', num.format(round.postRoundShares)],
                ['round.result.postMoney', money.format(round.effectivePostMoney)],
                ['round.result.investorPct', pctFmt.format(round.investorPct)],
              ] as const).map(([k, v]) => (
                <Card key={k} padding="md" interactive={false}>
                  <h3 className="text-sm text-text-secondary">{t(k)}</h3>
                  <p className="mt-1 text-xl font-semibold text-text-primary">{v}</p>
                </Card>
              ))}
            </div>
            <Card padding="sm" interactive={false}>
              <div className="overflow-x-auto">
                <table className="w-full text-start text-sm">
                  <caption className="sr-only">{t('round.title')}</caption>
                  <thead>
                    <tr className="text-text-secondary">
                      {(['holder', 'shares', 'before', 'after', 'delta'] as const).map((c) => <th key={c} scope="col" className="px-3 py-2 text-start font-medium">{t(`round.cols.${c}`)}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {round.rows.map((r) => (
                      <tr key={r.holderId} className="border-t border-border">
                        <th scope="row" className="px-3 py-2 text-start font-medium text-text-primary">{r.label}</th>
                        <td className="px-3 py-2">{num.format(r.shares)}</td>
                        <td className="px-3 py-2">{pctFmt.format(r.pctBefore)}</td>
                        <td className="px-3 py-2">{pctFmt.format(r.pctAfter)}</td>
                        <td className="px-3 py-2">{points.format(r.deltaPoints)}</td>
                      </tr>
                    ))}
                    <tr className="border-t border-border">
                      <th scope="row" className="px-3 py-2 text-start font-medium text-text-primary">{t('round.poolRow')}</th>
                      <td className="px-3 py-2">{num.format(summary.poolUnallocated + round.newPoolShares)}</td>
                      <td className="px-3 py-2">{pctFmt.format(round.poolPctBefore)}</td>
                      <td className="px-3 py-2">{pctFmt.format(round.poolPctAfter)}</td>
                      <td className="px-3 py-2">{points.format((round.poolPctAfter - round.poolPctBefore) * 100)}</td>
                    </tr>
                    <tr className="border-t border-border">
                      <th scope="row" className="px-3 py-2 text-start font-medium text-text-primary">{t('round.investorRow')}</th>
                      <td className="px-3 py-2">{num.format(round.investorShares)}</td>
                      <td className="px-3 py-2">—</td>
                      <td className="px-3 py-2">{pctFmt.format(round.investorPct)}</td>
                      <td className="px-3 py-2">—</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </Card>
          </div>
        )}
      </section>
    </main>
  );
}
