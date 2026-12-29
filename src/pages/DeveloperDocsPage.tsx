import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Header } from '@/components/Header';
import { Footer } from '@/components/Footer';
import { Button } from '@/components/ui/Button';
import { CookieConsent } from '@/components/CookieConsent';
import { useSEO } from '@/lib/seo';
import { publicApiBase } from '@/lib/apiRoutes';
import { WebhookCatalog } from '@/components/developers/WebhookCatalog';
import { DocsFeedback, DocsHeaderBar, DocsPager } from '@/components/developers/DocsChrome';

const API_BASE_URL =
  publicApiBase(import.meta.env.VITE_ENABLED_HOSTS as string | undefined) ??
  'https://<your-project-ref>.supabase.co/functions/v1/api-v1';

const ENDPOINTS: {
  method: string; path: string; scope: string; description: string;
}[] = [
  { method: 'GET', path: '/calls', scope: 'calls:read', description: 'List recent calls (recordings, transcripts, summaries, sentiment).' },
  { method: 'GET', path: '/calls/:id', scope: 'calls:read', description: 'Fetch a single call by ID.' },
  { method: 'GET', path: '/leads', scope: 'leads:read', description: 'List leads captured from calls.' },
  { method: 'GET', path: '/leads/:id', scope: 'leads:read', description: 'Fetch a single lead by ID.' },
  { method: 'GET', path: '/jobs', scope: 'jobs:read', description: 'List booked/scheduled jobs.' },
  { method: 'GET', path: '/jobs/:id', scope: 'jobs:read', description: 'Fetch a single job by ID.' },
];

const QUERY_PARAMS = [
  { name: 'limit', type: 'integer', description: 'Max rows to return (1–100). Defaults to 25.' },
  { name: 'before', type: 'ISO 8601 timestamp', description: 'Return rows created before this timestamp, for pagination.' },
];


const CODE_CURL = `curl "${'{base_url}'}/calls?limit=5" \\
  -H "Authorization: Bearer vrk_live_..."`;

const CODE_JS = `const res = await fetch('${'{base_url}'}/calls?limit=5', {
  headers: { Authorization: 'Bearer vrk_live_...' },
});
const { data } = await res.json();`;

const CODE_PY = `import requests

res = requests.get(
    "${'{base_url}'}/calls",
    params={"limit": 5},
    headers={"Authorization": "Bearer vrk_live_..."},
)
data = res.json()["data"]`;

const SAMPLE_REQUEST = `GET /calls?limit=5 HTTP/1.1
Host: <your-project-ref>.supabase.co
Authorization: Bearer vrk_live_...
`;

const SAMPLE_RESPONSE = `{
  "data": [
    {
      "id": "3f8a1c9e-...",
      "caller_name": "Jordan Reyes",
      "caller_phone": "+15551234567",
      "summary": "No AC — unit blowing warm air",
      "is_emergency": false,
      "status": "booked",
      "duration_seconds": 174,
      "created_at": "2026-09-14T18:22:03Z"
    }
  ],
  "has_more": false,
  "next_before": null
}`;

const CAPABILITIES = [
  {
    title: 'Calls API',
    body: 'Pull call recordings, transcripts, and structured summaries for every call Vireek answers.',
  },
  {
    title: 'Leads & Jobs API',
    body: 'Read and sync lead and job records programmatically — useful for connecting Vireek to a custom CRM or internal tool.',
  },
  {
    title: 'Webhooks',
    body: 'Get notified in real time when a call ends, a lead is captured, or an appointment is booked, instead of polling.',
  },
  {
    title: 'Custom Integrations',
    body: 'Build a private integration between Vireek and internal systems that our standard integrations do not cover.',
  },
];

const ACCESS_STEPS = [
  {
    title: 'Generate a Key',
    body: 'Head to Settings → API Keys, name your key, and pick the scopes you need.',
  },
  {
    title: 'Make a Request',
    body: 'Call any endpoint below with your key in the Authorization header. That\u2019s it.',
  },
  {
    title: 'Add Webhooks',
    body: 'Set a URL under Integrations to get pushed events instead of polling.',
  },
];

function SEO() {
  useSEO({
    title: 'Vireek Developer Docs — REST API, Webhooks & SDKs',
    description: 'Build on Vireek: REST API reference, API keys and scopes, webhooks, and SDK examples.',
    canonical: 'https://vireek.com/docs',
  });
  return null;
}

const NAV = [
  ['capabilities', 'What you can build'], ['authentication', 'Authentication'], ['endpoints', 'Endpoints'],
  ['webhooks', 'Webhooks'], ['example', 'Example'], ['access', 'API access'], ['ecosystem', 'Beyond the API'],
];
const SAMPLES = [
  { label: 'cURL', code: CODE_CURL }, { label: 'JavaScript', code: CODE_JS }, { label: 'Python', code: CODE_PY },
];
const ECOSYSTEM = [
  { href: '/marketplace', title: 'Marketplace', body: 'Browse apps built on Vireek, or list your own.' },
  { href: '/sdks', title: 'SDKs', body: 'Official Node.js and Python client libraries.' },
  { href: '/sandbox', title: 'Sandbox', body: 'Test against synthetic calls before going live.' },
  { href: '/developers/changelog', title: 'Developer Changelog', body: 'Track every API, SDK, and webhook change.' },
];

/** Code with a copy button; several samples become language tabs. */
function CodeBlock({ samples }: { samples: { label: string; code: string }[] }) {
  const [index, setIndex] = useState(0);
  const [status, setStatus] = useState('Copy');
  const { code } = samples[index];
  const copy = () => {
    navigator.clipboard.writeText(code).then(() => setStatus('Copied'), () => setStatus('Copy failed'));
  };
  return (
    <div className="mt-6 overflow-hidden rounded-xl border border-border bg-bg-secondary">
      <div className="flex items-center justify-between gap-2 border-b border-border px-3">
        <div className="flex gap-1">
          {samples.map((s, i) => (
            <button
              key={s.label} type="button" aria-pressed={i === index}
              onClick={() => { setIndex(i); setStatus('Copy'); }}
              className={`focus-ring min-h-11 px-3 text-sm font-semibold ${i === index ? 'text-accent' : 'text-text-secondary'}`}
            >
              {s.label}
            </button>
          ))}
        </div>
        <button type="button" onClick={copy} className="focus-ring min-h-11 px-3 text-sm text-text-secondary">
          <span aria-live="polite">{status}</span>
        </button>
      </div>
      <pre dir="ltr" tabIndex={0} className="overflow-x-auto p-4 font-mono text-sm leading-6 text-text-primary">
        <code>{code}</code>
      </pre>
    </div>
  );
}

function Block({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-28 border-t border-border py-12">
      <h2 id={`${id}-title`} className="font-display text-3xl tracking-tight text-text-primary">{title}</h2>
      {children}
    </section>
  );
}

function Endpoints() {
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const found = ENDPOINTS.filter((e) => `${e.method} ${e.path} ${e.scope} ${e.description}`.toLowerCase().includes(q));
  return (
    <Block id="endpoints" title="Endpoints">
      <label htmlFor="endpoint-filter" className="mt-5 block text-sm text-text-secondary">Filter endpoints</label>
      <input
        id="endpoint-filter" type="search" value={query} onChange={(e) => setQuery(e.target.value)}
        className="focus-ring mt-2 min-h-11 w-full rounded-lg border border-border bg-bg-secondary px-4 text-text-primary"
      />
      <ul className="mt-4">
        {found.map((e) => (
          <li key={e.path} className="border-b border-border py-4">
            <code dir="ltr" className="font-mono text-text-primary"><strong className="mr-3 text-accent">{e.method}</strong>{e.path}</code>
            <p className="mt-1 text-text-secondary">{e.description} Scope: <code className="font-mono text-sm">{e.scope}</code></p>
          </li>
        ))}
      </ul>
      {!found.length && <p className="mt-4 text-text-secondary">No endpoint matches. Try “calls”, “leads” or “jobs”.</p>}
      <h3 className="mt-8 font-display text-xl text-text-primary">Query parameters (list endpoints)</h3>
      <dl className="mt-3">
        {QUERY_PARAMS.map((p) => (
          <div key={p.name} className="py-2">
            <dt className="font-mono text-sm text-text-primary">{p.name} <span className="text-text-secondary">({p.type})</span></dt>
            <dd className="text-text-secondary">{p.description}</dd>
          </div>
        ))}
      </dl>
    </Block>
  );
}

export function DeveloperDocsPage() {
  return (
    <>
      <SEO />
      <Header />
      <main className="min-h-screen bg-bg-primary pt-24">
        <DocsHeaderBar sourceFile="src/pages/DeveloperDocsPage.tsx" />
        <div className="mx-auto grid max-w-6xl gap-10 px-6 py-10 lg:grid-cols-4">
          <nav aria-label="On this page" className="lg:sticky lg:top-28 lg:self-start">
            <ul className="flex flex-wrap gap-x-4 lg:flex-col">
              {NAV.map(([id, label]) => (
                <li key={id}><a href={`#${id}`} className="focus-ring block py-2 text-sm text-text-secondary hover:text-accent">{label}</a></li>
              ))}
            </ul>
          </nav>

          <div className="min-w-0 lg:col-span-3">
            <header className="pb-12">
              <h1 className="font-display text-4xl tracking-tight text-text-primary md:text-6xl">Build on top of Vireek</h1>
              <p className="mt-5 max-w-2xl text-lg leading-8 text-text-secondary">
                Generate your own scoped API key from Settings, read calls, leads and jobs programmatically, and receive real-time webhooks.
              </p>
              <Link to="/dashboard/settings/api-keys" className="mt-6 inline-block">
                <Button variant="primary" size="lg">Generate an API Key</Button>
              </Link>
              <CodeBlock samples={SAMPLES} />
            </header>

            <Block id="capabilities" title="What you can build">
              <dl className="mt-6 grid gap-6 md:grid-cols-2">
                {CAPABILITIES.map((c) => (
                  <div key={c.title}>
                    <dt className="font-display text-xl text-text-primary">{c.title}</dt>
                    <dd className="mt-2 leading-7 text-text-secondary">{c.body}</dd>
                  </div>
                ))}
              </dl>
            </Block>

            <Block id="authentication" title="Authentication">
              <p className="mt-4 leading-7 text-text-secondary">
                Every request needs an <code className="font-mono text-sm">Authorization: Bearer &lt;api_key&gt;</code> header.
                Generate a key from <Link to="/dashboard/settings/api-keys" className="text-accent underline">Settings → API Keys</Link>.
                Each key is scoped to specific resources and can be rotated or revoked anytime.
              </p>
              <p className="mt-5 text-sm text-text-secondary">Base URL</p>
              <code dir="ltr" className="block overflow-x-auto font-mono text-sm text-text-primary">{API_BASE_URL}</code>
            </Block>

            <Endpoints />

            <Block id="webhooks" title="Webhooks">
              <p className="my-4 leading-7 text-text-secondary">
                Add one or more signed endpoints under Dashboard → Event Bus and choose the events each one receives.
                Every delivery is logged in your dashboard.
              </p>
              <WebhookCatalog />
              <p role="note" className="mt-6 rounded-lg border border-border bg-bg-tertiary p-4 text-sm leading-6 text-text-primary">
                The single webhook URL under Dashboard → Integrations (call.created, lead.created and job.created only) is
                not signed. Treat its payloads as informational and re-fetch via the API for anything security-sensitive,
                or move to an Event Bus endpoint to get signed deliveries.
              </p>
            </Block>

            <Block id="example" title="What a request looks like">
              <p className="mt-4 leading-7 text-text-secondary">
                This is a representative example, not a live public endpoint. Exact routes, fields, and authentication
                are confirmed with you during onboarding.
              </p>
              <CodeBlock samples={[{ label: 'Request', code: SAMPLE_REQUEST }]} />
              <CodeBlock samples={[{ label: 'Response', code: SAMPLE_RESPONSE }]} />
            </Block>

            <Block id="access" title="How API access works">
              <p className="mt-4 leading-7 text-text-secondary">
                API and webhook access is included with Business and Enterprise plans. Generate, rotate, and revoke your own keys.
              </p>
              <ol className="mt-6 list-decimal space-y-4 pl-5 text-text-primary">
                {ACCESS_STEPS.map((step) => (
                  <li key={step.title}><strong>{step.title}.</strong> <span className="text-text-secondary">{step.body}</span></li>
                ))}
              </ol>
              <p className="mt-6 text-sm text-text-secondary">
                Every API key is scoped to a single account and can be revoked instantly. We do not offer unscoped or account-wide keys.
              </p>
            </Block>

            <Block id="ecosystem" title="Beyond the raw API">
              <ul className="mt-4">
                {ECOSYSTEM.map((item) => (
                  <li key={item.href} className="border-b border-border py-4">
                    <Link to={item.href} className="focus-ring font-display text-xl text-accent underline">{item.title}</Link>
                    <p className="mt-1 text-text-secondary">{item.body}</p>
                  </li>
                ))}
              </ul>
            </Block>
          </div>
        </div>
        <DocsPager />
        <DocsFeedback page="/docs" />
      </main>
      <Footer />
      <CookieConsent />
    </>
  );
}
