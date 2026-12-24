import { Link } from 'react-router-dom';
import { Header } from '@/components/Header';
import { Footer } from '@/components/Footer';
import { CookieConsent } from '@/components/CookieConsent';
import { useSEO } from '@/lib/seo';
import { LEGAL_DOCS } from '@/lib/legalDocs';
import { SUBPROCESSORS_LAST_UPDATED } from '@/lib/subprocessors';
import { getEndorsement } from '@/lib/brand/platformEndorsement';
import { useLegalHubT } from '@/i18n/legalHubNamespace';

type GroupId = 'agreements' | 'privacy' | 'usage' | 'company';
interface Entry { path: string; title: string }

// Document titles stay in English on purpose: the documents themselves are English.
export const HUB_GROUPS: ReadonlyArray<{ id: GroupId; entries: readonly Entry[] }> = [
  { id: 'agreements', entries: [
    { path: '/terms', title: 'Terms of Service' },
    { path: '/msa', title: 'Master Services Agreement' },
    { path: '/sla', title: 'Service Level Agreement' },
    { path: '/billing-terms', title: 'Billing Terms' },
    { path: '/refund-policy', title: 'Refund & Cancellation Policy' },
    { path: '/limitation-of-liability', title: 'Limitation of Liability' },
    { path: '/disclaimer', title: 'Disclaimer' },
  ] },
  { id: 'privacy', entries: [
    { path: '/privacy', title: 'Privacy Policy' },
    { path: '/cookies', title: 'Cookie Policy' },
    { path: '/dpa', title: 'Data Processing Addendum' },
    { path: '/gdpr-dpa', title: 'GDPR Data Processing Addendum' },
    { path: '/subprocessors', title: 'Sub-processors' },
    { path: '/ccpa', title: 'CCPA Notice' },
    { path: '/data-retention', title: 'Data Retention' },
    { path: '/incident-response', title: 'Incident Response' },
  ] },
  { id: 'usage', entries: [
    { path: '/acceptable-use-policy', title: 'Acceptable Use Policy' },
    { path: '/sms-terms', title: 'SMS Terms' },
    { path: '/call-recording-consent', title: 'Call Recording Consent' },
    { path: '/ai-disclosure', title: 'AI Disclosure' },
    { path: '/accessibility-statement', title: 'Accessibility Statement' },
    { path: '/export-control', title: 'Export Control' },
  ] },
  { id: 'company', entries: [
    { path: '/legal/company', title: 'Company Information' },
    { path: '/impressum', title: 'Impressum' },
    { path: '/trademark-policy', title: 'Trademark Policy' },
    { path: '/intellectual-property', title: 'Intellectual Property' },
    { path: '/dmca', title: 'DMCA' },
  ] },
];

/** Only dates that already exist in a data source; nothing is invented or duplicated here. */
function updatedFor(path: string): string | undefined {
  if (path === '/subprocessors') return SUBPROCESSORS_LAST_UPDATED;
  return LEGAL_DOCS.find((d) => d.path === path)?.updated;
}

export function LegalHubPage() {
  const { t } = useLegalHubT();
  const showCompany = getEndorsement().enabled;
  useSEO({
    title: 'Legal Center | Vireek',
    description: 'Vireek terms, privacy, data processing and policy documents in one place.',
    canonical: 'https://vireek.com/legal',
  });

  return (
    <>
      <Header />
      <main id="main-content" className="min-h-screen bg-bg-primary pt-24">
        <div className="mx-auto max-w-5xl px-6 py-12 md:py-16">
          <header className="max-w-2xl">
            <h1 className="text-4xl font-bold tracking-tight text-text-primary md:text-5xl">{t('title')}</h1>
            <p className="mt-4 text-lg leading-relaxed text-text-secondary">{t('intro')}</p>
            <p className="mt-2 text-sm text-text-secondary">{t('englishNote')}</p>
          </header>

          <div className="mt-12 grid gap-10 md:grid-cols-2">
            {HUB_GROUPS.map((group) => (
              <section key={group.id} aria-labelledby={`legal-${group.id}`}>
                <h2 id={`legal-${group.id}`} className="text-lg font-semibold text-text-primary">{t(`groups.${group.id}`)}</h2>
                <ul className="mt-3 divide-y divide-border border-y border-border">
                  {group.entries
                    .filter((e) => e.path !== '/legal/company' || showCompany)
                    .map((e) => {
                      const updated = updatedFor(e.path);
                      return (
                        <li key={e.path}>
                          <Link to={e.path} className="focus-ring flex min-h-[48px] flex-wrap items-center justify-between gap-x-4 py-3 text-text-primary hover:text-accent">
                            <span dir="ltr" lang="en" className="font-medium">{e.title}</span>
                            {updated && <span className="text-sm text-text-secondary">{t('updated')} <bdi>{updated}</bdi></span>}
                          </Link>
                        </li>
                      );
                    })}
                </ul>
              </section>
            ))}
          </div>

          <p className="mt-12 text-sm text-text-secondary">
            <a className="focus-ring rounded underline underline-offset-2" href="https://vireek.com/">vireek.com</a>
          </p>
        </div>
      </main>
      <Footer />
      <CookieConsent />
    </>
  );
}
