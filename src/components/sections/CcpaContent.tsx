import { useEffect, useState, type ReactNode } from 'react';
import { motion } from 'framer-motion';
import { ChevronDown, Scale, Mail, Ban, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { EASE, viewport } from '@/lib/motion';

const CONTACT_EMAIL = 'ali@vireek.com';
const LAST_UPDATED = 'December 17, 2026';

interface Section {
  id: string;
  number: string;
  title: string;
}

const SECTIONS: Section[] = [
  { id: 'who-this-is-for', number: '1', title: 'Who This Page Is For' },
  { id: 'our-role', number: '2', title: 'Our Role: Business and Service Provider' },
  { id: 'categories-collected', number: '3', title: 'Personal Information We Collect and Disclose' },
  { id: 'sources-and-purposes', number: '4', title: 'Sources and Purposes' },
  { id: 'sale-and-sharing', number: '5', title: 'Do We Sell or Share Personal Information?' },
  { id: 'sensitive-information', number: '6', title: 'Sensitive Personal Information' },
  { id: 'retention', number: '7', title: 'How Long We Keep Information' },
  { id: 'your-rights', number: '8', title: 'Your Rights Under CCPA/CPRA' },
  { id: 'how-to-exercise', number: '9', title: 'How to Exercise Your Rights' },
  { id: 'verification-timing', number: '10', title: 'Verification and Response Times' },
  { id: 'authorized-agents', number: '11', title: 'Authorized Agents' },
  { id: 'appeals', number: '12', title: 'If We Decline Your Request' },
  { id: 'non-discrimination', number: '13', title: 'Non-Discrimination' },
  { id: 'other-california-rights', number: '14', title: 'Other California Rights' },
  { id: 'changes', number: '15', title: 'Changes to This Page' },
  { id: 'contact-us', number: '16', title: 'Contact Us' },
];

interface CategoryRow {
  category: string;
  examples: string;
  disclosed: string;
}

const CATEGORIES: CategoryRow[] = [
  {
    category: 'Identifiers',
    examples: 'Name, email address, phone number, company name, account ID, caller phone number, online identifiers such as cookie IDs (only if you accept analytics cookies)',
    disclosed: 'Hosting, AI voice and telephony, messaging and email, analytics, and the business customer Sarah answers for',
  },
  {
    category: 'Customer records (Cal. Civ. Code § 1798.80(e))',
    examples: 'Billing name, business address, payment method details held by our payment processor',
    disclosed: 'Payment processors and hosting providers',
  },
  {
    category: 'Commercial information',
    examples: 'Subscription plan, billing and invoice history, service requests and appointments booked through Sarah',
    disclosed: 'Payment processors, hosting providers, and the business customer concerned',
  },
  {
    category: 'Audio, electronic, and similar information',
    examples: 'Call recordings, transcripts and summaries, text message content, photos and voice notes uploaded through the mobile app',
    disclosed: 'AI voice, telephony, and language-model providers; hosting providers; the business customer concerned',
  },
  {
    category: 'Internet or network activity',
    examples: 'Pages visited, browser and device type, dashboard usage, error and performance data',
    disclosed: 'Hosting, analytics (with consent where required), and error-monitoring providers',
  },
  {
    category: 'Geolocation data',
    examples: 'Approximate location derived from IP address; precise location only if you use an optional mobile app feature such as photo location stamps or trip sharing',
    disclosed: 'Hosting providers and the business customer you work for (for trip sharing)',
  },
  {
    category: 'Information in your own words',
    examples: 'Details you give Sarah or us, such as your service address, description of the problem, and support messages',
    disclosed: 'AI providers, hosting providers, and the business customer concerned',
  },
];

function CalloutCard({
  icon: Icon,
  label = 'Key Disclosure',
  children,
}: {
  icon: typeof Scale;
  label?: string;
  children: ReactNode;
}) {
  return (
    <div className="relative overflow-hidden rounded-2xl border-2 border-accent/40 bg-accent/[0.04] p-6 md:p-8">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage:
            'radial-gradient(circle at 0% 0%, rgb(var(--accent-primary) / 0.10), transparent 50%)',
        }}
      />
      <div className="relative">
        <div className="mb-4 flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent/15 text-accent">
            <Icon size={20} />
          </span>
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-accent">{label}</p>
        </div>
        {children}
      </div>
    </div>
  );
}

function SectionHeading({ id, number, title }: { id: string; number: string; title: string }) {
  return (
    <div className="mt-14 first:mt-0">
      <a href={`#${id}`} className="group block scroll-mt-24" id={id}>
        <h2 className="flex items-baseline gap-3 text-2xl font-bold tracking-tight text-text-primary md:text-3xl">
          <span className="text-accent">{number}.</span>
          {title}
          <span className="ml-1 text-base font-normal text-text-secondary/0 transition-colors group-hover:text-text-muted">
            #
          </span>
        </h2>
      </a>
    </div>
  );
}

function SectionBody({ children }: { children: ReactNode }) {
  return <div className="mt-4 space-y-4 text-base leading-relaxed text-text-secondary">{children}</div>;
}

function SubHeading({ children }: { children: ReactNode }) {
  return <h3 className="pt-2 text-lg font-semibold text-text-primary">{children}</h3>;
}

function Strong({ children }: { children: ReactNode }) {
  return <strong className="font-semibold text-text-primary">{children}</strong>;
}

function InlineLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} className="font-semibold text-accent hover:underline">
      {children}
    </Link>
  );
}

function MailLink() {
  return (
    <a href={`mailto:${CONTACT_EMAIL}`} className="font-semibold text-accent hover:underline">
      {CONTACT_EMAIL}
    </a>
  );
}

function Bullets({ items }: { items: ReactNode[] }) {
  return (
    <ul className="ml-1 space-y-1.5">
      {items.map((item, i) => (
        <li key={i} className="flex gap-2.5">
          <span aria-hidden="true" className="text-text-muted">
            •
          </span>
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

export function CcpaContent() {
  const [activeId, setActiveId] = useState<string>('who-this-is-for');
  const [mobileTocOpen, setMobileTocOpen] = useState(false);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) setActiveId(visible[0].target.id);
      },
      { rootMargin: '-96px 0px -72% 0px' }
    );
    SECTIONS.forEach((s) => {
      const el = document.getElementById(s.id);
      if (el) observer.observe(el);
    });
    return () => observer.disconnect();
  }, []);

  return (
    <section className="py-28 md:py-32">
      <div className="mx-auto max-w-7xl px-6">
        <div className="grid gap-12 lg:grid-cols-[16rem_1fr] lg:gap-16">
          <aside className="hidden lg:block">
            <div className="sticky top-28">
              <p className="mb-4 text-sm font-semibold uppercase tracking-[0.18em] text-text-secondary">
                Table of Contents
              </p>
              <nav className="flex flex-col gap-1 border-l border-border" aria-label="California Privacy Rights sections">
                {SECTIONS.map((s) => (
                  <a
                    key={s.id}
                    href={`#${s.id}`}
                    className={`-ml-px border-l-2 py-1.5 pl-4 text-sm transition-colors ${
                      activeId === s.id
                        ? 'border-accent font-medium text-accent'
                        : 'border-transparent text-text-secondary hover:text-text-primary'
                    }`}
                  >
                    <span className="mr-1.5 text-text-muted">{s.number}.</span>
                    {s.title}
                  </a>
                ))}
              </nav>
            </div>
          </aside>

          <div className="max-w-3xl">
            <div className="mb-8 lg:hidden">
              <button
                type="button"
                onClick={() => setMobileTocOpen((v) => !v)}
                aria-expanded={mobileTocOpen}
                className="focus-ring flex w-full items-center justify-between rounded-xl border border-border bg-bg-secondary px-4 py-3 text-sm font-medium text-text-primary"
              >
                Jump to section
                <ChevronDown
                  size={18}
                  className={`text-text-secondary transition-transform ${mobileTocOpen ? 'rotate-180' : ''}`}
                />
              </button>
              {mobileTocOpen && (
                <nav
                  className="mt-2 flex flex-col gap-1 rounded-xl border border-border bg-bg-secondary p-3"
                  aria-label="California Privacy Rights sections"
                >
                  {SECTIONS.map((s) => (
                    <a
                      key={s.id}
                      href={`#${s.id}`}
                      onClick={() => setMobileTocOpen(false)}
                      className={`rounded-lg px-3 py-2 text-sm transition-colors ${
                        activeId === s.id
                          ? 'bg-accent/10 font-medium text-accent'
                          : 'text-text-secondary hover:bg-bg-tertiary hover:text-text-primary'
                      }`}
                    >
                      <span className="mr-1.5 text-text-muted">{s.number}.</span>
                      {s.title}
                    </a>
                  ))}
                </nav>
              )}
            </div>

            <motion.div
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={viewport}
              transition={{ duration: 0.5, ease: EASE }}
            >
              <p className="text-eyebrow font-semibold uppercase text-accent">Legal</p>
              <h1 className="mt-3 text-4xl font-bold leading-[1.15] tracking-tight text-text-primary md:text-5xl">
                California Privacy Rights
              </h1>
              <p className="mt-4 text-sm text-text-secondary">Last updated: {LAST_UPDATED}</p>
            </motion.div>

            <div className="mt-8 grid gap-4 sm:grid-cols-2">
              <div className="rounded-2xl border border-border bg-bg-secondary p-5">
                <div className="flex items-center gap-3">
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent/15 text-accent">
                    <Ban size={18} />
                  </span>
                  <p className="text-base font-semibold text-text-primary">No sale, no sharing</p>
                </div>
                <p className="mt-3 text-sm leading-relaxed text-text-secondary">
                  We do not sell personal information or share it for cross-context behavioral
                  advertising, and have not in the past 12 months.
                </p>
              </div>
              <div className="rounded-2xl border border-border bg-bg-secondary p-5">
                <div className="flex items-center gap-3">
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent/15 text-accent">
                    <ShieldCheck size={18} />
                  </span>
                  <p className="text-base font-semibold text-text-primary">Easy to exercise</p>
                </div>
                <p className="mt-3 text-sm leading-relaxed text-text-secondary">
                  Use our online data request form or email us. No account is required to make a
                  request.
                </p>
              </div>
            </div>

            {/* 1 */}
            <div className="mt-14">
              <SectionHeading id="who-this-is-for" number="1" title="Who This Page Is For" />
              <SectionBody>
                <p>
                  This page supplements our <InlineLink to="/privacy">Privacy Policy</InlineLink> and
                  provides additional disclosures required by the California Consumer Privacy Act, as
                  amended by the California Privacy Rights Act (&ldquo;CCPA/CPRA&rdquo;), for California
                  residents. It also serves as our notice at collection for California residents.
                </p>
                <p>
                  It applies to business customers and their team members, people who visit our
                  website, and people whose calls or messages are handled by Sarah on behalf of a
                  business customer. Terms used here, such as &ldquo;personal information,&rdquo;
                  &ldquo;sell,&rdquo; and &ldquo;share,&rdquo; have the meanings given in the CCPA/CPRA.
                </p>
              </SectionBody>
            </div>

            {/* 2 */}
            <SectionHeading id="our-role" number="2" title="Our Role: Business and Service Provider" />
            <SectionBody>
              <p>
                Vireek acts in two roles, and this affects who responds to your request:
              </p>
              <Bullets
                items={[
                  <>
                    <Strong>As a &ldquo;business&rdquo;</Strong> for our own accounts, billing, website,
                    security, and product operations, we decide why and how that personal information
                    is used.
                  </>,
                  <>
                    <Strong>As a &ldquo;service provider&rdquo;</Strong> for call recordings,
                    transcripts, and lead, job, and appointment details about a business customer&apos;s
                    callers, we process information on that business&apos;s behalf and under its
                    instructions. The business customer decides what to do with it.
                  </>,
                ]}
              />
              <p>
                If your request relates to a call you made to one of our business customers, we may
                refer it to that business where it controls the data, and we will tell you if we do.
                You may also contact the business directly.
              </p>
            </SectionBody>

            {/* 3 */}
            <SectionHeading
              id="categories-collected"
              number="3"
              title="Personal Information We Collect and Disclose"
            />
            <SectionBody>
              <p>
                In the past 12 months we have collected the following categories of personal
                information, and disclosed them for a business purpose to the recipients shown:
              </p>
              <div className="overflow-x-auto rounded-xl border border-border">
                <table className="w-full min-w-[40rem] border-collapse text-left text-sm">
                  <caption className="sr-only">
                    Categories of personal information collected and disclosed in the past 12 months
                  </caption>
                  <thead className="bg-bg-secondary text-text-primary">
                    <tr>
                      <th scope="col" className="px-4 py-3 font-semibold">Category</th>
                      <th scope="col" className="px-4 py-3 font-semibold">Examples</th>
                      <th scope="col" className="px-4 py-3 font-semibold">Disclosed for a business purpose to</th>
                    </tr>
                  </thead>
                  <tbody>
                    {CATEGORIES.map((r) => (
                      <tr key={r.category} className="border-t border-border align-top">
                        <th scope="row" className="px-4 py-3 font-medium text-text-primary">
                          {r.category}
                        </th>
                        <td className="px-4 py-3">{r.examples}</td>
                        <td className="px-4 py-3">{r.disclosed}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p>
                The specific companies we use are listed on our{' '}
                <InlineLink to="/subprocessors">Sub-processors page</InlineLink>. Each is bound by
                contract to use personal information only to provide services to us.
              </p>
            </SectionBody>

            {/* 4 */}
            <SectionHeading id="sources-and-purposes" number="4" title="Sources and Purposes" />
            <SectionBody>
              <SubHeading>Where we get personal information</SubHeading>
              <Bullets
                items={[
                  'Directly from you, for example when you create an account, submit a form, contact support, or speak to Sarah.',
                  'From the business customer you are dealing with, which may share caller or customer details so that a booking can be completed.',
                  'Automatically from your device and browser when you use our website, dashboard, or mobile app.',
                  'From integrations that a business customer chooses to connect, and from service providers such as our payment processor.',
                ]}
              />
              <SubHeading>Why we use it (business purposes)</SubHeading>
              <Bullets
                items={[
                  'Providing the service: answering, routing, and booking calls, creating lead and job records, and sending appointment confirmations.',
                  'Account management, authentication, customer support, and billing.',
                  'Security, fraud prevention, debugging, and keeping the service reliable.',
                  'Quality review and troubleshooting of call handling.',
                  'Improving AI call handling quality, only through aggregated and anonymized data.',
                  'Meeting legal obligations and establishing or defending legal claims.',
                ]}
              />
            </SectionBody>

            {/* 5 */}
            <div className="mt-10">
              <SectionHeading id="sale-and-sharing" number="5" title="Do We Sell or Share Personal Information?" />
              <div className="mt-5">
                <CalloutCard icon={Ban} label="No Sale or Sharing">
                  <div className="space-y-4 text-base leading-relaxed text-text-secondary">
                    <p>
                      <Strong>Vireek does not sell personal information</Strong> for money or other
                      valuable consideration, and does not share personal information with third
                      parties for cross-context behavioral advertising. In the preceding 12 months we
                      have not sold or shared the personal information of anyone, including anyone
                      under 16. Call recordings and transcripts are never sold.
                    </p>
                    <p>
                      Because we do not sell or share personal information, there is currently nothing
                      to opt out of, and we do not display a &ldquo;Do Not Sell or Share My Personal
                      Information&rdquo; link. This page will be updated if that ever changes. If your
                      browser sends a Global Privacy Control signal, we treat it as a valid opt-out
                      request.
                    </p>
                  </div>
                </CalloutCard>
              </div>
            </div>

            {/* 6 */}
            <SectionHeading id="sensitive-information" number="6" title="Sensitive Personal Information" />
            <SectionBody>
              <p>The sensitive personal information we may handle is limited to:</p>
              <Bullets
                items={[
                  'Account log-in credentials, used only to sign you in and secure your account.',
                  'Precise geolocation, only if you use an optional mobile app feature that needs it, such as job photo location stamps or trip sharing with dispatch. You can turn location access off in your device settings.',
                ]}
              />
              <p>
                We do not ask callers for sensitive information, but callers sometimes mention it in a
                conversation. We protect everything in a call in the same way, use sensitive personal
                information only as reasonably necessary to provide the service, and do not use it to
                infer characteristics about you. Because of this, we do not offer a separate &ldquo;Limit
                the Use of My Sensitive Personal Information&rdquo; link. You may still ask us to limit
                this use by contacting us.
              </p>
            </SectionBody>

            {/* 7 */}
            <SectionHeading id="retention" number="7" title="How Long We Keep Information" />
            <SectionBody>
              <p>
                We keep personal information only as long as needed for the purposes above, or as the
                law requires. Unless a business customer sets a shorter period or the law requires a
                longer one:
              </p>
              <Bullets
                items={[
                  <>
                    <Strong>Call recordings and transcripts:</Strong> 12 months from the date of the
                    call, then deleted or anonymized.
                  </>,
                  <>
                    <Strong>Account data:</Strong> for the life of the account, and for a reasonable
                    period afterwards for legal and business purposes.
                  </>,
                  <>
                    <Strong>Billing and tax records:</Strong> as long as tax and accounting rules
                    require.
                  </>,
                ]}
              />
              <p>
                See our <InlineLink to="/privacy#data-retention">Privacy Policy</InlineLink> and{' '}
                <InlineLink to="/data-retention">Data Retention &amp; Deletion Policy</InlineLink> for
                the full schedule.
              </p>
            </SectionBody>

            {/* 8 */}
            <div className="mt-10">
              <SectionHeading id="your-rights" number="8" title="Your Rights Under CCPA/CPRA" />
              <div className="mt-5">
                <CalloutCard icon={Scale}>
                  <div className="space-y-4 text-base leading-relaxed text-text-secondary">
                    <p>If you are a California resident, you have the right to:</p>
                    <ul className="ml-1 space-y-2">
                      <li>
                        • <Strong>Know</Strong> what personal information we collect, use, and disclose
                        about you, including the categories, sources, purposes, and recipients, and
                        receive the specific pieces we hold
                      </li>
                      <li>
                        • <Strong>Delete</Strong> personal information we hold about you, subject to
                        certain exceptions
                      </li>
                      <li>
                        • <Strong>Correct</Strong> inaccurate personal information
                      </li>
                      <li>
                        • <Strong>Opt out</Strong> of the sale or sharing of your personal information
                        (we do neither)
                      </li>
                      <li>
                        • <Strong>Limit</Strong> the use and disclosure of sensitive personal
                        information
                      </li>
                      <li>
                        • <Strong>Not be discriminated against</Strong> for exercising any of these
                        rights
                      </li>
                    </ul>
                  </div>
                </CalloutCard>
              </div>
              <SectionBody>
                <p>
                  Deletion is subject to exceptions, such as when we need the information to complete
                  a transaction, provide a service you requested, keep the service secure, comply with a
                  legal obligation, or establish or defend legal claims. If we cannot delete something,
                  we will tell you why.
                </p>
              </SectionBody>
            </div>

            {/* 9 */}
            <SectionHeading id="how-to-exercise" number="9" title="How to Exercise Your Rights" />
            <SectionBody>
              <p>You can submit a request in either of these ways:</p>
              <Bullets
                items={[
                  <>
                    <Strong>Online:</Strong> our <InlineLink to="/data-request">data request form</InlineLink>.
                    Choose access, delete, or correct, and verify your email with a one-time code.
                  </>,
                  <>
                    <Strong>By email:</Strong> write to <MailLink /> with &ldquo;CCPA Request&rdquo; in
                    the subject line and tell us what you would like to do.
                  </>,
                ]}
              />
              <p>
                You do not need an account to make a request, and there is no charge. You may make a
                request to know up to twice in any 12-month period.
              </p>
            </SectionBody>

            {/* 10 */}
            <SectionHeading id="verification-timing" number="10" title="Verification and Response Times" />
            <SectionBody>
              <Bullets
                items={[
                  'We verify your identity before acting, by matching the details you provide, for example through the one-time code sent to your email, with information we hold. We will not ask for more than we need, and we will not use what you give us for verification for any other purpose.',
                  'We confirm that we received your request within 10 business days.',
                  'We respond within 45 days of receiving it. If we need more time, we may extend this once by up to another 45 days and will tell you why.',
                  'Our response covers the 12 months before your request, and you may ask for information beyond that period where we still hold it, to the extent the law allows.',
                ]}
              />
            </SectionBody>

            {/* 11 */}
            <SectionHeading id="authorized-agents" number="11" title="Authorized Agents" />
            <SectionBody>
              <p>
                You may designate an authorized agent to submit a CCPA/CPRA request on your behalf. We
                may require proof of the agent&apos;s authorization, such as a signed permission or a
                power of attorney, and may still need to verify your identity directly with you.
              </p>
            </SectionBody>

            {/* 12 */}
            <SectionHeading id="appeals" number="12" title="If We Decline Your Request" />
            <SectionBody>
              <p>
                If we decline all or part of a request, we will explain our reasons in our response. If
                you disagree, reply to that message or email <MailLink /> with
                &ldquo;CCPA Appeal&rdquo; in the subject line, and a person who was not involved in the
                original decision will review it and reply in writing. You may also contact the
                California Attorney General or the California Privacy Protection Agency.
              </p>
            </SectionBody>

            {/* 13 */}
            <SectionHeading id="non-discrimination" number="13" title="Non-Discrimination" />
            <SectionBody>
              <p>
                We will not deny you service, charge you a different price, or provide a different
                level of service because you exercised any right under the CCPA/CPRA. We do not offer
                financial incentives in exchange for personal information.
              </p>
            </SectionBody>

            {/* 14 */}
            <SectionHeading id="other-california-rights" number="14" title="Other California Rights" />
            <SectionBody>
              <Bullets
                items={[
                  <>
                    <Strong>&ldquo;Shine the Light&rdquo; (Cal. Civ. Code § 1798.83):</Strong> we do
                    not disclose personal information to third parties for their own direct marketing
                    purposes.
                  </>,
                  <>
                    <Strong>Minors:</Strong> our service is not directed to children under 16 and we do
                    not knowingly collect their personal information. See our{' '}
                    <InlineLink to="/privacy#childrens-privacy">Privacy Policy</InlineLink>.
                  </>,
                  <>
                    <Strong>Cookies and Do Not Track:</Strong> see our{' '}
                    <InlineLink to="/cookies">Cookie Policy</InlineLink> for how we handle cookie
                    choices and browser privacy signals.
                  </>,
                ]}
              />
            </SectionBody>

            {/* 15 */}
            <SectionHeading id="changes" number="15" title="Changes to This Page" />
            <SectionBody>
              <p>
                We may update this page from time to time. The &ldquo;Last updated&rdquo; date at the
                top shows when it last changed. We review it at least once every 12 months.
              </p>
            </SectionBody>

            {/* 16 */}
            <SectionHeading id="contact-us" number="16" title="Contact Us" />
            <SectionBody>
              <p>Questions about your California privacy rights? Email us.</p>
              <div className="mt-2 flex items-center gap-3">
                <Mail size={18} className="text-accent" />
                <a
                  href={`mailto:${CONTACT_EMAIL}`}
                  className="text-lg font-semibold text-accent hover:underline"
                >
                  {CONTACT_EMAIL}
                </a>
              </div>
            </SectionBody>

            <div className="mt-12 rounded-2xl border border-border bg-bg-secondary p-6 md:p-8">
              <p className="text-sm font-semibold uppercase tracking-[0.18em] text-text-secondary">
                Related
              </p>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {[
                  { to: '/privacy', label: 'Privacy Policy' },
                  { to: '/data-request', label: 'Submit a data request' },
                  { to: '/cookies', label: 'Cookie Policy' },
                  { to: '/data-retention', label: 'Data Retention & Deletion' },
                  { to: '/subprocessors', label: 'Sub-processors' },
                  { to: '/terms', label: 'Terms of Service' },
                ].map((l) => (
                  <Link
                    key={l.to}
                    to={l.to}
                    className="flex items-center gap-2 text-base font-semibold text-accent hover:underline"
                  >
                    {l.label} &rarr;
                  </Link>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
