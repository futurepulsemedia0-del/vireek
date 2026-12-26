import { useEffect, useMemo, useState } from 'react';
import { PayShell, usePayHead } from '@/components/payments/PayShell';
import { usePayT } from '@/i18n/payPagesNamespace';
import { useParams, useSearchParams } from 'react-router-dom';
import { CircleCheck, Loader2, X } from 'lucide-react';
import { PricingBreakdown } from '@/components/payments/PricingBreakdown';
import { buildReceiptLines } from '@/lib/paymentPricing';
import { TipSelector } from '@/components/payments/TipSelector';
import { createPublicPaymentIntent, fetchPublicPayment, type PublicPaymentSummary } from '@/lib/publicPayment';
import { StripePaymentForm, type PaymentOutcome } from '@/components/payments/StripePaymentForm';
import { buildReturnUrl } from '@/lib/paymentElement';
import { computeTip, formatUsd, type TipSelection } from '@/lib/tipping';

export function PublicPaymentPage() {
  const { token = '' } = useParams<{ token: string }>();
  const [params] = useSearchParams();
  const [summary, setSummary] = useState<PublicPaymentSummary | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tip, setTip] = useState<TipSelection>({ kind: 'none' });
  const [submitting, setSubmitting] = useState(false);
  const [outcome, setOutcome] = useState<PaymentOutcome | null>(null);
  const [autoRenew, setAutoRenew] = useState(false);

  const { t } = usePayT();
  usePayHead(t('titlePay'));

  useEffect(() => {
    let alive = true;
    fetchPublicPayment(token)
      .then((s) => alive && setSummary(s))
      .catch((e: Error) => alive && setLoadError(e.message));
    return () => {
      alive = false;
    };
  }, [token]);

  const effectiveTip: TipSelection = summary?.tip_enabled ? tip : { kind: 'none' };
  const tipResult = useMemo(
    () => (summary?.amount_cents ? computeTip(summary.amount_cents, effectiveTip) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [summary, tip],
  );
    const receipt = summary?.amount_cents
    ? buildReceiptLines({
        baseCents: summary.amount_cents,
        tipCents: tipResult?.ok ? tipResult.tipCents : 0,
        feeCents: summary.pricing?.fee_cents ?? 0,
        feeRefundedCents: 0,
        feeLabel: summary.pricing?.fee_label ?? '',
      })
    : null;

  async function createIntent(): Promise<string> {
    if (!tipResult?.ok) throw new Error(t('checkTip'));
    return createPublicPaymentIntent(token, effectiveTip, autoRenew && !!summary?.auto_renew_offer);
  }

  const shell = (children: React.ReactNode) => <PayShell>{children}</PayShell>;

  if (loadError) return shell(<p role="alert" className="text-center text-sm text-danger">{loadError}</p>);
  if (!summary) return shell(<Loader2 className="mx-auto h-6 w-6 animate-spin text-text-secondary" aria-label={t('loading')} />);
  if (outcome) {
    return shell(
      <div className="text-center">
        <CircleCheck className="mx-auto mb-3 h-10 w-10 text-success" />
        <h1 className="text-lg font-bold text-text-primary">{outcome === 'succeeded' ? t('received') : t('processing')}</h1>
        <p className="mt-1 text-sm text-text-secondary">
          {outcome === 'succeeded' ? t('succeededBody') : t('processingBody')}
        </p>
        {receipt && <PricingBreakdown className="mt-5 text-left" lines={receipt.lines} totalCents={receipt.totalCents} totalLabel={t('totalPaid')} />}
      </div>,
    );
  }
  
  if (summary.status === 'paid') {
    return shell(
      <div className="text-center">
        <CircleCheck className="mx-auto mb-3 h-10 w-10 text-success" />
        <h1 className="text-lg font-bold text-text-primary">{t('alreadyPaidTitle')}</h1>
        <p className="mt-1 text-sm text-text-secondary">{t('alreadyPaidBody')}</p>
        {summary.receipt && <PricingBreakdown className="mt-5 text-left" lines={summary.receipt.lines} totalCents={summary.receipt.totalCents} totalLabel={t('totalPaid')} />}
      </div>,
    );
  }
  if (summary.status !== 'open' || !summary.amount_cents) {
    return shell(
      <div className="text-center">
        <X className="mx-auto mb-3 h-10 w-10 text-text-secondary" />
        <h1 className="text-lg font-bold text-text-primary">{t('unavailableTitle')}</h1>
        <p className="mt-1 text-sm text-text-secondary">{t('canceledLinkBody')}</p>
      </div>,
    );
  }

  const total = receipt?.totalCents ?? summary.amount_cents;

  return shell(
    <div className="space-y-5">
      <div>
        <p className="text-xs uppercase tracking-wider text-text-secondary">{summary.description}</p>
        <h1 className="mt-1 text-3xl font-bold text-text-primary">{formatUsd(summary.amount_cents)}</h1>
        {summary.customer_first_name && <p className="mt-1 text-sm text-text-secondary">{t('greeting', { name: summary.customer_first_name, interpolation: { escapeValue: false } })}</p>}
      </div>

      {params.get('canceled') === '1' && <p className="rounded-lg bg-bg-tertiary px-3 py-2 text-xs text-text-secondary">{t('noCharge')}</p>}

      {summary.tip_enabled && (
        <TipSelector baseCents={summary.amount_cents} presets={summary.presets ?? []} value={tip} onChange={setTip} disabled={submitting} technicianName={summary.technician_first_name} />
      )}

      {receipt && <PricingBreakdown className="border-t border-border pt-4" lines={receipt.lines} totalCents={receipt.totalCents} />}

      {summary.pricing?.cash_price_cents != null && (
        <p className="text-sm font-medium text-text-primary">{t('cashPrice', { amount: formatUsd(summary.pricing.cash_price_cents) })}</p>
      )}
      {summary.pricing?.disclosure && (
        <p className="rounded-lg bg-bg-tertiary px-3 py-2 text-xs leading-relaxed text-text-secondary">{summary.pricing.disclosure}</p>
      )}
      
      {summary.auto_renew_offer && (
        <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border p-3 text-sm text-text-secondary">
          <input type="checkbox" className="mt-0.5 h-4 w-4" checked={autoRenew} disabled={submitting} onChange={(e) => setAutoRenew(e.target.checked)} />
          <span>
            <span className="font-medium text-text-primary">{summary.auto_renew_offer.interval === 'monthly' ? t('renewMonth') : t('renewYear')}</span>
            <br />
            {t('renewConsent', { amount: formatUsd(summary.amount_cents) })}
          </span>
        </label>
      )}

      <StripePaymentForm
        key={autoRenew && summary.auto_renew_offer ? 'save' : 'once'}
        saveForFuture={autoRenew && !!summary.auto_renew_offer}
        publishableKey={summary.publishable_key}
        amountCents={total}
        payLabel={t('payAmount', { amount: formatUsd(total) })}
        returnUrl={buildReturnUrl(window.location.origin)}
        createIntent={createIntent}
        onSuccess={setOutcome}
        onProcessingChange={setSubmitting}
      />
    </div>,
  );
}
