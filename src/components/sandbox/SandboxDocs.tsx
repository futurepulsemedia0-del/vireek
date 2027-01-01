import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Check, Copy } from 'lucide-react';
import { BackButton } from '@/components/ui/BackButton';
import { useAuth } from '@/contexts/AuthContext';
import { API_BASE, SANDBOX_ENDPOINTS } from '@/lib/sandbox';
import { ApiPlayground } from '@/components/sandbox/ApiPlayground';
import { SyntheticEventsPanel } from '@/components/sandbox/SyntheticEventsPanel';

const SECTIONS = [
  ['how-it-works', 'How it works'],
  ['quickstart', 'Quickstart'],
  ['playground', 'API playground and events'],
  ['endpoints', 'Endpoints and scopes'],
  ['troubleshooting', 'Troubleshooting'],
  ['see-also', 'See also'],
] as const;

const SAMPLES = {
  cURL: `curl "${API_BASE}/calls?limit=5" \\\n  -H "Authorization: Bearer $VIREEK_API_KEY"`,
  JavaScript: `const res = await fetch("${API_BASE}/calls?limit=5", {\n  headers: { Authorization: \`Bearer \${process.env.VIREEK_API_KEY}\` },\n});\nif (!res.ok) throw new Error(\`Request failed: \${res.status}\`);\nconsole.log(await res.json());`,
  Python: `import os\nimport requests\n\nres = requests.get(\n    "${API_BASE}/calls",\n    params={"limit": 5},\n    headers={"Authorization": f"Bearer {os.environ['VIREEK_API_KEY']}"},\n    timeout=10,\n)\nres.raise_for_status()\nprint(res.json())`,
};
type Lang = keyof typeof SAMPLES;

const LINKS = [
  ['/developers/api-reference', 'API reference', 'Every endpoint and field'],
  ['/developers/webhooks', 'Webhooks', 'Receive events from Vireek'],
  ['/developers/cli', 'CLI', 'Work from your terminal'],
  ['/sdks', 'SDKs', 'Client libraries and quickstarts'],
] as const;

const FAQ = [
  ['My key is rejected on one endpoint', 'Check that the key has the scope listed for that endpoint.'],
  ['I see real account data', 'You are using a live key. Use a vrk_test_ key on the sandbox host for synthetic responses.'],
  ['No webhook arrived', 'Sample events are not sent for you. Copy a payload and post it to your receiver.'],
] as const;

function CodeTabs() {
  const [lang, setLang] = useState<Lang>('cURL');
  const [status, setStatus] = useState('Copy');
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(SAMPLES[lang]);
      setStatus('Copied');
    } catch {
      setStatus('Copy failed');
    }
    window.setTimeout(() => setStatus('Copy'), 1500);
  };
  return (
    <div className="mt-5 overflow-hidden rounded-lg border border-border">
      <div className="flex items-center gap-1 border-b border-border px-2 py-1.5 text-[13px]">
        {(Object.keys(SAMPLES) as Lang[]).map((l) => (
          <button key={l} type="button" aria-pressed={l === lang} onClick={() => setLang(l)}
            className={`focus-ring rounded-md px-3 py-1 ${l === lang ? 'bg-bg-tertiary font-semibold text-text-primary' : 'text-text-secondary'}`}>
            {l}
          </button>
        ))}
        <button type="button" onClick={copy} aria-live="polite" className="focus-ring ml-auto inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-text-secondary hover:text-text-primary">
          {status === 'Copied' ? <Check size={14} /> : <Copy size={14} />}
          {status}
        </button>
      </div>
      <pre className="overflow-x-auto bg-bg-secondary p-4 font-mono text-[13px] leading-7 text-text-primary"><code>{SAMPLES[lang]}</code></pre>
    </div>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="mt-12 scroll-mt-28 border-t border-border pt-8">
      <h2 className="mb-3 text-2xl font-semibold tracking-tight text-text-primary">{title}</h2>
      {children}
    </section>
  );
}

function NavList({ active, label }: { active: string; label: string }) {
  return (
    <nav aria-label={label}>
      <p className="mb-2 px-2 text-sm font-semibold text-text-primary">{label}</p>
      {SECTIONS.map(([id, title]) => (
        <a key={id} href={`#${id}`} aria-current={active === id ? 'location' : undefined}
          className={`focus-ring block rounded-md px-2 py-1.5 text-sm ${active === id ? 'bg-bg-tertiary font-semibold text-text-primary' : 'text-text-secondary hover:text-text-primary'}`}>
          {title}
        </a>
      ))}
    </nav>
  );
}

function useActiveSection() {
  const [active, setActive] = useState<string>(SECTIONS[0][0]);
  useEffect(() => {
    const onScroll = () => {
      let current: string = SECTIONS[0][0];
      for (const [id] of SECTIONS) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top < 160) current = id;
      }
      setActive(current);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  return active;
}

export function SandboxDocs({ testOnly }: { testOnly: boolean }) {
  const { session } = useAuth();
  const active = useActiveSection();
  return (
    <div className="mx-auto grid max-w-[1440px] px-5 lg:grid-cols-[230px_minmax(0,1fr)] xl:grid-cols-[230px_minmax(0,1fr)_220px]">
      <aside className="sticky top-24 hidden max-h-[calc(100vh-6rem)] self-start overflow-y-auto border-r border-border py-8 pr-4 lg:block">
        <NavList active={active} label="Sandbox" />
      </aside>

      <article className="mx-auto w-full min-w-0 max-w-3xl py-8 text-[15.5px] leading-7 text-text-secondary lg:px-10">
        <div className="mb-6"><BackButton /></div>
        <nav aria-label="Breadcrumb" className="text-sm">
          <Link to="/developers" className="focus-ring hover:text-text-primary">Developers</Link> / Sandbox
        </nav>
        <h1 className="mt-4 text-balance text-4xl font-semibold tracking-tight text-text-primary">
          Test your integration before it goes live
        </h1>
        <p className="mt-4 text-lg leading-8">
          Call the Vireek API with your own key and build your webhook receiver against sample call, lead and job events.
        </p>
        <div className="mt-6 flex flex-wrap gap-3 text-sm font-semibold">
          {session ? (
            <a href="#playground" className="focus-ring rounded-lg bg-text-primary px-4 py-2 text-bg-primary">Open playground</a>
          ) : (
            <Link to="/login" className="focus-ring rounded-lg bg-text-primary px-4 py-2 text-bg-primary">Sign in to use your keys</Link>
          )}
          <Link to="/developers" className="focus-ring rounded-lg border border-border px-4 py-2 text-text-primary">API docs</Link>
        </div>

        <Section id="how-it-works" title="How it works">
          <ol className="grid gap-px overflow-hidden rounded-lg border border-border bg-border text-sm sm:grid-cols-4">
            {[['Your code', 'Server or script'], ['API key', 'Test or live, scoped'], ['api-v1', 'Read-only GET'], ['JSON', 'Calls, leads, jobs']].map(([t, d]) => (
              <li key={t} className="bg-bg-secondary p-3"><strong className="block text-text-primary">{t}</strong>{d}</li>
            ))}
          </ol>
          <p className="mt-4">
            {testOnly
              ? 'On this host, send requests with a test key (vrk_test_). Responses are synthetic and your account records are never read.'
              : 'The playground calls the live API with your key, so a live key returns your account’s real data.'}
          </p>
        </Section>

        <div className="mt-8 grid gap-5 text-sm sm:grid-cols-3">
          <div><h3 className="font-semibold text-text-primary">Live API playground</h3><p className="mt-1">{testOnly ? 'Send requests with a test key (vrk_test_). Responses are synthetic; your account records are never read.' : 'Hit real endpoints with your own key and see status, latency, and JSON in one place. Copy as cURL when you’re ready to wire it up.'}</p></div>
          <div><h3 className="font-semibold text-text-primary">Synthetic event payloads</h3><p className="mt-1">Copy production-shaped call, lead, and job events for your webhook tests. Nothing is written to your account from this page.</p></div>
          <div><h3 className="font-semibold text-text-primary">Scoped keys only</h3><p className="mt-1">Keys are limited by the scopes you grant (calls:read, leads:read, jobs:read). Revoke or rotate anytime from API Keys.</p></div>
        </div>

        <Section id="quickstart" title="Quickstart">
          <ol className="list-decimal space-y-2 pl-5">
            <li>Create a key in <Link to="/dashboard/settings/api-keys" className="text-accent hover:underline">API keys</Link> (owner only) and grant only the scopes you need.</li>
            <li>Store it as <code className="font-mono text-text-primary">VIREEK_API_KEY</code> on your server. Never ship it in browser code.</li>
            <li>Send your first request.</li>
          </ol>
          <CodeTabs />
        </Section>

        <Section id="playground" title="API playground and events">
          <p className="mb-5">
            {testOnly ? 'Requests are logged and count toward the key’s limits. ' : 'Requests go to the same API your production code will call. '}
            Nothing is written to your account by the sample events.
          </p>
          <div className="space-y-8">
            <ApiPlayground testOnly={testOnly} />
            <SyntheticEventsPanel />
          </div>
        </Section>

        <Section id="endpoints" title="Endpoints and scopes">
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-left text-sm">
              <thead className="bg-bg-secondary text-text-primary">
                <tr>{['Endpoint', 'Scope', 'Description'].map((h) => <th key={h} scope="col" className="px-4 py-2.5">{h}</th>)}</tr>
              </thead>
              <tbody>
                {SANDBOX_ENDPOINTS.map((e) => (
                  <tr key={e.id} className="border-t border-border">
                    <td className="whitespace-nowrap px-4 py-2.5 font-mono text-text-primary">{e.method} {e.path}</td>
                    <td className="px-4 py-2.5 font-mono">{e.scope}</td>
                    <td className="px-4 py-2.5">{e.description}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-4">You can rotate or revoke a key at any time. Keys are never stored in plain text.</p>
        </Section>

        <Section id="troubleshooting" title="Troubleshooting">
          {FAQ.map(([q, a]) => (
            <details key={q} className="border-b border-border py-3">
              <summary className="focus-ring cursor-pointer font-medium text-text-primary">{q}</summary>
              <p className="mt-2">{a}</p>
            </details>
          ))}
        </Section>

        <Section id="see-also" title="See also">
          <div className="grid gap-x-6 sm:grid-cols-2">
            {LINKS.map(([to, title, body]) => (
              <Link key={to} to={to} className="focus-ring border-b border-border py-3 hover:text-text-primary">
                <strong className="block text-text-primary">{title}</strong>
                <span className="text-sm">{body}</span>
              </Link>
            ))}
          </div>
        </Section>
      </article>

      <aside className="sticky top-24 hidden self-start py-8 xl:block">
        <NavList active={active} label="On this page" />
      </aside>
    </div>
  );
}
