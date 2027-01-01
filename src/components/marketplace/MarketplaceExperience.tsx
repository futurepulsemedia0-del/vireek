import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { INTEGRATIONS } from '@/lib/integrations';
import { MARKETPLACE_LISTINGS, MARKETPLACE_SUBMISSION_EMAIL } from '@/lib/marketplace';
import { ALL } from '@/lib/marketplaceCatalog';
import { currentMarketplaceMode } from '@/lib/marketplaceHost';
import { AppDirectory } from './AppDirectory';
import { BrandMark } from './BrandMark';

const mailto = (subject: string) =>
  `mailto:${MARKETPLACE_SUBMISSION_EMAIL}?subject=${encodeURIComponent(subject)}`;

const NAV = [['apps', 'Apps'], ['flow', 'How it works'], ['compare', 'Compare'], ['faq', 'FAQ'], ['partners', 'For partners']];

const FLOW = [
  ['Sarah answers', 'The caller gets a response and the job details are captured.', 'Twilio'],
  ['The job is booked', 'A time is checked against the calendar before it is offered.', 'Google Calendar, Microsoft 365'],
  ['Records follow', 'Customer and job details move to your books and CRM.', 'QuickBooks, NetSuite, HubSpot, Salesforce'],
  ['Your team hears', 'Hot leads and emergencies reach the right people quickly.', 'Slack, Zapier'],
];

const JOBS = [
  ['Field Service', 'Quote from your price book'],
  ['Scheduling', 'Book onto a real calendar'],
  ['Accounting', 'Keep the books in step'],
  ['CRM', 'Keep every lead in one place'],
];

const CONNECT = [
  ['Open Integrations', 'From your dashboard, go to Settings, then Integrations.'],
  ['Approve access', 'Sign in with the account you already use for that tool.'],
  ['Check the first record', 'Confirm a new booking or customer arrives where you expect it.'],
];

const FAQ = [
  ['Do I need every app?', 'No. Connect only the tools your business already runs.'],
  ['Will an integration replace my office staff?', 'No. It removes double entry between the phone and your other tools. Invoicing, categorizing and reconciling stay with your team.'],
  ['Can I publish my own app?', 'Yes. Email us what it does and who it is for. A person reviews every submission before it is listed.'],
  ['Which apps can I use today?', 'Apps marked Available are live. Open an app to read what it does and how to connect it.'],
];

const PARTNER = [
  ['Send it to us', 'Tell us what your app does and which data it needs.'],
  ['We review it', 'A real person checks every submission.'],
  ['It gets listed', 'Approved apps appear in this directory next to our own.'],
];

function Section({ id, title, intro, children }: { id: string; title: string; intro?: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-28 border-t border-border py-16 sm:py-20">
      <h2 className="font-display text-3xl sm:text-4xl">{title}</h2>
      {intro && <p className="mt-3 max-w-2xl leading-7 text-text-secondary">{intro}</p>}
      <div className="mt-8">{children}</div>
    </section>
  );
}

function Columns({ items }: { items: string[][] }) {
  return (
    <ol className="grid gap-8 md:grid-cols-3">
      {items.map(([title, text]) => (
        <li key={title} className="border-t-2 border-accent pt-4">
          <h3 className="font-semibold">{title}</h3>
          <p className="mt-2 text-sm leading-6 text-text-secondary">{text}</p>
        </li>
      ))}
    </ol>
  );
}

export function MarketplaceExperience() {
  const [category, setCategory] = useState(ALL);
  const siteOrigin = currentMarketplaceMode() === 'on-marketplace' ? 'https://vireek.com' : '';
  const primary = 'focus-ring inline-block rounded-xl bg-text-primary px-6 py-3.5 text-sm font-semibold text-bg-primary';

  return (
    <div className="mx-auto max-w-6xl px-5 sm:px-6">
      <nav aria-label="Marketplace sections" className="flex flex-wrap justify-between gap-3 border-b border-border py-4 text-sm">
        <strong>Vireek Marketplace</strong>
        <ul className="flex flex-wrap gap-5">
          {NAV.map(([id, label]) => (
            <li key={id}><a href={`#${id}`} className="focus-ring hover:text-accent">{label}</a></li>
          ))}
        </ul>
      </nav>

      <header className="flex flex-col gap-10 py-16 md:flex-row md:items-end sm:py-24">
        <div className="flex-1">
          <h1 className="text-balance font-display text-4xl leading-tight sm:text-6xl lg:text-7xl">
            Apps that finish what the call started
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-8 text-text-secondary">
            Connect the tools you already run, so the calls Sarah answers reach your calendar, your books and your team.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-5">
            <a href="#apps" className={primary}>Browse apps</a>
            <a href={mailto('Marketplace app submission')} className="focus-ring text-accent underline">Submit your app</a>
          </div>
        </div>
        <svg viewBox="0 0 360 220" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" className="w-full max-w-sm">
          <circle cx="50" cy="110" r="38" />
          <path d="M38 97c0 17 10 27 27 27l4-8-10-5-4 4c-5-2-8-5-10-10l4-4-5-10z" />
          <path d="M88 110h70M158 110c50 0 40-74 108-74M158 110h108M158 110c50 0 40 74 108 74" className="text-accent" />
          <rect x="272" y="14" width="46" height="44" rx="6" />
          <path d="M272 28h46M284 9v10M306 9v10M276 86h38v48l-6-4-7 4-6-4-6 4-7-4-6 4zM286 100h18M286 112h12M272 164h48v32h-30l-10 10v-10h-8zM284 175h24M284 185h14" />
        </svg>
      </header>

      <AppDirectory category={category} onCategory={setCategory} siteOrigin={siteOrigin} />

      <Section id="flow" title="What happens after a call" intro="Each connected app takes over one step, so nobody has to type the same details twice.">
        <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {FLOW.map(([title, text, apps], i) => (
            <li key={title} className="rounded-2xl border border-border bg-bg-secondary p-6">
              <span className="font-display text-4xl text-accent">{i + 1}</span>
              <h3 className="mt-3 font-semibold">{title}</h3>
              <p className="mt-2 text-sm leading-6 text-text-secondary">{text}</p>
              <p className="mt-4 text-sm font-semibold">{apps}</p>
            </li>
          ))}
        </ol>
      </Section>

      <Section id="jobs" title="Start from the job you need done" intro="Pick one and the directory filters to it.">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {JOBS.map(([name, title]) => (
            <a key={name} href="#apps" onClick={() => setCategory(name)} className="focus-ring rounded-2xl border border-border bg-bg-secondary p-6 transition-colors hover:border-accent">
              <span className="font-display text-2xl">{title}</span>
              <span className="mt-3 block text-sm text-text-secondary">{name}</span>
            </a>
          ))}
        </div>
      </Section>

      <Section id="compare" title="Compare what each app does">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[40rem] text-left text-sm">
            <thead>
              <tr className="border-b border-border">
                {['App', 'Category', 'What it does'].map((h) => <th key={h} scope="col" className="p-3">{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {MARKETPLACE_LISTINGS.map((l) => (
                <tr key={l.slug} className="border-b border-border">
                  <th scope="row" className="whitespace-nowrap p-3">
                    <span className="flex items-center gap-3"><BrandMark slug={l.slug} name={l.name} />{l.name}</span>
                  </th>
                  <td className="p-3 text-text-secondary">{l.category}</td>
                  <td className="p-3 text-text-secondary">{l.tagline}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section id="connect" title="Connect in three steps"><Columns items={CONNECT} /></Section>

      <Section id="data" title="Your data stays yours" intro="Connections move the customer and job information you already collect through Vireek.">
        <a href={`${siteOrigin}/trust`} className="focus-ring text-accent underline">Read how account data is isolated in the Trust Center</a>
      </Section>

      <Section id="request" title="Missing a tool?" intro={`The directory lists ${INTEGRATIONS.length} integrations. Tell us what else you run.`}>
        <a href={mailto('Integration request')} className={primary}>Request an integration</a>
      </Section>

      <Section id="faq" title="Common questions">
        {FAQ.map(([q, a]) => (
          <details key={q} className="border-b border-border py-4">
            <summary className="focus-ring cursor-pointer font-semibold">{q}</summary>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-text-secondary">{a}</p>
          </details>
        ))}
      </Section>

      <Section id="partners" title="Build for Vireek" intro="There is no self-serve publishing yet. Listing works like this.">
        <Columns items={PARTNER} />
        <div className="mt-10 flex flex-wrap items-center gap-5">
          <a href={mailto('Marketplace app submission')} className={primary}>Submit your app</a>
          <Link to="/docs" className="focus-ring text-accent underline">Read the API docs</Link>
        </div>
      </Section>
    </div>
  );
}
