/**
 * /dashboard/sales/present/:id — full-screen, tablet-first presentation for the customer.
 *
 * Deliberately outside DashboardLayout: the customer is looking at this screen, so no
 * internal navigation, margins or commission data appear here. Everything is read from
 * one RPC (get_sales_presentation) because quotes are owner-only under RLS.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, CircleDollarSign, Loader2, XCircle } from 'lucide-react';
import { EmptyStateError } from '@/components/EmptyState';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { LadderView, type PaymentMode } from '@/components/sales/LadderView';
import { RepairReplacePanel } from '@/components/sales/RepairReplacePanel';
import { HomeHistoryPanel } from '@/components/sales/HomeHistoryPanel';
import { CloseSaleSheet } from '@/components/sales/CloseSaleSheet';
import { useToast } from '@/contexts/ToastContext';
import { useEscapeToClose, useFocusTrap } from '@/lib/a11y/focusTrap';
import { dollarsToCents } from '@/lib/commissionEngine';
import {
  buildLadder,
  defaultDepositCents,
  defaultSelectedOptionId,
  describeTerm,
  monthlyForTerm,
  money,
  moneyExact,
  resolvePaymentTerms,
  salesErrorMessage,
  validateDeposit,
  type PresentationPayload,
} from '@/lib/inHomeSales';
import { closeSalesLost, getSalesPresentation, markSalesPresented, signJobPhotoUrls } from '@/lib/inHomeSalesApi';
import { FAIR_SALE_CHECKS, FairSaleChecklist } from '@/components/sales/FairSaleChecklist';
import { SalesStepper } from '@/components/sales/SalesStepper';
import { useSalesCopy } from '@/components/sales/salesCopy';
import { recordFairSaleChecks, scheduleSalesFollowups } from '@/lib/salesExtrasApi';
import { composeLostReason, equipmentAge, LOSS_REASONS } from '@/lib/salesInsights';

function LostDialog({ onCancel, onConfirm }: { onCancel: () => void; onConfirm: (reason: string) => Promise<void> }) {
  const ref = useFocusTrap(true);
  useEscapeToClose(true, onCancel);
  const [reason, setReason] = useState('');
  const [reasonId, setReasonId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { copy, isFa } = useSalesCopy();
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-overlay/60 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label="Not today">
      <div ref={ref} className="w-full max-w-md rounded-t-3xl border border-border bg-bg-primary p-6 sm:rounded-3xl">
        <h2 className="text-lg font-bold text-text-primary">Not buying today?</h2>
        <p className="mb-4 text-sm text-text-secondary">A quick note helps the team follow up and learn.</p>
        <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label={copy.mainReason}>
          {LOSS_REASONS.map((r) => (
            <button key={r.id} type="button" aria-pressed={reasonId === r.id} onClick={() => setReasonId(reasonId === r.id ? null : r.id)}
              className={`focus-ring min-h-[44px] rounded-lg border px-3 text-sm ${reasonId === r.id ? 'border-accent bg-accent/10 text-accent' : 'border-border text-text-secondary'}`}>
              {isFa ? r.fa : r.en}
            </button>
          ))}
        </div>
        <Input label="Reason (optional)" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. wants a second quote, price, timing" maxLength={500} />
        <div className="mt-5 flex gap-3">
          <Button variant="secondary" className="flex-1" onClick={onCancel} disabled={busy}>Keep presenting</Button>
          <Button className="flex-1" disabled={busy} onClick={async () => { setBusy(true); try { await onConfirm(composeLostReason(reasonId, reason)); } finally { setBusy(false); } }}>
            {busy ? <Loader2 className="animate-spin" size={16} aria-hidden="true" /> : null} Mark as lost
          </Button>
        </div>
      </div>
    </div>
  );
}

export function SalesPresentationPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { toast } = useToast();

  const [payload, setPayload] = useState<PresentationPayload | null>(null);
  const [fairChecks, setFairChecks] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState(0);
  const { copy } = useSalesCopy();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mode, setMode] = useState<PaymentMode>('total');
  const [termMonths, setTermMonths] = useState<number | null>(null);
  const [depositText, setDepositText] = useState<string | null>(null); // null = follow the default
  const [signedUrls, setSignedUrls] = useState<Map<string, string>>(new Map());
  const [sheetOpen, setSheetOpen] = useState(false);
  const [lostOpen, setLostOpen] = useState(false);
  const presentedMarked = useRef(false);
  const [priceChange, setPriceChange] = useState<{ from: number; to: number } | null>(null);
  const seenPrice = useRef<{ id: string; total: number } | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    setError(null);
    try {
      const p = await getSalesPresentation(id);
      setPayload(p);
      setSelectedId((cur) => cur ?? p.presentation.selected_option_id ?? defaultSelectedOptionId(buildLadder(p.quote.options, p.quote.tax_percent)));
    } catch (e) {
      setError(salesErrorMessage(e, 'Could not load this presentation.'));
    }
  }, [id]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (!payload || presentedMarked.current || payload.presentation.status !== 'draft') return;
    presentedMarked.current = true;
    void markSalesPresented(payload.presentation.id).catch(() => { presentedMarked.current = false; });
  }, [payload]);

  useEffect(() => {
    const paths = payload?.job_photos.map((p) => p.storage_path) ?? [];
    if (paths.length === 0) return;
    let cancelled = false;
    void signJobPhotoUrls(paths).then((m) => { if (!cancelled) setSignedUrls(m); }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [payload?.job_photos]);

  const ladder = useMemo(() => (payload ? buildLadder(payload.quote.options, payload.quote.tax_percent) : []), [payload]);
  const terms = useMemo(() => resolvePaymentTerms(payload?.financing.terms ?? []), [payload?.financing.terms]);
  const term = terms.find((t) => t.term_months === termMonths) ?? terms[Math.floor((terms.length - 1) / 2)];
  const entry = ladder.find((l) => l.option.id === selectedId) ?? null;

  // Reload when the tablet comes back to the foreground, so an edited estimate is not signed unnoticed.
  useEffect(() => {
    const refresh = () => { if (document.visibilityState === 'visible' && !sheetOpen) void load(); };
    document.addEventListener('visibilitychange', refresh);
    return () => document.removeEventListener('visibilitychange', refresh);
  }, [load, sheetOpen]);

  useEffect(() => {
    if (!entry) return;
    const seen = seenPrice.current;
    if (seen && seen.id === entry.option.id && seen.total !== entry.totalCents) {
      setPriceChange({ from: seen.total, to: entry.totalCents });
      setFairChecks([]);
    } else if (seen && seen.id !== entry.option.id) {
      setPriceChange(null);
    }
    seenPrice.current = { id: entry.option.id, total: entry.totalCents };
  }, [entry]);

  const defaultDeposit = entry && payload ? defaultDepositCents(entry.totalCents, payload.quote.deposit_percent) : 0;
  const parsedDeposit = depositText === null ? defaultDeposit : dollarsToCents(depositText);
  const depositError = entry && parsedDeposit !== null ? validateDeposit(parsedDeposit, entry.totalCents) : depositText !== null ? 'Enter a valid deposit.' : null;
  const depositCents = parsedDeposit !== null && !depositError ? parsedDeposit : 0;

  if (error) {
    return (
      <div className="mx-auto max-w-lg p-6">
        <EmptyStateError icon={XCircle} title="Presentation unavailable" description={error} onRetry={() => void load()} />
        <Link to="/dashboard/sales" className="focus-ring mt-4 inline-flex items-center gap-2 text-sm text-text-secondary hover:text-text-primary"><ArrowLeft size={16} /> Back to appointments</Link>
      </div>
    );
  }
  if (!payload) {
    return (
      <div className="mx-auto max-w-5xl space-y-4 p-6" aria-busy="true" aria-label="Loading presentation">
        <div className="h-10 w-72 animate-pulse rounded-xl bg-bg-tertiary" />
        <div className="grid gap-4 md:grid-cols-3">{[0, 1, 2].map((i) => <div key={i} className="h-72 animate-pulse rounded-2xl bg-bg-tertiary" />)}</div>
      </div>
    );
  }

  const sp = payload.presentation;
  const closed = sp.status === 'sold' || sp.status === 'lost';
  const monthly = entry && mode === 'monthly' ? monthlyForTerm(entry.totalCents, depositCents, term) : null;

  return (
    <div className="flex min-h-screen flex-col bg-bg-primary pb-28">
      <header className="sticky top-0 z-30 border-b border-border bg-bg-primary/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
          <div className="min-w-0">
            <p className="truncate text-lg font-bold text-text-primary">{copy.preparedFor} {payload.quote.customer_name}</p>
            {payload.job.address && <p className="truncate text-sm text-text-secondary">{payload.job.address}</p>}
          </div>
          <Link to="/dashboard/sales" className="focus-ring inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-border px-3 py-2 text-sm font-medium text-text-secondary hover:text-text-primary">
            <ArrowLeft size={16} aria-hidden="true" /> {copy.exit}
          </Link>
        </div>
        <SalesStepper step={step} onStep={setStep} />
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 space-y-6 px-4 py-6">
        {sp.status === 'sold' && (
          <div role="status" className="flex items-center gap-3 rounded-2xl border border-success/30 bg-success-subtle p-4 text-success">
            <CheckCircle2 size={20} aria-hidden="true" />
            <span className="text-sm font-semibold">Sold — {moneyExact(sp.sold_total_cents ?? 0)}. Thank you!</span>
          </div>
        )}
        {sp.status === 'lost' && (
          <div role="status" className="rounded-2xl border border-border bg-bg-secondary p-4 text-sm text-text-secondary">This presentation was closed without a sale{sp.lost_reason ? `: ${sp.lost_reason}` : '.'}</div>
        )}
        {priceChange && (
          <p role="alert" className="rounded-surface border border-warning/40 bg-warning-subtle p-4 text-sm font-semibold text-warning">
            {copy.priceChanged}: {moneyExact(priceChange.from)} → {moneyExact(priceChange.to)}. {copy.priceFromTo}.
          </p>
        )}
        {step === 0 && (
          <>
            <section className="rounded-surface border border-border bg-bg-secondary p-6">
              <h2 className="text-base font-semibold text-text-primary">{copy.problemTitle}</h2>
              {payload.quote.presentation_note && <p className="mt-3 font-display text-3xl leading-tight text-text-primary">{payload.quote.presentation_note}</p>}
              {payload.equipment.length === 0 ? <p className="mt-3 text-sm text-text-secondary">{copy.noEquipment}</p> : (
                <ul className="mt-3 space-y-1 text-sm text-text-secondary">
                  {payload.equipment.map((eq) => {
                    const age = equipmentAge(eq.install_date, new Date());
                    return <li key={eq.id}>{[eq.equipment_type, eq.make, eq.model].filter(Boolean).join(' ')}: {age === null ? copy.ageUnknown : `${age} ${copy.years}`}</li>;
                  })}
                </ul>
              )}
            </section>
            <RepairReplacePanel ladder={ladder} equipment={payload.equipment} onChoose={(optionId) => { setSelectedId(optionId); setStep(1); toast('Option selected.', 'info'); }} />
          </>
        )}
        {step === 1 && (ladder.length === 0 ? <p className="rounded-surface border border-dashed border-border p-8 text-center text-sm text-text-secondary">This estimate has no options yet.</p> : (
          <LadderView ladder={ladder} selectedId={selectedId} onSelect={setSelectedId} mode={mode} term={term} depositCents={depositCents} locked={closed} />
        ))}
        {step === 2 && ladder.length > 0 && (
          <>
            {entry && <p className="font-display text-4xl text-text-primary">{entry.option.name}: {monthly !== null ? `${moneyExact(monthly)}/mo` : money(entry.totalCents)}</p>}
                <section aria-label="Payment display" className="flex flex-wrap items-end gap-4 rounded-2xl border border-border bg-bg-secondary p-4">
                  <div role="radiogroup" aria-label="Show prices as" className="flex gap-1 rounded-xl border border-border bg-bg-tertiary p-1">
                    {([['total', 'Total price'], ['monthly', 'Monthly payment']] as const).map(([m, label]) => (
                      <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => setMode(m)}
                        className={`focus-ring inline-flex min-h-[44px] items-center gap-2 rounded-lg px-4 text-sm font-semibold ${mode === m ? 'bg-bg-primary text-text-primary shadow-sm' : 'text-text-secondary'}`}>
                        {m === 'monthly' && <CircleDollarSign size={16} aria-hidden="true" />} {label}
                      </button>
                    ))}
                  </div>
                  {mode === 'monthly' && (
                    <label className="text-sm text-text-secondary">
                      Term
                      <select className="focus-ring mt-1 block min-h-[44px] rounded-xl border border-border bg-bg-primary px-3 text-base text-text-primary" value={term.term_months} onChange={(e) => setTermMonths(Number(e.target.value))}>
                        {terms.map((t) => <option key={t.term_months} value={t.term_months}>{describeTerm(t)}</option>)}
                      </select>
                    </label>
                  )}
                  <div className="w-40">
                    <Input label="Deposit today ($)" inputMode="decimal" disabled={closed} value={depositText ?? (defaultDeposit / 100).toFixed(2)} onChange={(e) => setDepositText(e.target.value)} error={depositError ?? undefined} />
                  </div>
                  {mode === 'monthly' && (
                    <p className="basis-full text-xs text-text-secondary">
                      {term.source === 'lender' ? 'Based on terms recently approved for our customers.' : 'Indicative estimate only.'} Final approval and terms are set by the lender.
                    </p>
                  )}
                </section>
          </>
        )}
        {step === 3 && (
          <>
            <section className="rounded-surface border border-border bg-bg-secondary p-4">
              <h2 className="text-base font-semibold text-text-primary">{copy.warranty}</h2>
              <p className="mt-1 text-sm text-text-secondary">{entry ? entry.option.warranty_label ?? copy.noWarranty : copy.chooseFirst}</p>
            </section>
            <HomeHistoryPanel equipment={payload.equipment} history={payload.history} estimatePhotos={payload.quote.photos} jobPhotos={payload.job_photos} signedUrls={signedUrls} />
          </>
        )}
        {step === 4 && (
          <section className="rounded-surface border border-border bg-bg-secondary p-6">
            <p className="font-display text-3xl leading-tight text-text-primary">{copy.promise}</p>
            <p className="mt-3 text-lg font-semibold text-text-primary">{entry ? `${entry.option.name}: ${money(entry.totalCents)}` : copy.chooseFirst}</p>
            {!closed && entry && <FairSaleChecklist checked={fairChecks} onChange={setFairChecks} />}
          </section>
        )}
      </main>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-bg-primary/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="min-w-0">
            <p className="truncate text-sm text-text-secondary">{entry ? entry.option.name : 'Choose an option'}</p>
            <p className="text-xl font-bold text-text-primary">
              {entry ? (monthly !== null ? `${moneyExact(monthly)}/mo` : money(entry.totalCents)) : '—'}
              {entry && depositCents > 0 && <span className="ml-2 text-sm font-medium text-text-secondary">{money(depositCents)} deposit</span>}
            </p>
          </div>
          <div className="flex gap-3">
            {sp.status === 'sold' ? (
              <Button onClick={() => setSheetOpen(true)}>Deposit & next steps</Button>
            ) : sp.status === 'lost' ? (
              <Button variant="secondary" onClick={() => navigate('/dashboard/sales')}>Back to appointments</Button>
            ) : (
              <>
                <Button variant="secondary" onClick={() => setLostOpen(true)}>{copy.notToday}</Button>
                <Button variant="secondary" onClick={() => void scheduleSalesFollowups(sp.id)
                  .then((n) => toast(n ? copy.followUpDone : copy.followUpExists, 'success'))
                  .catch(() => toast(copy.followUpFail, 'error'))}>{copy.followUp}</Button>
                {step > 0 && <Button variant="secondary" onClick={() => setStep(step - 1)}>{copy.back}</Button>}
                {step < 4 ? (
                  <Button onClick={() => setStep(step + 1)}>{copy.next}</Button>
                ) : (
                  <Button disabled={!entry || Boolean(depositError) || fairChecks.length < FAIR_SALE_CHECKS.length} onClick={() => {
                    void recordFairSaleChecks(sp.id, fairChecks).catch(() => toast(copy.recordFail, 'error'));
                    setSheetOpen(true);
                  }}>{copy.choose}</Button>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {ladder.length > 0 && (entry || sp.status === 'sold') && (
        <CloseSaleSheet
          open={sheetOpen}
          onClose={() => setSheetOpen(false)}
          payload={payload}
          entry={(sp.status === 'sold' ? ladder.find((l) => l.option.id === sp.selected_option_id) : null) ?? entry ?? ladder[0]}
          depositCents={sp.status === 'sold' ? sp.deposit_due_cents : depositCents}
          termMonths={sp.status === 'sold' ? sp.financing_term_months : mode === 'monthly' ? term.term_months : null}
          onChanged={load}
        />
      )}
      {lostOpen && (
        <LostDialog
          onCancel={() => setLostOpen(false)}
          onConfirm={async (reason) => {
            try {
              await closeSalesLost(sp.id, reason);
              setLostOpen(false);
              await load();
            } catch (e) {
              toast(salesErrorMessage(e), 'error');
            }
          }}
        />
      )}
    </div>
  );
}
