import { Link } from 'react-router-dom';
import { Header } from '@/components/Header';
import { Footer } from '@/components/Footer';
import { CookieConsent } from '@/components/CookieConsent';
import { DocsHeaderBar } from '@/components/developers/DocsChrome';
import { usePublicStatus } from '@/hooks/usePublicStatus';
import { useSEO } from '@/lib/seo';
import { DEVELOPER_CHANGELOG_RELEASES } from '@/lib/developerChangelog';
import { buildCodeSamples } from '../../supabase/functions/api-v1/contract';
import { publicApiBase } from '@/lib/apiRoutes';
import type { ComponentStatus } from '@/lib/publicStatus';

const STATUS: Record<ComponentStatus, { label: string; dot: string }> = {
  operational: { label: 'Operational', dot: 'bg-success' },
  degraded: { label: 'Degraded', dot: 'bg-warning' },
  outage: { label: 'Outage', dot: 'bg-danger' },
  maintenance: { label: 'Maintenance', dot: 'bg-accent' },
};

const linkClass = 'focus-ring rounded font-semibold text-accent underline-offset-4 hover:underline';
const sectionClass = 'grid gap-4 border-t border-border py-10 md:grid-cols-[14rem_minmax(0,1fr)]';
const headingClass = 'text-xl font-bold text-text-primary';

function StatusSummary() {
  const { loading, error, summary } = usePublicStatus();
  if (!summary) {
    return (
      <p role="status" className="text-text-secondary">
        {loading ? 'Checking service status…' : 'Live status is unavailable right now.'}
      </p>
    );
  }
  return (
    <div role="status">
      <p className="flex items-center gap-2 font-semibold text-text-primary">
        <span
          aria-hidden="true"
          className={`h-2.5 w-2.5 rounded-full ${STATUS[summary.status].dot}`}
        />
        Overall: {STATUS[summary.status].label}
      </p>
      <ul className="mt-3 space-y-1 text-sm text-text-secondary">
        {summary.components.map((c) => (
          <li key={c.id} className="flex justify-between gap-4">
            <span>{c.name}</span>
            <span>{STATUS[c.status].label}</span>
          </li>
        ))}
      </ul>
      {error && (
        <p className="mt-2 text-xs text-text-secondary">
          Refresh failed. Showing the last result we received.
        </p>
      )}
    </div>
  );
}

export function DevelopersPage() {
  useSEO({
    title: 'Developers: API, SDK, Quickstarts and Status | Vireek',
    description:
      'Build on Vireek: REST API reference, TypeScript SDK (Beta), quickstarts, live service status and the developer changelog.',
    canonical: 'https://vireek.com/developers',
  });

  const base =
    (import.meta.env.VITE_SUPABASE_URL as string | undefined) ||
    'https://YOUR_PROJECT_REF.supabase.co';
  const curl = buildCodeSamples(`${publicApiBase(import.meta.env.VITE_ENABLED_HOSTS as string | undefined) ?? `${base}/functions/v1/api-v1`}/calls?limit=5`)[0].source;
  const latest = DEVELOPER_CHANGELOG_RELEASES[0];

  return (
    <>
      <Header />
      <main className="min-h-screen bg-bg-primary pt-24">
        <DocsHeaderBar sourceFile="src/pages/DevelopersPage.tsx" />
        <div className="mx-auto max-w-4xl px-6 pb-20">
          <header className="py-14">
            <h1 className="text-balance text-4xl font-extrabold tracking-tight text-text-primary sm:text-5xl">
              Build on Vireek
            </h1>
            <p className="mt-4 max-w-xl text-lg leading-8 text-text-secondary">
              Read your calls, leads and jobs over the REST API, and receive webhooks when things
              happen.
            </p>
          </header>

          <section aria-labelledby="dev-quickstart" className={sectionClass}>
            <h2 id="dev-quickstart" className={headingClass}>
              Quickstart
            </h2>
            <div className="min-w-0">
              <p className="text-text-secondary">
                <Link to="/dashboard/settings/api-keys" className={linkClass}>
                  Create a test key
                </Link>
                , set it as <code>VIREEK_API_KEY</code>, then run this. Test keys return synthetic
                data.
              </p>
              <pre
                tabIndex={0}
                className="focus-ring mt-4 overflow-x-auto rounded-xl border border-border bg-bg-secondary p-4 text-sm text-text-primary"
              >
                <code>{curl}</code>
              </pre>
              <p className="mt-3">
                <Link to="/developers/quickstarts" className={linkClass}>
                  All quickstarts
                </Link>
              </p>
            </div>
          </section>

          <section aria-labelledby="dev-api" className={sectionClass}>
            <h2 id="dev-api" className={headingClass}>
              API
            </h2>
            <ul className="space-y-3 text-text-secondary">
              <li>
                <Link to="/developers/api-basics" className={linkClass}>
                  API basics
                </Link>
                : authentication, errors, rate limits and versioning.
              </li>
              <li>
                <Link to="/developers/api-reference" className={linkClass}>
                  API reference
                </Link>
                : endpoints, errors, rate limits and a playground.
              </li>
              <li>
                <Link to="/developers/webhooks" className={linkClass}>
                  Webhooks
                </Link>
                : events, signatures and retries.
              </li>
              <li>
                <Link to="/sandbox" className={linkClass}>
                  Sandbox
                </Link>
                : test with synthetic payloads.
              </li>
            </ul>
          </section>

          <section aria-labelledby="dev-sdk" className={sectionClass}>
            <h2 id="dev-sdk" className={headingClass}>
              SDK and tools
            </h2>
            <div className="space-y-3 text-text-secondary">
              <p>
                A typed TypeScript client, generated from the API contract, is in Beta and not yet
                published to npm.
              </p>
              <p>
                <Link to="/developers/cli" className={linkClass}>
                  Command-line interface
                </Link>
              </p>
              <p>
                <Link to="/developers/api-reference#downloads" className={linkClass}>
                  Get the SDK, Postman and Insomnia files
                </Link>
              </p>
            </div>
          </section>

          <section aria-labelledby="dev-status" className={sectionClass}>
            <h2 id="dev-status" className={headingClass}>
              Service status
            </h2>
            <div>
              <StatusSummary />
              <p className="mt-3">
                <Link to="/status" className={linkClass}>
                  Status history and incidents
                </Link>
              </p>
            </div>
          </section>

          <section aria-labelledby="dev-changes" className={sectionClass}>
            <h2 id="dev-changes" className={headingClass}>
              Recent changes
            </h2>
            <div>
              {latest ? (
                <>
                  <p className="text-sm text-text-secondary">{latest.date}</p>
                  <ul className="mt-2 space-y-2 text-text-primary">
                    {latest.entries.slice(0, 3).map((e) => (
                      <li key={e.title}>
                        {e.type === 'breaking' && (
                          <strong className="text-danger">Breaking: </strong>
                        )}
                        {e.title}
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                <p className="text-text-secondary">No releases yet.</p>
              )}
              <p className="mt-3">
                <Link to="/developers/changelog" className={linkClass}>
                  Full developer changelog
                </Link>
              </p>
            </div>
          </section>
        </div>
      </main>
      <Footer />
      <CookieConsent />
    </>
  );
}
