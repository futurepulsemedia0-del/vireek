import { X } from 'lucide-react';
import { PayShell, usePayHead } from '@/components/payments/PayShell';
import { usePayT } from '@/i18n/payPagesNamespace';

export default function PayNotFoundPage() {
  const { t } = usePayT();
  usePayHead(t('titleNotFound'));
  return (
    <PayShell footer>
      <div className="text-center">
        <X className="mx-auto mb-3 h-10 w-10 text-text-secondary" aria-hidden="true" />
        <h1 className="text-lg font-bold text-text-primary">{t('notFoundHeading')}</h1>
        <p className="mt-2 text-sm text-text-secondary">{t('notFoundBody')}</p>
      </div>
    </PayShell>
  );
}
