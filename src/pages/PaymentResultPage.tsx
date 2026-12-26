import { useSearchParams, Link } from 'react-router-dom';
import { CircleCheck, X } from 'lucide-react';
import { PayShell, usePayHead } from '@/components/payments/PayShell';
import { usePayT } from '@/i18n/payPagesNamespace';
import { isPayHost } from '@/lib/payHost';

export function PaymentResultPage() {
  const [searchParams] = useSearchParams();
  // Stripe appends redirect_status after redirect-based methods (3-D Secure, bank redirects).
  const success = searchParams.get('status') === 'success' && searchParams.get('redirect_status') !== 'failed';
  const { t } = usePayT();
  usePayHead(t('titleResult'));

  return (
    <PayShell>
      <div className="text-center">
        <div className={`mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-full ${success ? 'bg-success/10 text-success' : 'bg-bg-tertiary text-text-secondary'}`}>
          {success ? <CircleCheck className="h-7 w-7" /> : <X className="h-7 w-7" />}
        </div>
        <h1 className="text-xl font-bold text-text-primary">{success ? t('received') : t('resultCanceledTitle')}</h1>
        <p className="mt-2 text-sm text-text-secondary">{success ? t('succeededBody') : t('resultCanceledBody')}</p>
        {/* A customer on the pay host has nowhere to "return" to. */}
        {!isPayHost() && (
          <Link to="/" className="mt-6 inline-block text-sm font-semibold text-accent hover:text-cta">{t('backHome')}</Link>
        )}
      </div>
    </PayShell>
  );
}
