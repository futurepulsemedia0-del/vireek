import { Link } from 'react-router-dom';
import { Header } from '@/components/Header';
import { Footer } from '@/components/Footer';
import { CookieConsent } from '@/components/CookieConsent';
import { DocsHeaderBar, DocsLayout, DocsPager } from '@/components/developers/DocsChrome';
import { ErrorCatalog } from '@/components/developers/ErrorCatalog';
import { ApiPolicies } from '@/components/developers/ApiPolicies';
import { useSEO } from '@/lib/seo';
import { listOperations } from '../../supabase/functions/api-v1/contract';

const TOC = [
  { id: 'authentication', label: 'Authentication' },
  { id: 'errors', label: 'Errors and rate limits' },
  { id: 'versioning', label: 'Versioning and deprecation' },
];
const scopes = [...new Set(listOperations().map((op) => op.scope))].sort();
const h2 = 'mb-4 text-2xl font-bold text-text-primary';
const linkClass = 'focus-ring rounded font-semibold text-accent underline-offset-4 hover:underline';

export function ApiBasicsPage() {
  useSEO({
    title: 'API Basics: Authentication, Errors, Rate Limits, Versioning | Vireek',
    description:
      'How to authenticate with the Vireek API, handle errors and rate limits, and plan for version changes.',
    canonical: 'https://vireek.com/developers/api-basics',
  });

  return (
    <>
      <Header />
      <main className="min-h-screen bg-bg-primary pt-24">
        <DocsHeaderBar sourceFile="src/pages/ApiBasicsPage.tsx" />
        <DocsLayout toc={TOC}>
          <article className="mx-auto max-w-4xl space-y-12 px-6 py-10">
            <h1 className="text-4xl font-extrabold tracking-tight text-text-primary">API basics</h1>

            <section id="authentication" className="scroll-mt-28 space-y-3 text-text-secondary">
              <h2 className={h2}>Authentication</h2>
              <p>
                Send your key on every request as <code>Authorization: Bearer YOUR_KEY</code>. Keep
                it on your server, never in browser or mobile code.
              </p>
              <p>
                Keys starting with <code>vrk_test_</code> return synthetic data and never touch your
                account. You can restrict a key to an IP allowlist (Beta).
              </p>
              <p>
                Each key only does what its scopes allow:{' '}
                {scopes.map((s) => (
                  <code key={s} className="mr-2 text-text-primary">
                    {s}
                  </code>
                ))}
              </p>
              <p>
                <Link to="/dashboard/settings/api-keys" className={linkClass}>
                  Manage API keys
                </Link>
              </p>
            </section>

            <section id="errors" className="scroll-mt-28">
              <h2 className={h2}>Errors and rate limits</h2>
              <ErrorCatalog />
            </section>

            <section id="versioning" className="scroll-mt-28">
              <h2 className={h2}>Versioning and deprecation</h2>
              <ApiPolicies />
            </section>
          </article>
          <DocsPager />
        </DocsLayout>
      </main>
      <Footer />
      <CookieConsent />
    </>
  );
}
