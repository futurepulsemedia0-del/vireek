import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ChevronDown,
  TriangleAlert as AlertTriangle,
  MessageSquareText,
  Mail,
  ShieldCheck,
  Ban,
  Lock,
  Clock,
} from 'lucide-react';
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
  { id: 'introduction', number: '1', title: 'Introduction and Scope' },
  { id: 'our-role', number: '2', title: 'Our Role: Controller and Service Provider' },
  { id: 'information-we-collect', number: '3', title: 'Information We Collect' },
  { id: 'call-recording-ai-processing', number: '4', title: 'Call Recording and AI Processing Disclosure' },
  { id: 'mobile-app', number: '5', title: 'Mobile App and Field Team Data' },
  { id: 'how-we-use-information', number: '6', title: 'How We Use Information' },
  { id: 'sms-consent', number: '7', title: 'SMS / Text Messaging Consent' },
  { id: 'how-we-share-information', number: '8', title: 'How We Share Information' },
  { id: 'cookies-analytics', number: '9', title: 'Cookies, Analytics and Privacy Signals' },
  { id: 'international-transfers', number: '10', title: 'International Data Transfers' },
  { id: 'data-retention', number: '11', title: 'Data Retention' },
  { id: 'your-rights', number: '12', title: 'Your Rights and Choices' },
  { id: 'data-security', number: '13', title: 'Data Security' },
  { id: 'childrens-privacy', number: '14', title: "Children's Privacy" },
  { id: 'third-party-links', number: '15', title: 'Third-Party Links and Integrations' },
  { id: 'changes-to-policy', number: '16', title: 'Changes to This Policy' },
  { id: 'contact-us', number: '17', title: 'Contact Us' },
];

const AT_A_GLANCE: { icon: typeof AlertTriangle; title: string; text: string }[] = [
  {
    icon: Ban,
    title: 'We never sell personal data',
    text: 'Not for money, and not for cross-context advertising. Call recordings and transcripts are never sold.',
  },
  {
    icon: Clock,
    title: '12-month call retention',
    text: 'Call recordings and transcripts are deleted or anonymized after 12 months unless the business customer sets a shorter period or the law requires longer.',
  },
  {
    icon: ShieldCheck,
    title: 'You control your data',
    text: 'Request access, correction, or deletion at any time through our data request form or by email.',
  },
  {
    icon: Lock,
    title: 'Protected by design',
    text: 'Encryption in transit, per-account access controls, and a published list of every sub-processor we use.',
  },
];

interface DataRow {
  category: string;
  examples: string;
  purpose: string;
}

const CUSTOMER_DATA: DataRow[] = [
  {
    category: 'Identifiers and contact details',
    examples: 'Full name, email address, phone number, company name, best time to call',
    purpose: 'Create and manage your account, respond to inquiries, onboard you, provide support',
  },
  {
    category: 'Account and authentication data',
    examples: 'Account ID, login credentials (stored in protected form), team member roles, security settings',
    purpose: 'Sign you in, secure your account, manage team access',
  },
  {
    category: 'Billing and commercial information',
    examples: 'Billing name and address, plan, invoices, payment history. Card and bank details are handled by our payment processor, not stored by Vireek in full.',
    purpose: 'Charge for the service, prevent fraud, meet tax and accounting rules',
  },
  {
    category: 'Business configuration content',
    examples: 'Services offered, service areas, business hours, pricing guidance, scripts, FAQs, knowledge-base content you upload',
    purpose: 'Let Sarah answer accurately for your business',
  },
  {
    category: 'Support and communications',
    examples: 'Messages you send us, support tickets, feedback, survey responses',
    purpose: 'Resolve issues, improve the service, keep a record of what was agreed',
  },
  {
    category: 'Connected-integration data',
    examples: 'Calendar, CRM, accounting, or messaging data you choose to connect from your dashboard',
    purpose: 'Run the integrations you enable, and only those',
  },
];

const CALLER_DATA: DataRow[] = [
  {
    category: 'Call audio and transcripts',
    examples: 'Recordings of the call, AI-generated speech-to-text transcripts, call summaries',
    purpose: 'Answer and route the call, create lead and job records, quality review, troubleshooting, dispute resolution',
  },
  {
    category: 'Call metadata',
    examples: 'Caller phone number, call date, time and duration, routing outcome',
    purpose: 'Operate telephony, show the business who called, prevent abuse',
  },
  {
    category: 'Information you tell Sarah',
    examples: 'Name, service address, description of the problem, preferred appointment times, and other details needed to book or dispatch a job',
    purpose: 'Qualify the request, schedule the appointment, pass the details to the business',
  },
  {
    category: 'Text messages',
    examples: 'Appointment confirmations and replies (including STOP), delivery status',
    purpose: 'Send appointment-related messages for the business and honor opt-outs',
  },
];

const AUTO_DATA: DataRow[] = [
  {
    category: 'Device and usage data',
    examples: 'Pages visited, referring page, browser type, device type, operating system, approximate location derived from IP address, timestamps',
    purpose: 'Keep the website and dashboard working, understand how they are used, detect abuse',
  },
  {
    category: 'Cookie and analytics data',
    examples: 'Analytics identifiers (only if you accept analytics cookies). See Section 9 and our Cookie Policy.',
    purpose: 'Measure and improve the website',
  },
  {
    category: 'Consent record',
    examples: 'Date, policy version, your cookie choices, whether a Global Privacy Control or Do Not Track signal was present, and a random ID. It contains no name, email, or IP address, and is linked to your account ID only if you are signed in.',
    purpose: 'Prove and honor your choices',
  },
  {
    category: 'Error and performance data',
    examples: 'Technical error reports and performance diagnostics. Personal information is stripped from browser error reports before they leave your browser.',
    purpose: 'Find and fix bugs, keep the service reliable',
  },
];

const MOBILE_DATA: DataRow[] = [
  {
    category: 'Name, email, and account ID',
    examples: 'Used to sign in and receive job assignments',
    purpose: 'Account and job assignment',
  },
  {
    category: 'Push notification token',
    examples: 'A device token issued by Apple or Google',
    purpose: 'Deliver notifications you have enabled',
  },
  {
    category: 'Precise location (optional)',
    examples: 'Collected only when you use a feature that needs it, such as stamping a job photo or sharing a trip with dispatch',
    purpose: 'Photo location stamp and trip sharing with dispatch',
  },
  {
    category: 'Photos and voice notes (optional)',
    examples: 'Images and audio you capture for a job',
    purpose: 'Job documentation and notes',
  },
  {
    category: 'Job notes and form entries',
    examples: 'Text and form content you enter',
    purpose: 'Maintain the business’s job records',
  },
  {
    category: 'Crash and performance data',
    examples: 'Crash logs and performance diagnostics',
    purpose: 'Fix crashes and keep the app fast',
  },
];

function CalloutCard({
  icon: Icon,
  label = 'Important Disclosure',
  children,
}: {
  icon: typeof AlertTriangle;
  label?: string;
  children: React.ReactNode;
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

function SectionBody({ children }: { children: React.ReactNode }) {
  return <div className="mt-4 space-y-4 text-base leading-relaxed text-text-secondary">{children}</div>;
}

function SubHeading({ children }: { children: React.ReactNode }) {
  return <h3 className="pt-2 text-lg font-semibold text-text-primary">{children}</h3>;
}

function Bullets({ items }: { items: React.ReactNode[] }) {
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

function Strong({ children }: { children: React.ReactNode }) {
  return <strong className="font-semibold text-text-primary">{children}</strong>;
}

function InlineLink({ to, children }: { to: string; children: React.ReactNode }) {
  return (
    <Link to={to} className="font-semibold text-accent hover:underline">
      {children}
    </Link>
  );
}

function MailLink({ children }: { children?: React.ReactNode }) {
  return (
    <a href={`mailto:${CONTACT_EMAIL}`} className="font-semibold text-accent hover:underline">
      {children ?? CONTACT_EMAIL}
    </a>
  );
}

function DataTable({ caption, rows }: { caption: string; rows: DataRow[] }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-border">
      <table className="w-full min-w-[40rem] border-collapse text-left text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead className="bg-bg-secondary text-text-primary">
          <tr>
            <th scope="col" className="px-4 py-3 font-semibold">
              Category
            </th>
            <th scope="col" className="px-4 py-3 font-semibold">
              What it includes
            </th>
            <th scope="col" className="px-4 py-3 font-semibold">
              Why we use it
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.category} className="border-t border-border align-top">
              <th scope="row" className="px-4 py-3 font-medium text-text-primary">
                {r.category}
              </th>
              <td className="px-4 py-3">{r.examples}</td>
              <td className="px-4 py-3">{r.purpose}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function PrivacyContent() {
  const [activeId, setActiveId] = useState<string>('introduction');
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
        <div className="grid grid-cols-1 gap-12 lg:grid-cols-[16rem_minmax(0,1fr)] lg:gap-16">
          {/* Desktop sticky TOC */}
          <aside className="hidden lg:block">
            <div className="sticky top-28">
              <p className="mb-4 text-sm font-semibold uppercase tracking-[0.18em] text-text-secondary">
                Table of Contents
              </p>
              <nav className="flex flex-col gap-1 border-l border-border" aria-label="Privacy Policy sections">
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

          {/* Main content */}
          <div className="max-w-3xl">
            {/* Mobile collapsible TOC */}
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
                  aria-label="Privacy Policy sections"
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

            {/* Page header */}
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={viewport}
              transition={{ duration: 0.5, ease: EASE }}
            >
              <p className="text-eyebrow font-semibold uppercase text-accent">Legal</p>
              <h1 className="mt-3 text-4xl font-bold leading-[1.15] tracking-tight text-text-primary md:text-5xl">
                Privacy Policy
              </h1>
              <p className="mt-4 text-sm text-text-secondary">Last updated: {LAST_UPDATED}</p>
            </motion.div>

            {/* Intro paragraph */}
            <div className="mt-8 rounded-2xl border border-border bg-bg-secondary p-6 text-base leading-relaxed text-text-secondary md:p-8">
              Vireek is an AI voice receptionist service for home service businesses, including HVAC,
              plumbing, roofing, electrical, and restoration companies. Vireek&apos;s AI receptionist
              &ldquo;Sarah&rdquo; answers business calls, records and processes conversations,
              qualifies leads, helps schedule appointments, and sends SMS confirmations. This policy
              explains, in plain language, what personal information is involved, why we handle it,
              who we share it with, how long we keep it, and what choices you have.
            </div>

            {/* At a glance */}
            <div className="mt-8 grid gap-4 sm:grid-cols-2">
              {AT_A_GLANCE.map((item) => (
                <div key={item.title} className="rounded-2xl border border-border bg-bg-secondary p-5">
                  <div className="flex items-center gap-3">
                    <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent/15 text-accent">
                      <item.icon size={18} />
                    </span>
                    <p className="text-base font-semibold text-text-primary">{item.title}</p>
                  </div>
                  <p className="mt-3 text-sm leading-relaxed text-text-secondary">{item.text}</p>
                </div>
              ))}
            </div>

            {/* Section 1 */}
            <div className="mt-14">
              <SectionHeading id="introduction" number="1" title="Introduction and Scope" />
              <SectionBody>
                <p>
                  Vireek (&ldquo;we,&rdquo; &ldquo;us,&rdquo; or &ldquo;our&rdquo;) provides an AI
                  voice receptionist service for home service businesses. This Privacy Policy explains
                  how we collect, use, share, retain, and protect information when you visit our
                  website, use our dashboard or mobile app, or interact with our service, including by
                  calling or texting a business that uses it.
                </p>
                <p>This policy applies to three groups of people:</p>
                <ul className="ml-1 space-y-2">
                  <li className="flex gap-3">
                    <span className="font-semibold text-text-primary">(a)</span>
                    <span>
                      <Strong>Business customers</Strong> who sign up for Vireek and use Sarah to
                      answer their incoming calls, along with the team members they invite.
                    </span>
                  </li>
                  <li className="flex gap-3">
                    <span className="font-semibold text-text-primary">(b)</span>
                    <span>
                      <Strong>End callers and homeowners</Strong> who call, text, or otherwise contact
                      a business that uses Vireek&apos;s AI receptionist &ldquo;Sarah.&rdquo;
                    </span>
                  </li>
                  <li className="flex gap-3">
                    <span className="font-semibold text-text-primary">(c)</span>
                    <span>
                      <Strong>Website visitors</Strong> who browse vireek.com, submit a form, or
                      contact us.
                    </span>
                  </li>
                </ul>
                <p>
                  This policy works together with our{' '}
                  <InlineLink to="/terms">Terms of Service</InlineLink>,{' '}
                  <InlineLink to="/cookies">Cookie Policy</InlineLink>,{' '}
                  <InlineLink to="/sms-terms">SMS Terms &amp; Conditions</InlineLink>,{' '}
                  <InlineLink to="/ai-disclosure">AI Call Disclosure</InlineLink>,{' '}
                  <InlineLink to="/call-recording-consent">Call Recording &amp; Consent Policy</InlineLink>
                  , and <InlineLink to="/data-retention">Data Retention &amp; Deletion Policy</InlineLink>.
                  Business customers also have a{' '}
                  <InlineLink to="/dpa">Data Processing Agreement</InlineLink> with us.
                </p>
              </SectionBody>
            </div>

            {/* Section 2 */}
            <SectionHeading id="our-role" number="2" title="Our Role: Controller and Service Provider" />
            <SectionBody>
              <p>
                Who is responsible for your information depends on the relationship. Understanding
                this tells you where to direct a request.
              </p>
              <Bullets
                items={[
                  <>
                    <Strong>When a business customer uses Sarah, the business is the one deciding why
                    caller information is collected.</Strong> For call recordings, transcripts, and
                    lead, job, and appointment details about that business&apos;s callers, Vireek acts
                    as a service provider or processor on the business&apos;s behalf and processes the
                    data only to deliver the service and follow the business&apos;s instructions. The
                    business is the controller of that data.
                  </>,
                  <>
                    <Strong>For our own account, billing, website, security, and product operations,
                    Vireek decides the purposes and acts as the controller</Strong> (or &ldquo;business&rdquo;
                    under U.S. state laws).
                  </>,
                ]}
              />
              <p>
                If you called a business that uses Vireek and want to see, correct, or delete what that
                business holds about you, you can start with the business itself. You can also submit a
                request to us through our <InlineLink to="/data-request">data request form</InlineLink>.
                We may forward it to the relevant business where that business controls the data, and
                we will tell you if we do.
              </p>
            </SectionBody>

            {/* Section 3 */}
            <SectionHeading id="information-we-collect" number="3" title="Information We Collect" />
            <SectionBody>
              <p>
                We collect information you give us directly, information created when you use or call
                through the service, and information collected automatically. We do not collect more
                than we need for the purposes described in this policy.
              </p>

              <SubHeading>From business customers</SubHeading>
              <DataTable caption="Information collected from business customers" rows={CUSTOMER_DATA} />

              <SubHeading>From end callers</SubHeading>
              <DataTable caption="Information collected from end callers" rows={CALLER_DATA} />
              <p>
                Callers are never required to give Sarah information, but without basic details
                (such as a name, address, and description of the problem) a business may be unable to
                book or dispatch a job.
              </p>

              <SubHeading>Collected automatically</SubHeading>
              <DataTable caption="Information collected automatically" rows={AUTO_DATA} />

              <SubHeading>Information from other sources</SubHeading>
              <Bullets
                items={[
                  'Business customers, who may share caller or customer details with us so that Sarah can recognize returning contacts or complete a booking.',
                  'Integrations that a business customer chooses to connect (for example calendar, CRM, or accounting tools), limited to what the business configures.',
                  'Service providers, such as our payment processor confirming that a payment succeeded or failed.',
                ]}
              />

              <SubHeading>Sensitive information</SubHeading>
              <p>
                We do not ask for sensitive categories of information such as government ID numbers,
                health information, or precise financial account numbers. Callers sometimes volunteer
                such details in conversation. We treat everything in a call with the same safeguards,
                and we encourage callers not to share sensitive details with Sarah. Account login
                credentials are used only to provide the service.
              </p>
            </SectionBody>

            {/* Section 4 — Callout */}
            <div className="mt-10">
              <SectionHeading
                id="call-recording-ai-processing"
                number="4"
                title="Call Recording and AI Processing Disclosure"
              />
              <div className="mt-5">
                <CalloutCard icon={AlertTriangle}>
                  <div className="space-y-4 text-base leading-relaxed text-text-secondary">
                    <p>
                      Calls handled by Sarah are <Strong>recorded and processed by AI technologies</Strong>,
                      including speech-to-text and natural language understanding, to answer, qualify,
                      route, and assist with customer calls.
                    </p>
                    <p>
                      Sarah is an automated AI system, not a human. Where required by applicable law,
                      callers are told at the start of the call that they are speaking with an
                      automated AI system and that the call may be recorded. See our{' '}
                      <InlineLink to="/ai-disclosure">AI Call Disclosure</InlineLink> and{' '}
                      <InlineLink to="/call-recording-consent">Call Recording &amp; Consent Policy</InlineLink>{' '}
                      for details.
                    </p>
                    <p>
                      Vireek uses third-party AI voice infrastructure, telephony, and language-model
                      providers to operate the service. Call audio and transcripts may be processed by
                      these providers under their own privacy and security obligations and under
                      agreements with Vireek that limit how they may use the data. Vireek maintains
                      appropriate safeguards for protecting this information. The providers we use
                      are listed on our <InlineLink to="/subprocessors">Sub-processors</InlineLink> page.
                    </p>
                    <div className="rounded-xl border border-accent/30 bg-accent/[0.06] px-4 py-3">
                      <p>
                        <Strong>Business customer responsibility:</Strong> Vireek&apos;s business
                        customers are responsible for complying with applicable call recording consent
                        laws in their operating locations, including two-party (all-party) consent
                        states such as California.
                      </p>
                    </div>
                  </div>
                </CalloutCard>
              </div>

              <SectionBody>
                <SubHeading>What this means in practice</SubHeading>
                <Bullets
                  items={[
                    <>
                      <Strong>What is created:</Strong> an audio recording, a transcript, an
                      AI-generated summary, and any lead, job, or appointment record resulting from the
                      call.
                    </>,
                    <>
                      <Strong>Who can see it:</Strong> authorized users on the business customer&apos;s
                      account, and Vireek personnel only where they have a defined need, such as
                      support, security, or troubleshooting.
                    </>,
                    <>
                      <Strong>Declining recording:</Strong> a caller who objects to being recorded in a
                      jurisdiction that requires consent should not be recorded for that call.
                      Businesses are expected to offer a fallback, such as a callback, a message, or a
                      transfer to a person.
                    </>,
                    <>
                      <Strong>Not an emergency service:</Strong> Sarah cannot dispatch emergency
                      services. If there is an emergency, hang up and contact your local emergency
                      number.
                    </>,
                    <>
                      <Strong>No automated decisions with legal effect:</Strong> Sarah helps answer,
                      route, and schedule. She does not make decisions about a caller that produce
                      legal or similarly significant effects, and a business can always follow up with
                      a person.
                    </>,
                  ]}
                />
              </SectionBody>
            </div>

            {/* Section 5 */}
            <SectionHeading id="mobile-app" number="5" title="Mobile App and Field Team Data" />
            <SectionBody>
              <p>
                If you use the Vireek mobile app as part of a business customer&apos;s team (for
                example as a technician or dispatcher), the app handles the following information. We
                do not use any of it to track you across other companies&apos; apps or websites.
              </p>
              <DataTable caption="Information handled by the Vireek mobile app" rows={MOBILE_DATA} />
              <Bullets
                items={[
                  'Location, camera, photo, and microphone access are optional and requested when you use the related feature. You can turn them off in your device settings, and the rest of the app keeps working.',
                  'The app does not request background location access. Trip sharing with dispatch is tied to a visible, persistent notification while a trip is active.',
                  <>
                    You can delete your account from within the app under Settings &rarr; Security
                    &rarr; Delete my account, or submit a request through our{' '}
                    <InlineLink to="/data-request">data request form</InlineLink>.
                  </>,
                ]}
              />
              <p>
                Data created by team members for a business (such as job notes and photos) forms part
                of that business&apos;s records. Where required, the business as the controller
                decides how that content is used and for how long it is kept, within the limits of
                this policy.
              </p>
            </SectionBody>

            {/* Section 6 */}
            <SectionHeading id="how-we-use-information" number="6" title="How We Use Information" />
            <SectionBody>
              <p>We use the information we collect for the following purposes:</p>
              <Bullets
                items={[
                  <>
                    <Strong>Providing the service:</Strong> answering, routing, qualifying, and
                    booking appointments; creating lead and job records; showing business customers
                    what happened on a call; running integrations they enable.
                  </>,
                  <>
                    <Strong>Sending SMS confirmations</Strong> and other appointment-related messages
                    on behalf of business customers.
                  </>,
                  <>
                    <Strong>Account management and customer support:</Strong> creating accounts,
                    authenticating users, onboarding, and responding to questions and requests.
                  </>,
                  <>
                    <Strong>Billing and payments:</Strong> processing subscriptions, invoicing,
                    preventing payment fraud, and keeping financial records.
                  </>,
                  <>
                    <Strong>Security, reliability, and abuse prevention:</Strong> monitoring for
                    unauthorized access, spam, and fraud; diagnosing errors; maintaining backups;
                    investigating incidents.
                  </>,
                  <>
                    <Strong>Quality review and troubleshooting:</Strong> reviewing calls where needed to
                    fix problems and resolve disputes.
                  </>,
                  <>
                    <Strong>Improving AI call handling quality,</Strong> but only through aggregated
                    and anonymized data that cannot reasonably identify a person or a business.
                  </>,
                  <>
                    <Strong>Communications about the service:</Strong> product notices, security
                    alerts, policy updates, and, where permitted, marketing emails to business
                    contacts, which you can opt out of at any time.
                  </>,
                  <>
                    <Strong>Legal compliance and protection of rights:</Strong> meeting legal
                    obligations, responding to lawful requests, enforcing our terms, and establishing
                    or defending legal claims.
                  </>,
                ]}
              />
              <SubHeading>Legal bases (where GDPR or similar laws apply)</SubHeading>
              <p>
                Where the GDPR, UK GDPR, or a similar law applies to our own processing as a
                controller, we rely on: performance of a contract (to provide the service you asked
                for); our legitimate interests (such as security, fraud prevention, product
                improvement, and running our business, balanced against your rights); compliance with
                legal obligations; and your consent where required (for example for non-essential
                cookies or certain marketing). Where you have given consent, you can withdraw it at
                any time without affecting earlier processing.
              </p>
              <SubHeading>What we do not do</SubHeading>
              <Bullets
                items={[
                  'We do not sell personal information or call recordings.',
                  'We do not share personal information for cross-context behavioral advertising.',
                  'We do not use call content to build advertising profiles.',
                ]}
              />
            </SectionBody>

            {/* Section 7 — Callout */}
            <div className="mt-10">
              <SectionHeading id="sms-consent" number="7" title="SMS / Text Messaging Consent" />
              <div className="mt-5">
                <CalloutCard icon={MessageSquareText} label="SMS Program Details">
                  <div className="space-y-4 text-base leading-relaxed text-text-secondary">
                    <p>
                      Vireek sends SMS confirmations related <Strong>only</Strong> to service
                      appointments on behalf of business customers.
                    </p>
                    <ul className="ml-1 space-y-2">
                      <li>• Message frequency varies depending on your appointment activity.</li>
                      <li>• Message and data rates may apply.</li>
                      <li>
                        • Reply <Strong>STOP</Strong> at any time to opt out of SMS messages. You may
                        receive one final message confirming your opt-out.
                      </li>
                      <li>
                        • Reply <Strong>HELP</Strong> for help, or contact us at <MailLink />.
                      </li>
                      <li>
                        • SMS opt-in information and phone numbers collected for SMS are never shared
                        with third parties for marketing purposes.
                      </li>
                      <li>
                        • Full program terms:{' '}
                        <InlineLink to="/sms-terms">SMS Terms &amp; Conditions</InlineLink>
                      </li>
                    </ul>
                  </div>
                </CalloutCard>
              </div>
            </div>

            {/* Section 8 */}
            <SectionHeading
              id="how-we-share-information"
              number="8"
              title="How We Share Information"
            />
            <SectionBody>
              <p>
                We share personal information only as described below, and only to the extent needed
                for the stated purpose.
              </p>
              <Bullets
                items={[
                  <>
                    <Strong>The business customer Sarah is answering for.</Strong> Caller information
                    must be shared with the relevant contractor to provide the requested service. The
                    business then handles it under its own privacy practices.
                  </>,
                  <>
                    <Strong>AI voice, telephony, and language-model providers</Strong> that process
                    call audio, transcripts, and text prompts to run Sarah. Not every provider
                    receives audio; some receive only text.
                  </>,
                  <>
                    <Strong>Hosting and infrastructure providers</Strong> that store and serve our
                    database, backend, and website.
                  </>,
                  <>
                    <Strong>Payment processors</Strong> that handle card and bank details for billing.
                  </>,
                  <>
                    <Strong>Messaging and email providers</Strong> that deliver SMS and transactional
                    email.
                  </>,
                  <>
                    <Strong>Analytics and monitoring providers</Strong> that measure website usage
                    (only with your consent where required) and detect errors, with personal
                    information stripped from browser error reports.
                  </>,
                  <>
                    <Strong>CRM, calendar, accounting, and other integrations</Strong> that a business
                    customer chooses to connect.
                  </>,
                  <>
                    <Strong>Professional advisers,</Strong> such as lawyers, auditors, and insurers,
                    under confidentiality obligations.
                  </>,
                  <>
                    <Strong>Legal and compliance authorities</Strong> when required by law, subpoena,
                    or court order, or to protect the rights, safety, or property of Vireek, our
                    customers, or others.
                  </>,
                  <>
                    <Strong>Business transfer situations</Strong> such as an acquisition, merger,
                    financing, or sale of assets. We would require the recipient to honor this policy
                    or give you notice of any material change.
                  </>,
                  <>
                    <Strong>With your direction or consent,</Strong> for example when you ask us to
                    connect an integration.
                  </>,
                ]}
              />
              <p>
                We also share aggregated or de-identified information that cannot reasonably identify
                you or a business. Service providers may use personal information only to perform
                services for us and are bound by contract to protect it. The current list of
                sub-processors, what each does, and where it operates is published on our{' '}
                <InlineLink to="/subprocessors">Sub-processors page</InlineLink>.
              </p>
              <div className="mt-5 rounded-xl border border-border bg-bg-tertiary px-5 py-4">
                <p className="text-base font-semibold text-text-primary">
                  Vireek never sells personal data to third parties for advertising purposes.
                </p>
              </div>
            </SectionBody>

            {/* Section 9 */}
            <SectionHeading id="cookies-analytics" number="9" title="Cookies, Analytics and Privacy Signals" />
            <SectionBody>
              <p>
                We use cookies and similar technologies to keep you signed in, remember your
                preferences, protect against abuse, and, only if you accept analytics cookies, measure
                how the website is used. Essential cookies are always on because the site cannot work
                without them. Everything else is controlled by the cookie banner, and you can change
                your choice at any time. Our <InlineLink to="/cookies">Cookie Policy</InlineLink>{' '}
                lists the cookies we use, why, and for how long.
              </p>
              <Bullets
                items={[
                  <>
                    <Strong>Global Privacy Control (GPC) and Do Not Track:</Strong> we record whether
                    a GPC or Do Not Track signal was present when you made your cookie choice. We treat
                    a GPC signal as a request to opt out of the sale or sharing of personal
                    information. Because we do not sell or share personal information for
                    cross-context behavioral advertising, there is nothing further to opt out of.
                  </>,
                  <>
                    <Strong>Analytics:</Strong> Google Analytics is only active if you accept
                    analytics cookies.
                  </>,
                  <>
                    <Strong>Your browser:</Strong> you can also block or delete cookies in your browser
                    settings, though parts of the service may not work properly without essential
                    cookies.
                  </>,
                ]}
              />
            </SectionBody>

            {/* Section 10 */}
            <SectionHeading
              id="international-transfers"
              number="10"
              title="International Data Transfers"
            />
            <SectionBody>
              <p>
                Vireek is operated from the United States, and our core infrastructure and providers
                are primarily located in the United States. If you access the service from outside the
                United States, your information will be transferred to, stored, and processed in the
                United States and potentially other countries where our providers operate, which may
                have data protection laws different from those where you live.
              </p>
              <p>
                Where the law requires a transfer mechanism, we rely on appropriate safeguards, such as
                standard contractual clauses described in our{' '}
                <InlineLink to="/dpa">Data Processing Agreement</InlineLink>. The location of each
                sub-processor is shown on the <InlineLink to="/subprocessors">Sub-processors page</InlineLink>.
              </p>
            </SectionBody>

            {/* Section 11 */}
            <SectionHeading id="data-retention" number="11" title="Data Retention" />
            <SectionBody>
              <p>
                We keep personal information only as long as we need it for the purposes described
                here, or as the law requires. Unless a business customer configures a shorter period or
                the law requires a longer one:
              </p>
              <ul className="ml-1 space-y-2">
                <li>
                  • <Strong>Call recordings and transcripts:</Strong> retained for{' '}
                  <Strong>12 months</Strong> from the date of the call to support quality review,
                  troubleshooting, and dispute resolution, then deleted or anonymized.
                </li>
                <li>
                  • <Strong>Call summaries, lead, job, and appointment records:</Strong> kept for the
                  life of the business customer&apos;s subscription because they are part of that
                  business&apos;s records.
                </li>
                <li>
                  • <Strong>Account and profile data:</Strong> kept for the life of the account.
                </li>
                <li>
                  • <Strong>Billing and tax records:</Strong> kept as long as tax, accounting, and
                  payment-network rules require, which is commonly several years.
                </li>
                <li>
                  • <Strong>Security and audit logs:</Strong> kept for a limited period needed for
                  security, abuse prevention, and incident investigation.
                </li>
                <li>
                  • <Strong>Support correspondence:</Strong> kept while needed to resolve the request
                  and for a reasonable period afterwards.
                </li>
                <li>
                  • <Strong>Marketing and consent records:</Strong> kept until you unsubscribe, plus
                  the minimum period needed to prove consent or honor your opt-out.
                </li>
              </ul>
              <SubHeading>After cancellation</SubHeading>
              <p>
                Business account information is retained during the subscription period and for a
                reasonable period after cancellation for legal and business purposes. After an account
                closes, we delete or anonymize customer data within a reasonable period, except for
                data we must keep by law. Deleted data may remain in encrypted backups for a limited
                time until those backups are overwritten in the normal cycle. Backup copies are not
                used for any other purpose.
              </p>
              <SubHeading>Legal holds</SubHeading>
              <p>
                If we receive valid legal process or reasonably expect litigation or a regulatory
                investigation, we may pause deletion of the relevant data until the matter is resolved.
              </p>
              <p>
                For the full schedule and how deletion is carried out, see our{' '}
                <InlineLink to="/data-retention">Data Retention &amp; Deletion Policy</InlineLink>.
              </p>
            </SectionBody>

            {/* Section 12 */}
            <SectionHeading id="your-rights" number="12" title="Your Rights and Choices" />
            <SectionBody>
              <p>Depending on where you live, you may have the following rights:</p>
              <Bullets
                items={[
                  <>
                    <Strong>Access / know:</Strong> ask what personal information we hold about you and
                    how we use and share it, and get a copy.
                  </>,
                  <>
                    <Strong>Correction:</Strong> ask us to fix inaccurate or incomplete information.
                  </>,
                  <>
                    <Strong>Deletion:</Strong> ask us to delete your personal information, subject to
                    legal exceptions.
                  </>,
                  <>
                    <Strong>Portability:</Strong> receive your information in a commonly used format
                    where the law provides this right.
                  </>,
                  <>
                    <Strong>Objection and restriction:</Strong> object to or ask us to limit certain
                    processing, including processing based on our legitimate interests.
                  </>,
                  <>
                    <Strong>Withdraw consent:</Strong> where processing relies on consent, withdraw it
                    at any time.
                  </>,
                  <>
                    <Strong>Opt out of sale or sharing, and limit use of sensitive information:</Strong>{' '}
                    Vireek does not sell personal data or share it for cross-context behavioral
                    advertising, so there is nothing to opt out of in that regard. We use sensitive
                    personal information only as needed to provide the service.
                  </>,
                  <>
                    <Strong>Non-discrimination:</Strong> we will not deny you service, charge a
                    different price, or provide a different level of service because you exercised a
                    privacy right.
                  </>,
                  <>
                    <Strong>Stop messages:</Strong> SMS recipients can opt out by replying STOP, and
                    you can unsubscribe from marketing emails using the link in the email.
                  </>,
                ]}
              />
              <SubHeading>California and other U.S. states</SubHeading>
              <p>
                California residents have additional rights under the CCPA/CPRA. See our{' '}
                <InlineLink to="/ccpa">California Privacy Rights</InlineLink> page for full details,
                including the categories of information we collect. Residents of other U.S. states with
                comprehensive privacy laws may have similar rights, and we honor them as described here.
                If we decline a request, you may ask us to explain our decision, and where your state
                law provides, to appeal it by replying to our response.
              </p>
              <SubHeading>EEA, UK, and similar jurisdictions</SubHeading>
              <p>
                If GDPR or similar law applies to you, you also have the right to lodge a complaint with
                your local data protection authority. We would appreciate the chance to address your
                concern first, so please contact us.
              </p>
              <SubHeading>How to make a request</SubHeading>
              <Bullets
                items={[
                  <>
                    Use our <InlineLink to="/data-request">data request form</InlineLink>: choose
                    access, delete, or correct, and verify your email with a one-time code.
                  </>,
                  <>
                    Or email <MailLink /> with &ldquo;Privacy Request&rdquo; in the subject line.
                  </>,
                  'We verify your identity before acting, to protect your data from false requests. You may use an authorized agent, and we may ask for proof of their authority.',
                  'We respond within the time required by applicable law (for example one month under the GDPR and 45 days under the CCPA, each subject to permitted extensions). We may decline or limit a request where an exception applies, such as a legal duty to retain data, the defense of legal claims, or the rights of others, and we will tell you why.',
                  'There is no charge for a request unless it is manifestly unfounded or excessive, where the law allows.',
                ]}
              />
            </SectionBody>

            {/* Section 13 */}
            <SectionHeading id="data-security" number="13" title="Data Security" />
            <SectionBody>
              <p>
                Vireek uses reasonable technical and organizational security measures to protect your
                information, including:
              </p>
              <Bullets
                items={[
                  'Encryption of data in transit between your device and our services.',
                  'Encrypted backups.',
                  'Access controls so that data is available per account only to authorized users, with Vireek personnel access limited to a defined need.',
                  'Stripping of personal information from browser error reports before they leave your browser.',
                  'Monitoring, alerting, and an incident response process.',
                  'Contractual security and confidentiality obligations on our service providers.',
                ]}
              />
              <p>
                Learn more on our <InlineLink to="/security">Security</InlineLink> and{' '}
                <InlineLink to="/trust">Trust Center</InlineLink> pages.
              </p>
              <p>
                However, no internet-based system can guarantee 100% security. We continuously work to
                improve our safeguards, but we cannot guarantee absolute security of your information.
                You can help by using a strong, unique password, keeping your credentials private, and
                telling us right away if you suspect unauthorized access. If a breach affects your
                personal information, we will notify you and the relevant authorities as required by
                applicable law.
              </p>
            </SectionBody>

            {/* Section 14 */}
            <SectionHeading id="childrens-privacy" number="14" title="Children's Privacy" />
            <SectionBody>
              <p>
                Vireek is not directed toward children under 16. We do not knowingly collect personal
                information from children. Consumer-facing forms that we provide, such as public
                booking and customer service request forms, ask the person submitting them to confirm
                that they meet this minimum age.
              </p>
              <p>
                If you believe a child has provided us with personal information, please contact us
                through our <InlineLink to="/data-request">data request form</InlineLink> or at{' '}
                <MailLink /> and we will take steps to delete it.
              </p>
            </SectionBody>

            {/* Section 15 */}
            <SectionHeading id="third-party-links" number="15" title="Third-Party Links and Integrations" />
            <SectionBody>
              <p>
                Our website and dashboard may link to third-party sites, and business customers can
                connect third-party services. Those third parties have their own privacy practices,
                which we do not control and this policy does not cover. When you connect an integration
                you authorize us to exchange the data described in that integration with the third
                party. You can disconnect an integration from your dashboard at any time. We encourage
                you to read the privacy policy of any site or service you use.
              </p>
            </SectionBody>

            {/* Section 16 */}
            <SectionHeading id="changes-to-policy" number="16" title="Changes to This Policy" />
            <SectionBody>
              <p>
                We may update this Privacy Policy from time to time to reflect changes in our
                practices, technology, or legal requirements. The updated date will always appear at
                the top of this page. Material changes will be communicated to business customers by
                email, and where the law requires, we will seek your consent. Your continued use of the
                service after an update takes effect means you accept the updated policy, to the extent
                the law allows.
              </p>
            </SectionBody>

            {/* Section 17 */}
            <SectionHeading id="contact-us" number="17" title="Contact Us" />
            <SectionBody>
              <p>
                Questions about this policy or your privacy? Email us and we&apos;ll get back to you.
                For access, correction, or deletion requests, the fastest route is our{' '}
                <InlineLink to="/data-request">data request form</InlineLink>.
              </p>
              <div className="mt-2 flex items-center gap-3">
                <Mail size={18} className="text-accent" />
                <a
                  href={`mailto:${CONTACT_EMAIL}`}
                  className="text-lg font-semibold text-accent hover:underline"
                >
                  {CONTACT_EMAIL}
                </a>
              </div>
              <p>
                You can also reach us through our <InlineLink to="/contact">contact page</InlineLink>.
              </p>
            </SectionBody>

            {/* Cross-links */}
            <div className="mt-12 rounded-2xl border border-border bg-bg-secondary p-6 md:p-8">
              <p className="text-sm font-semibold uppercase tracking-[0.18em] text-text-secondary">
                Related
              </p>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {[
                  { to: '/terms', label: 'Terms of Service' },
                  { to: '/ccpa', label: 'California Privacy Rights' },
                  { to: '/cookies', label: 'Cookie Policy' },
                  { to: '/sms-terms', label: 'SMS Terms & Conditions' },
                  { to: '/ai-disclosure', label: 'AI Call Disclosure' },
                  { to: '/call-recording-consent', label: 'Call Recording & Consent' },
                  { to: '/data-retention', label: 'Data Retention & Deletion' },
                  { to: '/subprocessors', label: 'Sub-processors' },
                  { to: '/dpa', label: 'Data Processing Agreement' },
                  { to: '/data-request', label: 'Submit a data request' },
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
