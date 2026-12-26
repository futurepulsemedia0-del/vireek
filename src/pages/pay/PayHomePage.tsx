import { Lock } from 'lucide-react';
import { Logo } from '@/components/brand/Logo';
import { PayShell, usePayHead } from '@/components/payments/PayShell';
import { usePayT } from '@/i18n/payPagesNamespace';

/** pay.vireek.com/ — for someone who arrives without their link. There is deliberately nothing to type here. */
export default function PayHomePage() {
  const { t } = usePayT();
  usePayHead(t('titleHome'), true);
  return (
    <PayShell footer>
      <div className="space-y-4 text-center">
        <Logo variant="wordmark" className="mx-auto" />
        <h1 className="text-2xl font-bold text-text-primary">{t('homeHeading')}</h1>
        <p className="text-sm leading-relaxed text-text-secondary">{t('homeBody')}</p>
        <p className="flex items-start gap-2 rounded-xl bg-bg-tertiary px-3 py-3 text-start text-xs leading-relaxed text-text-secondary">
          <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          {t('homeStripe')}
        </p>
        <p className="text-xs leading-relaxed text-text-secondary">{t('homeHelp')}</p>
      </div>
    </PayShell>
  );
}
