import { useEffect } from 'react';
import { MsaAcceptanceCard } from '@/components/staff/LegalAcceptanceHistorySection';
import { legalUrl } from '@/lib/legalRoutes';
import { parseEnabledHosts } from '@/lib/hosts';
import { useLegalHubT } from '@/i18n/legalHubNamespace';

const ENABLED_HOSTS = parseEnabledHosts(import.meta.env.VITE_ENABLED_HOSTS as string | undefined);

/** /legal/msa-acceptance: signed-in MSA click-through. It stays on the app origin because the session lives there. */
export function MsaAcceptancePage() {
  const { t } = useLegalHubT();
  const href = ENABLED_HOSTS.has('legal') ? legalUrl('/msa') : '/msa';

  // Private screen: plain title, no useSEO (useSEO forces index).
  useEffect(() => {
    const previous = document.title;
    document.title = `${t('msaTitle')} | Vireek`;
    return () => { document.title = previous; };
  }, [t]);

  return (
    <main id="main-content" className="min-h-screen bg-bg-primary px-6 py-12">
      <div className="mx-auto max-w-3xl">
        <h1 className="text-3xl font-semibold text-text-primary">{t('msaTitle')}</h1>
        <p className="mt-3 text-text-secondary">
          <a className="focus-ring rounded font-medium text-accent underline" href={href} target="_blank" rel="noopener noreferrer">
            {t('msaRead')}
          </a>
        </p>
        <MsaAcceptanceCard />
      </div>
    </main>
  );
}
