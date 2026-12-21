import { Header } from '@/components/Header';
import { Footer } from '@/components/Footer';
import { DocsHeaderBar, DocsLayout, DocsPager } from '@/components/developers/DocsChrome';
import { useSEO } from '@/lib/seo';

const SECTIONS = [
  {
    id: 'auth',
    label: 'Sign in',
    text: 'Create a key with the calls:read, leads:read and jobs:read scopes. In CI, set VIREEK_API_URL and VIREEK_API_KEY.',
    code: 'vireek auth login\nvireek auth status --verify',
  },
  {
    id: 'read',
    label: 'Read and export data',
    text: 'Exports retry on rate limits, and an interrupted export never leaves a partial file under the final name.',
    code: 'vireek calls list --limit 10\nvireek jobs get <id>\nvireek export calls --since 30d -o calls.csv',
  },
  {
    id: 'webhooks',
    label: 'Test webhooks',
    text: 'Run a local receiver that verifies every delivery, then send it a test event.',
    code: 'vireek webhooks listen --port 4242\nvireek webhooks trigger job.completed --url http://localhost:4242/hook',
  },
];

export function DeveloperCliPage() {
  useSEO({
    title: 'Vireek CLI: Export Data and Test Webhooks',
    description:
      'Command-line access to the Vireek API: browse data, export it and test webhooks locally.',
    canonical: 'https://vireek.com/developers/cli',
  });

  return (
    <>
      <Header />
      <main className="min-h-screen bg-bg-primary pt-24">
        <DocsHeaderBar sourceFile="src/pages/DeveloperCliPage.tsx" />
        <DocsLayout toc={SECTIONS}>
          <article className="mx-auto max-w-4xl space-y-10 px-6 py-10">
            <header>
              <h1 className="text-4xl font-extrabold text-text-primary">Vireek CLI</h1>
              <p className="mt-4 text-text-secondary">
                Requires Node.js 20.3 or later. The CLI is not yet published to npm; email{' '}
                <a href="mailto:ali@vireek.com" className="underline">
                  ali@vireek.com
                </a>{' '}
                to ask for access.
              </p>
            </header>
            {SECTIONS.map((s) => (
              <section key={s.id} id={s.id} className="scroll-mt-28">
                <h2 className="text-2xl font-bold text-text-primary">{s.label}</h2>
                <p className="mt-2 text-text-secondary">{s.text}</p>
                <pre
                  tabIndex={0}
                  className="focus-ring mt-3 overflow-x-auto rounded-xl border border-border bg-bg-secondary p-4 text-sm text-text-primary"
                >
                  <code>{s.code}</code>
                </pre>
              </section>
            ))}
          </article>
          <DocsPager />
        </DocsLayout>
      </main>
      <Footer />
    </>
  );
}
