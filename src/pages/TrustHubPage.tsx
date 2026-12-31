import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Bell, FileText, Link as LinkIcon, Lock, Search } from 'lucide-react';
import { Header } from '@/components/Header';
import { Footer } from '@/components/Footer';
import { CookieConsent } from '@/components/CookieConsent';
import { TrustClaimsSection } from '@/components/compliance/TrustClaimsSection';
import { ClaimsExpiryBanner } from '@/components/trust/ClaimsExpiryBanner';
import { StatusBadge } from '@/components/trust/ClaimBadge';
import { GatedPillar } from '@/components/trust/GatedClaim';
import { DeepContent } from '@/components/marketing/DeepContent';
import { TRUST_DEEP } from '@/lib/deepContent/securityDeep';
import { useSEO } from '@/lib/seo';
import { getClaim } from '@/lib/trust/claims';
import { hubStatus } from '@/lib/trust/hubStatus';
import { SUBPROCESSOR_CATEGORIES, SUBPROCESSORS_LAST_UPDATED } from '@/lib/subprocessors';

const SECTIONS = [['compliance', 'Compliance'], ['controls', 'Controls'], ['documents', 'Documents'], ['flow', 'Data flow'], ['subprocessors', 'Sub-processors']] as const;

const COMPLIANCE = [
  // claim-ok: row label only, status and wording come from the claims register
  ['Uptime SLA', 'sla.uptime-commitment'], ['Penetration test', 'security.pentest'], ['SOC 2', 'cert.soc2'],
  // claim-ok: row label only, status and wording come from the claims register
  ['ISO 27001', 'cert.iso27001'], ['HIPAA', 'cert.hipaa'], ['PCI DSS', 'cert.pci'],
  // claim-ok: row label only, register says not offered
  ['End-to-end encryption', 'security.e2e-encryption'], ['Regional hosting', 'infra.multi-region'],
] as const;

// Titles must match PILLAR_CLAIMS: GatedPillar shows this copy only while the claim is live.
const PILLARS = [
  ['Encryption in transit and at rest', 'All traffic between your browser, the Vireek dashboard, and our database runs over TLS. Data at rest is encrypted by our infrastructure provider.'],
  ['Isolated by account, by design', 'Every account’s calls, leads, and jobs are protected with row-level security policies, so one business can never query or see another business’s data.'],
  ['Role-based team access', 'Account owners control who on their team can view billing, manage the team, edit the business profile, or see all jobs.'],
  ['Clear data-handling documentation', 'Our Privacy Policy and Terms of Service spell out what’s collected, why, and how long it’s kept.'],
] as const;

const DOCS: Record<string, string> = {
  Security: 'Security overview:/security|Security Portal:/trust/security|System Status:/status|Vulnerability Disclosure:/vulnerability-disclosure|Incident Response & Data Breach:/incident-response|Responsible AI:/responsible-ai',
  Privacy: 'Privacy Policy:/privacy|Cookie Policy:/cookies|Data Processing Agreement:/dpa|Sub-processor List:/subprocessors|AI Call Disclosure:/ai-disclosure|Call Recording & Consent:/call-recording-consent|Data Retention & Deletion:/data-retention',
  Legal: 'Terms of Service:/terms|Master Services Agreement:/msa|Service Level Agreement:/sla|Acceptable Use:/acceptable-use-policy|Refund & Cancellation:/refund-policy|Billing Terms:/billing-terms|Limitation of Liability:/limitation-of-liability|Disclaimer:/disclaimer|Intellectual Property:/intellectual-property|Export Control:/export-control',
};
const ALL_DOCS = Object.entries(DOCS).flatMap(([group, list]) =>
  list.split('|').map((item) => { const [name, href] = item.split(':'); return { group, name, href }; }));

const FLOW = [
  ['Caller', 'A customer calls your Vireek business number.'],
  ['Voice', 'Vapi answers and converts speech in real time.'],
  ['AI model', 'Gemini responds, with fallback providers. It receives the transcript, not raw audio.'],
  ['Database', 'The call, lead and job are saved to your account in Supabase.'],
  ['Dashboard', 'You and permitted team members see the call and lead.'],
] as const;

const SEAL = {
  verified: 'border-4 border-double border-accent text-accent',
  in_progress: 'border-2 border-accent text-accent',
  planned: 'border-2 border-text-secondary text-text-primary',
  not_held: 'border-2 border-dashed border-border text-text-secondary',
} as const;

const card = 'rounded-2xl border border-border bg-bg-secondary';
const button = 'focus-ring inline-flex min-h-11 items-center gap-2 rounded-lg border border-border bg-bg-secondary px-4 text-sm font-semibold text-text-primary';

function Section({ id, title, lead, children }: { id: string; title: string; lead: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="scroll-mt-36 pt-20">
      <h2 id={`${id}-h`} className="font-display text-4xl text-text-primary sm:text-5xl">{title}</h2>
      <p className="mb-8 mt-3 max-w-2xl text-lg text-text-secondary">{lead}</p>
      {children}
    </section>
  );
}

export function PublicTrustCenterPage() {
  useSEO({
    title: 'Trust Center | Vireek',
    description: 'How Vireek handles call and customer data: compliance status, documents and sub-processors.',
    canonical: 'https://vireek.com/trust',
  });
  const [group, setGroup] = useState('All');
  const [query, setQuery] = useState('');
  const search = useRef<HTMLInputElement>(null);

  useEffect(() => {
    // Ctrl/⌘+K focuses the document search, unless another palette already handled the key.
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || !(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'k') return;
      e.preventDefault();
      search.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const docs = ALL_DOCS.filter((d) => (group === 'All' || d.group === group) && d.name.toLowerCase().includes(query.trim().toLowerCase()));

  return (
    <>
      <Header />
      <main className="min-h-screen bg-bg-primary pt-20 sm:pt-24">
        <ClaimsExpiryBanner />
        <div className="bg-accent-fill text-on-accent">
          <div className="mx-auto grid max-w-6xl items-center gap-12 px-5 py-16 sm:px-6 sm:py-24 lg:grid-cols-[2fr_1fr]">
            <div>
              <h1 className="font-display text-5xl leading-[1.05] sm:text-7xl">Welcome to the Vireek Trust Center</h1>
              <p className="mt-7 max-w-2xl text-lg sm:text-xl">Vireek answers calls for home service businesses, so your customers’ words pass through our hands. This is how we handle them, what we can prove, and what we can’t yet.</p>
              <Link to="/privacy" className="focus-ring mt-8 inline-flex items-center gap-2 font-semibold underline underline-offset-4"><LinkIcon aria-hidden className="icon-sm" />Privacy Policy</Link>
            </div>
            <svg aria-hidden viewBox="0 0 300 300" className="hidden w-full max-w-xs justify-self-end text-on-accent lg:block" fill="none" stroke="currentColor" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round">
              <path d="M72 74l160-5 4 164-167 4zM125 142c-8-38 56-44 52-4-1 13-9 19-17 23l14 46-48 2 15-47c-9-4-15-11-16-20z" />
              <path d="M232 72c30 2 14 44 38 36M150 70c-4-18 70-8 82-18M158 46c14-10 52-4 60-10M68 236c-30-4-16-46-40-36M150 236c6 18-68 8-82 18M142 260c-14 10-50 4-60 10" />
            </svg>
          </div>
        </div>

        <nav aria-label="Trust Center sections" className="sticky top-16 z-20 border-b border-border bg-bg-primary sm:top-20">
          <ul className="mx-auto flex max-w-6xl gap-6 overflow-x-auto px-5 sm:px-6">
            {SECTIONS.map(([id, label]) => <li key={id} className="shrink-0"><a href={`#${id}`} className="focus-ring inline-block py-3 text-sm font-semibold text-text-secondary hover:text-text-primary">{label}</a></li>)}
          </ul>
        </nav>

        <div className="mx-auto max-w-6xl px-5 pb-24 sm:px-6">
          <div className={`${card} mt-10 flex flex-wrap items-center justify-between gap-4 border-t-4 border-t-text-primary p-7`}>
            <div>
              <h2 className="text-2xl font-bold text-text-primary">Start your security review</h2>
              {/* claim-ok: names the portal contents, asserts no completed test */}
              <p className="text-text-secondary">Pentest summaries and sub-processor change notices.</p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link to="/trust/security" className={button}><Bell aria-hidden className="icon-sm" />Get updates</Link>
              <Link to="/trust/security" className={button}><Lock aria-hidden className="icon-sm" />Open security portal</Link>
            </div>
          </div>

          <div className={`${card} mt-5 p-7`}>
            <h2 className="text-2xl font-bold text-text-primary">At a glance</h2>
            <p className="text-text-secondary">A dashed ring means we do not hold or offer it.</p>
            <ul className="mt-6 grid grid-cols-2 gap-6 text-center sm:grid-cols-4">
              {COMPLIANCE.map(([label, id]) => (
                <li key={id}>
                  <div aria-hidden className={`mx-auto grid h-20 w-20 place-content-center rounded-full text-lg font-bold ${SEAL[hubStatus(id)]}`}>{label.slice(0, 3).toUpperCase()}</div>
                  <p className="mt-2 text-sm font-semibold text-text-primary">{label}</p>
                  <StatusBadge status={hubStatus(id)} />
                </li>
              ))}
            </ul>
          </div>

          <Section id="compliance" title="Compliance status" lead="We list what we don’t hold as plainly as what we do.">
            <ul className={`${card} divide-y divide-border`}>
              {COMPLIANCE.map(([label, id]) => (
                <li key={id} className="grid gap-2 p-5 md:grid-cols-[14rem_10rem_1fr] md:items-start">
                  <h3 className="text-lg font-bold text-text-primary">{label}</h3>
                  <div><StatusBadge status={hubStatus(id)} /></div>
                  <p className="text-text-secondary">{getClaim(id).statement}</p>
                </li>
              ))}
            </ul>
            <Link to="/trust/compliance" className="focus-ring mt-4 inline-block font-semibold text-accent hover:underline">View detailed compliance status</Link>
          </Section>

          <Section id="controls" title="Security controls" lead="Each control shows its full wording only once supporting evidence is on file.">
            <div className="grid gap-5 sm:grid-cols-2">
              {PILLARS.map(([title, body]) => <div key={title} className={`${card} p-7`}><GatedPillar title={title} body={body} /></div>)}
            </div>
          </Section>
          <TrustClaimsSection />

          <Section id="documents" title="Documents" lead="Policies and legal terms.">
            <div className="mb-5 flex flex-wrap gap-2">
              {['All', ...Object.keys(DOCS)].map((g) => <button key={g} type="button" aria-pressed={group === g} onClick={() => setGroup(g)} className={`${button} ${group === g ? '!border-accent !text-accent' : ''}`}>{g}</button>)}
              <label className={`${button} w-full sm:ml-auto sm:w-72`}>
                <Search aria-hidden className="icon-sm" />
                <input ref={search} type="search" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search documents" placeholder="Search documents" className="w-full bg-transparent font-normal outline-none" />
              </label>
            </div>
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {docs.map((d) => (
                <li key={d.href}>
                  <Link to={d.href} className={`${card} focus-ring flex h-full items-center gap-4 p-4 hover:border-accent`}>
                    <FileText aria-hidden className="icon-lg shrink-0 text-accent" />
                    <span><span className="block text-xs text-text-secondary">{d.group}</span><span className="font-bold text-text-primary">{d.name}</span></span>
                  </Link>
                </li>
              ))}
            </ul>
            {docs.length === 0 && <p role="status" className="text-text-secondary">No document matches. Try a shorter word or choose All.</p>}
          </Section>

          <Section id="flow" title="Where a call goes" lead="From the first ring to your dashboard.">
            <ol className="grid gap-6 lg:grid-cols-5">
              {FLOW.map(([title, text], i) => (
                <li key={title} className="border-t-4 border-accent pt-4">
                  <span aria-hidden className="font-display text-4xl text-accent">{i + 1}</span>
                  <h3 className="mt-2 text-lg font-bold text-text-primary">{title}</h3>
                  <p className="mt-1 text-sm text-text-secondary">{text}</p>
                </li>
              ))}
            </ol>
          </Section>

          <Section id="subprocessors" title="Sub-processors" lead={`Last updated ${SUBPROCESSORS_LAST_UPDATED}.`}>
            {SUBPROCESSOR_CATEGORIES.map((c) => (
              <details key={c.title} open={c.required} className={`${card} mb-3 p-5`}>
                <summary className="focus-ring cursor-pointer text-lg font-bold text-text-primary">{c.title}{c.required ? '' : ' (optional)'}</summary>
                <ul className="mt-3 divide-y divide-border">
                  {c.processors.map((p) => (
                    <li key={p.name} className="grid gap-1 py-3 md:grid-cols-[1fr_2fr_10rem]">
                      <span className="font-semibold text-text-primary">{p.name}</span>
                      <span className="text-text-secondary">{p.purpose}</span>
                      <span className="text-text-secondary">{p.location.includes('[VERIFY]') ? 'Being confirmed' : p.location}</span>
                    </li>
                  ))}
                </ul>
              </details>
            ))}
          </Section>

          <Section id="faq" title="Common questions" lead="Short, direct answers.">
            {/* claim-ok: questions only, every answer is the claims register statement */}
            {[['Do you have a SOC 2 report?', 'cert.soc2'], ['Do you sign a HIPAA agreement?', 'cert.hipaa'], ['Is data end-to-end encrypted?', 'security.e2e-encryption'], ['Can my data stay in the EU or Canada?', 'infra.multi-region']].map(([q, id]) => (
              <details key={id} className="border-b border-border py-5">
                <summary className="focus-ring cursor-pointer text-xl font-semibold text-text-primary">{q}</summary>
                <p className="mt-2 text-text-secondary">{getClaim(id).statement}</p>
              </details>
            ))}
          </Section>

          <div className={`${card} mt-20 p-8`}>
            <h2 className="font-display text-3xl text-text-primary">Found a security issue?</h2>
            <Link to="/vulnerability-disclosure" className="focus-ring mt-3 inline-block font-semibold text-accent underline">Read how to report it</Link>
          </div>
        </div>
        <DeepContent data={TRUST_DEEP} idPrefix="trust" />
      </main>
      <Footer />
      <CookieConsent />
    </>
  );
}
