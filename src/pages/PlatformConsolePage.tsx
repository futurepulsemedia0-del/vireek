import type { ReactNode } from 'react';
import { CodeTabs } from '@/components/developers/CodeTabs';
import { CookieConsent } from '@/components/CookieConsent';
import { usePublicStatus } from '@/hooks/usePublicStatus';
import { useSEO } from '@/lib/seo';
import { publicApiBase } from '@/lib/apiRoutes';
import { DEVELOPER_CHANGELOG_RELEASES } from '@/lib/developerChangelog';
import { buildCodeSamples, WEBHOOK_EVENTS } from '../../supabase/functions/api-v1/contract';

/** Root of platform.vireek.com. Links are absolute because most routes live on the public host. */
const SITE = 'https://vireek.com';

const NAV: [string, string][] = [
  ['Developer docs', '/developers/quickstarts'],
  ['API reference', '/developers/api-reference'],
  ['Webhooks', '/developers/webhooks'],
  ['Status', '/status'],
];

const FOOTER: [string, [string, string][]][][] = [
  [
    ['Product', [['Overview', '/platform'], ['Features', '/features'], ['Integrations', '/integrations'], ['Marketplace', '/marketplace'], ['Pricing', '/pricing'], ['Demo', '/demo']]],
    ['Solutions', [['Solutions', '/solutions'], ['Industries', '/industries'], ['Services', '/services'], ['Enterprise', '/enterprise']]],
  ],
  [
    ['Developers', [['Quickstarts', '/developers/quickstarts'], ['API basics', '/developers/api-basics'], ['API reference', '/developers/api-reference'], ['Webhooks', '/developers/webhooks'], ['CLI', '/developers/cli'], ['SDKs', '/sdks'], ['Sandbox', '/sandbox']]],
    ['Platform health', [['Status', '/status'], ['API changelog', '/developers/changelog'], ['Roadmap', '/roadmap'], ['Service level agreement', '/sla']]],
  ],
  [
    ['Resources', [['Help center', '/help'], ['Docs', '/docs'], ['Academy', '/academy'], ['Blog', '/blog'], ['Case studies', '/case-studies'], ['FAQ', '/faq']]],
    ['Partners', [['Partners', '/partners'], ['Affiliate', '/affiliate'], ['Referral', '/referral']]],
  ],
  [
    ['Company', [['About', '/about'], ['Careers', '/careers'], ['Press', '/press'], ['Contact', '/contact']]],
    ['Trust', [['Trust center', '/trust'], ['Security', '/security'], ['Subprocessors', '/subprocessors'], ['Report a vulnerability', '/vulnerability-disclosure']]],
    ['Terms and policies', [['Terms of service', '/terms'], ['Privacy policy', '/privacy'], ['Acceptable use', '/acceptable-use-policy'], ['Data processing', '/dpa'], ['Cookies', '/cookies'], ['Accessibility', '/accessibility']]],
  ],
];

const ring = 'focus-ring rounded-md';
const heading = 'text-balance text-center font-sans text-3xl font-semibold tracking-tight text-text-primary sm:text-4xl';
const section = 'mx-auto max-w-6xl px-6 pt-28';
const solid = `${ring} flex min-h-[52px] items-center justify-center rounded-xl px-6 font-medium transition-opacity hover:opacity-90`;

function Mark() {
  return (
    <span aria-hidden="true" className="grid h-8 w-8 place-items-center rounded-lg bg-accent font-sans text-lg font-bold text-black">V</span>
  );
}

function Out({ to, className = '', children }: { to: string; className?: string; children: ReactNode }) {
  return <a href={`${SITE}${to}`} className={`${ring} ${className}`}>{children}</a>;
}

export function PlatformConsolePage() {
  useSEO({
    title: 'Vireek Platform: API and webhooks for home-service shops',
    description: 'Read calls, leads and jobs over the Vireek REST API and receive webhooks. Quickstarts, API reference and live service status.',
    canonical: 'https://platform.vireek.com/',
  });
  const { loading, summary } = usePublicStatus();
  const base =
    publicApiBase(import.meta.env.VITE_ENABLED_HOSTS as string | undefined) ??
    `${(import.meta.env.VITE_SUPABASE_URL as string | undefined) || 'https://YOUR_PROJECT_REF.supabase.co'}/functions/v1/api-v1`;
  const samples = buildCodeSamples(`${base}/calls?limit=5`);
  const release = DEVELOPER_CHANGELOG_RELEASES[0];
  const status = summary
    ? summary.status === 'operational' ? 'All systems operational' : `Current status: ${summary.status}`
    : loading ? 'Checking service status…' : 'Live status is unavailable right now';

  return (
    <div className="min-h-screen bg-bg-primary font-sans text-text-primary">
      <a href="#main" className="sr-only focus:not-sr-only focus:block focus:p-4">Skip to content</a>
      <header className="sticky top-0 z-40 border-b border-border bg-bg-primary">
        <div className="mx-auto flex min-h-[72px] max-w-6xl items-center justify-between gap-4 px-6">
          <a href="/" className={`${ring} flex items-center gap-3 font-serif text-2xl`}><Mark />Vireek Console</a>
          <nav aria-label="Primary" className="hidden items-center gap-8 text-[15px] lg:flex">
            {NAV.map(([label, to]) => <Out key={to} to={to} className="hover:text-accent">{label}</Out>)}
            <Out to="/contact-sales" className="bg-bg-tertiary px-4 py-2.5">Contact sales</Out>
          </nav>
          <details className="relative lg:hidden">
            <summary className={`${ring} flex min-h-11 cursor-pointer items-center px-3`}>Menu</summary>
            <nav aria-label="Mobile" className="absolute right-0 mt-2 flex w-56 flex-col rounded-xl border border-border bg-bg-secondary p-2 shadow-card">
              {[...NAV, ['Contact sales', '/contact-sales']].map(([label, to]) => <Out key={to} to={to} className="p-3">{label}</Out>)}
            </nav>
          </details>
        </div>
      </header>

      <main id="main">
        <div className="bg-[radial-gradient(rgb(var(--border-default))_1.2px,transparent_1.2px)] bg-[length:30px_30px] px-6 py-20 text-center">
          <h1 className="font-sans text-4xl font-semibold leading-[1.08] tracking-tight sm:text-6xl">Build on the<br />Vireek Platform</h1>
          <p className="mx-auto mt-5 max-w-lg text-lg leading-7 text-text-secondary">Connect your shop’s calls, leads and jobs to the software you already run.</p>
          <div className="mx-auto mt-10 flex max-w-lg flex-col gap-3 rounded-[2rem] border border-border bg-bg-secondary p-8 shadow-card">
            <a href="/login" className={`${solid} bg-text-primary text-bg-primary`}>Sign in to your account</a>
            <a href="/signup" className={`${solid} bg-bg-tertiary`}>Create an account</a>
            <p className="mt-2 text-sm text-text-secondary">Already signed up? <Out to="/dashboard/settings/api-keys" className="underline underline-offset-4">Create a test API key</Out></p>
          </div>
        </div>

        <section aria-labelledby="pc-start" className={section}>
          <h2 id="pc-start" className={heading}>Make your first request</h2>
          <p className="mx-auto mt-4 max-w-xl text-center text-text-secondary">Set a test key as <code>VIREEK_API_KEY</code>. Test keys return synthetic data.</p>
          <div className="mx-auto mt-10 min-w-0 max-w-3xl"><CodeTabs tabs={samples} label="Request examples" /></div>
        </section>

        <section aria-labelledby="pc-events" className={section}>
          <h2 id="pc-events" className={heading}>Events made for service work</h2>
          <ul className="mx-auto mt-10 max-w-3xl divide-y divide-border border-y border-border">
            {WEBHOOK_EVENTS.map((e) => (
              <li key={e.event} className="grid gap-1 py-4 sm:grid-cols-[18rem_1fr]">
                <code className="text-sm">{e.event}{e.stability === 'beta' && <span className="ml-2 font-sans text-xs text-text-secondary">Beta</span>}</code>
                <span className="text-text-secondary">{e.description}</span>
              </li>
            ))}
          </ul>
        </section>

        <section aria-label="Platform status and changes" className={`${section} pb-28`}>
          <div className="grid gap-10 rounded-3xl bg-bg-tertiary p-8 md:grid-cols-2 md:p-12">
            <div>
              <h2 className="font-sans text-xl font-semibold">Service status</h2>
              <p role="status" className="mt-3 text-text-secondary">{status}</p>
              <Out to="/status" className="mt-4 inline-block underline underline-offset-4">Open the status page</Out>
            </div>
            <div>
              <h2 className="font-sans text-xl font-semibold">Latest API changes</h2>
              {release && (
                <ul className="mt-3 space-y-2 text-text-secondary">
                  {release.entries.slice(0, 3).map((e) => <li key={e.title}>{e.title}</li>)}
                </ul>
              )}
              <Out to="/developers/changelog" className="mt-4 inline-block underline underline-offset-4">Read the changelog</Out>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-6xl flex-col gap-12 px-6 py-20 lg:flex-row lg:justify-between">
          <Out to="/" className="flex items-center gap-3 self-start font-serif text-3xl"><Mark />Vireek</Out>
          <div className="grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:w-[46rem] lg:grid-cols-4">
            {FOOTER.map((column, i) => (
              <div key={i} className="space-y-11">
                {column.map(([title, links]) => (
                  <nav key={title} aria-label={title}>
                    <h2 className="mb-2 font-sans text-[13px] font-normal text-text-secondary">{title}</h2>
                    <ul>
                      {links.map(([label, to]) => (
                        <li key={to}><Out to={to} className="inline-block py-1 text-[13.5px] leading-6 underline-offset-4 hover:text-accent hover:underline">{label}</Out></li>
                      ))}
                    </ul>
                  </nav>
                ))}
              </div>
            ))}
          </div>
        </div>
        <div className="mx-auto flex max-w-6xl flex-wrap justify-between gap-4 border-t border-border px-6 py-8 text-[13px] text-text-secondary">
          <span>© {new Date().getFullYear()} Vireek</span>
          <span className="flex gap-6"><Out to="/sitemap">Sitemap</Out><Out to="/legal">Legal</Out><Out to="/impressum">Impressum</Out></span>
        </div>
      </footer>
      <CookieConsent />
    </div>
  );
}
