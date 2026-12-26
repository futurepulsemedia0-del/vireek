/**
 * Public pay page for ONE payer's share of a split invoice — /pay-share/:token
 *
 * The token is the payer's private link. They only ever see their own share,
 * the invoice number and the business; amounts come from the server. The
 * payment is booked into the invoice ledger by the Stripe webhook.
 */

import { useEffect, useState, type ReactNode } from 'react';
import { PayShell, usePayHead } from '@/components/payments/PayShell';
import { usePayT } from '@/i18n/payPagesNamespace';
import { useParams } from 'react-router-dom';
import { CircleCheck, Loader2, TriangleAlert, X } from 'lucide-react';
import { StripePaymentForm, type PaymentOutcome } from '@/components/payments/StripePaymentForm';
import { buildReturnUrl } from '@/lib/paymentElement';
import { createSplitPaymentIntent, fetchPublicSplit, type PublicSplitReason, type PublicSplitSummary } from '@/lib/publicSplitPayment';
import { formatCents } from '@/lib/invoices';
import type { SplitRole } from '@/lib/invoiceSplit';

const BLOCKED_KEYS: Record<PublicSplitReason, { title: string; body: string }> = {
  void: { title: 'voidTitle', body: 'voidBody' },
  not_ready: { title: 'notReadyTitle', body: 'notReadyBody' },
  changed: { title: 'changedTitle', body: 'changedBody' },
};

const ROLE_KEYS: Record<SplitRole, string> = {
  customer: 'roleCustomer',
  insurer: 'roleInsurer',
  landlord: 'roleLandlord',
  tenant: 'roleTenant',
  property_manager: 'rolePropertyManager',
  warranty: 'roleWarranty',
  other: 'roleOther',
};

function Notice({ icon, title, body }: { icon: ReactNode; title: string; body: string }) {
  return (
    <div className="text-center">
      {icon}
      <h1 className="text-lg font-bold text-text-primary">{title}</h1>
      <p className="mt-1 text-sm text-text-secondary">{body}</p>
    </div>
  );
}

export function SplitPayerPayPage() {
  const { token = '' } = useParams<{ token: string }>();
  const [summary, setSummary] = useState<PublicSplitSummary | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<PaymentOutcome | null>(null);
  const [, setSubmitting] = useState(false);

  const { t } = usePayT();
  usePayHead(t('titleShare'));

  useEffect(() => {
    let alive = true;
    setSummary(null);
    setLoadError(null);
    fetchPublicSplit(token)
      .then((s) => alive && setSummary(s))
      .catch((e: Error) => alive && setLoadError(e.message));
    return () => {
      alive = false;
    };
  }, [token]);

  if (loadError) {
    return (
      <PayShell>
        <p role="alert" className="flex items-center justify-center gap-2 text-center text-sm text-danger">
          <TriangleAlert size={16} className="shrink-0" /> {loadError}
        </p>
      </PayShell>
    );
  }
  if (!summary) {
    return (
      <PayShell>
        <Loader2 className="mx-auto h-6 w-6 animate-spin text-text-secondary" aria-label={t('loading')} />
      </PayShell>
    );
  }

  if (outcome) {
    return (
      <PayShell>
        <Notice
          icon={<CircleCheck className="mx-auto mb-3 h-10 w-10 text-success" />}
          title={outcome === 'succeeded' ? t('received') : t('processing')}
          body={outcome === 'succeeded' ? t('succeededBody') : t('processingBody')}
        />
      </PayShell>
    );
  }

  if (summary.status === 'paid') {
    return (
      <PayShell>
        <Notice icon={<CircleCheck className="mx-auto mb-3 h-10 w-10 text-success" />} title={t('sharePaidTitle')} body={t('sharePaidBody')} />
      </PayShell>
    );
  }

  if (summary.status === 'blocked') {
    const copy = BLOCKED_KEYS[summary.reason ?? 'not_ready'] ?? BLOCKED_KEYS.not_ready;
    return (
      <PayShell>
        <Notice icon={<X className="mx-auto mb-3 h-10 w-10 text-text-secondary" />} title={t(copy.title)} body={t(copy.body)} />
      </PayShell>
    );
  }

  const payable = summary.payable_cents ?? 0;
  if (summary.status !== 'open' || payable <= 0) {
    return (
      <PayShell>
        <Notice icon={<X className="mx-auto mb-3 h-10 w-10 text-text-secondary" />} title={t('unavailableTitle')} body={t('shareUnavailableBody')} />
      </PayShell>
    );
  }

  const roleKey = ROLE_KEYS[summary.role as SplitRole] ?? null;
  const paid = summary.paid_cents ?? 0;

  return (
    <PayShell>
      <div className="space-y-5">
        <div>
          <p className="text-xs uppercase tracking-wider text-text-secondary">
            {t('invoiceNumber', { number: summary.invoice_number, interpolation: { escapeValue: false } })}
            {summary.business_name ? ` · ${summary.business_name}` : ''}
          </p>
          <h1 className="mt-1 text-3xl font-bold text-text-primary">{formatCents(payable)}</h1>
          <p className="mt-1 text-sm text-text-secondary">
            {roleKey
              ? t('shareIntroRole', { name: summary.payer_name, role: t(roleKey), interpolation: { escapeValue: false } })
              : t('shareIntro', { name: summary.payer_name, interpolation: { escapeValue: false } })}
          </p>
        </div>

        <dl className="space-y-1 border-t border-border pt-4 text-sm">
          <div className="flex justify-between text-text-secondary"><dt>{t('yourShare')}</dt><dd>{formatCents(summary.share_cents ?? payable)}</dd></div>
          {paid > 0 && <div className="flex justify-between text-text-secondary"><dt>{t('alreadyPaid')}</dt><dd>−{formatCents(paid)}</dd></div>}
          <div className="flex justify-between text-base font-bold text-text-primary"><dt>{t('dueNow')}</dt><dd>{formatCents(payable)}</dd></div>
        </dl>

        <StripePaymentForm
          publishableKey={summary.publishable_key}
          amountCents={payable}
          payLabel={t('payAmount', { amount: formatCents(payable) })}
          returnUrl={buildReturnUrl(window.location.origin)}
          createIntent={() => createSplitPaymentIntent(token)}
          onSuccess={setOutcome}
          onProcessingChange={setSubmitting}
        />
      </div>
    </PayShell>
  );
}
