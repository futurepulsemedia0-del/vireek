import { useEffect, useState, type ReactNode } from 'react';
import { motion } from 'framer-motion';
import { ChevronDown, Globe, Mail } from 'lucide-react';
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
  { id: 'introduction', number: '1', title: 'Introduction & Relationship to the DPA' },
  { id: 'definitions', number: '2', title: 'Definitions' },
  { id: 'roles-of-parties', number: '3', title: 'Roles of the Parties' },
  { id: 'details-of-processing', number: '4', title: 'Details of the Processing' },
  { id: 'instructions', number: '5', title: 'Instructions and Controller Responsibilities' },
  { id: 'confidentiality', number: '6', title: 'Confidentiality and Personnel' },
  { id: 'security-measures', number: '7', title: 'Security Measures' },
  { id: 'transfer-mechanism', number: '8', title: 'International Transfer Mechanism' },
  { id: 'sub-processors', number: '9', title: 'Sub-processors' },
  { id: 'data-subject-rights', number: '10', title: 'Data Subject Rights Under GDPR' },
  { id: 'regulatory-assistance', number: '11', title: 'Assistance With DPIAs and Regulators' },
  { id: 'breach-notification', number: '12', title: 'Breach Notification' },
  { id: 'deletion-return', number: '13', title: 'Deletion and Return of Data' },
  { id: 'audits', number: '14', title: 'Audits and Compliance Information' },
  { id: 'transfer-impact', number: '15', title: 'Transfer Impact Assessment and Government Access' },
  { id: 'liability', number: '16', title: 'Liability and Governing Terms' },
  { id: 'requesting-a-copy', number: '17', title: 'Requesting a Signed Copy' },
  { id: 'changes', number: '18', title: 'Changes to This Addendum' },
  { id: 'contact-us', number: '19', title: 'Contact Us' },
];

const PROCESSING_DETAILS: { label: string; value: ReactNode }[] = [
  {
    label: 'Subject matter',
    value: 'Provision of the Vireek AI voice receptionist service to the Controller under the underlying agreement.',
  },
  {
    label: 'Duration',
    value: 'For as long as Vireek provides the service to the Controller, plus the period needed to delete or return data under Section 13.',
  },
  {
    label: 'Nature and purpose',
    value: 'Answering, transcribing, and summarizing inbound calls; detecting emergencies and routing live transfers; booking, scheduling, and job and lead management; and sending SMS and email notifications on the Controller’s behalf.',
  },
  {
    label: 'Categories of data subjects',
    value: 'Callers and other people who contact the Controller through the service (for example homeowners and customers), and members of the Controller’s team who use the service.',
  },
  {
    label: 'Categories of personal data',
    value: 'Names, phone numbers, email addresses, and service addresses; call audio recordings, transcripts, and summaries; the details a caller gives about a service request; appointment, lead, and job records; message content and delivery status; and account and usage data of the Controller’s team members.',
  },
  {
    label: 'Special categories of data',
    value: 'The service is not designed to collect special categories of personal data. A caller may mention such information unprompted. If that happens, Vireek protects it with the same measures as all other personal data.',
  },
  {
    label: 'Retention',
    value: (
      <>
        Call recordings and transcripts are kept for 12 months unless the Controller sets a shorter period or
        the law requires a longer one. See the{' '}
        <Link to="/data-retention" className="font-semibold text-accent hover:underline">
          Data Retention &amp; Deletion Policy
        </Link>
        .
      </>
    ),
  },
];

function CalloutCard({ icon: Icon, children }: { icon: typeof Globe; children: ReactNode }) {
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
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-accent">
            EU / UK / Swiss Data
          </p>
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

export function GdprDpaContent() {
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
        <div className="grid gap-12 lg:grid-cols-[16rem_1fr] lg:gap-16">
          <aside className="hidden lg:block">
            <div className="sticky top-28">
              <p className="mb-4 text-sm font-semibold uppercase tracking-[0.18em] text-text-secondary">
                Table of Contents
              </p>
              <nav className="flex flex-col gap-1 border-l border-border" aria-label="GDPR addendum sections">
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
                  aria-label="GDPR addendum sections"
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
                EU/UK GDPR Data Processing Addendum
              </h1>
              <p className="mt-4 text-sm text-text-secondary">Last updated: {LAST_UPDATED}</p>
            </motion.div>

            {/* 1 */}
            <div className="mt-10">
              <SectionHeading id="introduction" number="1" title="Introduction & Relationship to the DPA" />
              <SectionBody>
                <p>
                  This addendum applies specifically to personal data protected by the EU General Data
                  Protection Regulation (&ldquo;GDPR&rdquo;), the UK GDPR, or the Swiss Federal Act on Data
                  Protection. It supplements &mdash; and does not replace &mdash; our general{' '}
                  <InlineLink to="/dpa">Data Processing Agreement</InlineLink> (the &ldquo;DPA&rdquo;), which
                  forms part of the agreement between Vireek and the business customer. Where a conflict exists
                  between the two for EU/UK/Swiss personal data, this addendum controls.
                </p>
                <p>
                  If the Standard Contractual Clauses apply under Section 8 and conflict with this addendum, the
                  Standard Contractual Clauses prevail. Order of precedence for EU/UK/Swiss personal data: the
                  Standard Contractual Clauses (and UK Addendum, where they apply), then this addendum, then the
                  DPA, then the Terms of Service.
                </p>
              </SectionBody>
            </div>

            {/* 2 */}
            <SectionHeading id="definitions" number="2" title="Definitions" />
            <SectionBody>
              <p>
                Terms such as &ldquo;controller,&rdquo; &ldquo;processor,&rdquo; &ldquo;personal data,&rdquo;
                &ldquo;processing,&rdquo; &ldquo;data subject,&rdquo; &ldquo;personal data breach,&rdquo; and
                &ldquo;supervisory authority&rdquo; have the meanings given in the GDPR. In addition:
              </p>
              <Bullets
                items={[
                  <>
                    <Strong>&ldquo;Controller&rdquo;</Strong> means the business customer that uses the Vireek
                    service, and <Strong>&ldquo;Vireek&rdquo;</Strong> or <Strong>&ldquo;Processor&rdquo;</Strong>{' '}
                    means the Vireek entity that provides it.
                  </>,
                  <>
                    <Strong>&ldquo;Restricted Transfer&rdquo;</Strong> means a transfer of personal data from the
                    EU, UK, or Switzerland to a country that has not received an adequacy decision or an
                    equivalent determination.
                  </>,
                  <>
                    <Strong>&ldquo;SCCs&rdquo;</Strong> means the European Commission&apos;s Standard Contractual
                    Clauses for transfers to third countries, and{' '}
                    <Strong>&ldquo;UK Addendum&rdquo;</Strong> means the UK International Data Transfer Addendum
                    to those clauses.
                  </>,
                  <>
                    <Strong>&ldquo;Sub-processor&rdquo;</Strong> means a third party engaged by Vireek to process
                    personal data on the Controller&apos;s behalf.
                  </>,
                ]}
              />
              <p>
                For Swiss personal data, references to the GDPR include the Swiss Federal Act on Data Protection,
                and references to the supervisory authority include the Swiss Federal Data Protection and
                Information Commissioner.
              </p>
            </SectionBody>

            {/* 3 */}
            <SectionHeading id="roles-of-parties" number="3" title="Roles of the Parties" />
            <SectionBody>
              <p>
                For personal data subject to the GDPR, the Controller remains the data controller and Vireek acts
                as processor, processing personal data only on the Controller&apos;s documented instructions as
                described in the main DPA and this addendum.
              </p>
              <p>
                Vireek acts as an independent controller only for its own account administration, billing,
                security, and website operations. Those activities are described in our{' '}
                <InlineLink to="/privacy">Privacy Policy</InlineLink> and are outside this addendum.
              </p>
            </SectionBody>

            {/* 4 */}
            <SectionHeading id="details-of-processing" number="4" title="Details of the Processing" />
            <SectionBody>
              <p>
                This section describes the processing, as required by Article 28(3) of the GDPR and as the
                description of transfer for the SCCs.
              </p>
              <div className="overflow-x-auto rounded-xl border border-border">
                <table className="w-full min-w-[34rem] border-collapse text-left text-sm">
                  <caption className="sr-only">Details of the processing of personal data</caption>
                  <tbody>
                    {PROCESSING_DETAILS.map((r) => (
                      <tr key={r.label} className="border-t border-border first:border-t-0 align-top">
                        <th scope="row" className="w-1/3 bg-bg-secondary px-4 py-3 font-semibold text-text-primary">
                          {r.label}
                        </th>
                        <td className="px-4 py-3">{r.value}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </SectionBody>

            {/* 5 */}
            <SectionHeading id="instructions" number="5" title="Instructions and Controller Responsibilities" />
            <SectionBody>
              <p>
                Vireek processes personal data only on the Controller&apos;s documented instructions, which are
                the underlying agreement, this addendum, the DPA, and the Controller&apos;s configuration and use
                of the service. If Vireek believes an instruction infringes the GDPR or other data protection law,
                it will tell the Controller, and may pause the affected processing until the Controller confirms
                or changes the instruction. Vireek will also process personal data where applicable law requires
                it, and will tell the Controller first unless the law prohibits that.
              </p>
              <p>The Controller is responsible for:</p>
              <Bullets
                items={[
                  'Having a lawful basis for the processing, including for recording calls and for any use of an AI voice system, and giving the notices and obtaining the consents that the law requires from callers. See our Call Recording & Consent Policy and AI Call Disclosure.',
                  'The accuracy and lawfulness of the instructions it gives and of the personal data it asks Vireek to process.',
                  'Configuring the service, including retention settings, greetings, and recording fallbacks, in line with the law that applies to its callers and locations.',
                  'Not instructing Vireek to collect special categories of personal data unless it has a lawful basis and has told Vireek in writing.',
                ]}
              />
            </SectionBody>

            {/* 6 */}
            <SectionHeading id="confidentiality" number="6" title="Confidentiality and Personnel" />
            <SectionBody>
              <p>
                Vireek makes sure that people authorized to process personal data are bound by confidentiality
                obligations, and limits access to those who need it to provide the service, such as for support,
                security, and troubleshooting.
              </p>
            </SectionBody>

            {/* 7 */}
            <SectionHeading id="security-measures" number="7" title="Security Measures" />
            <SectionBody>
              <p>
                Vireek maintains technical and organizational measures appropriate to the risk, as described in
                the DPA, including:
              </p>
              <Bullets
                items={[
                  'Encryption of personal data in transit and at rest.',
                  'Role-based access controls and least-privilege access to production systems.',
                  'Logging and monitoring of access to personal data.',
                  'Regular review of security practices as the service evolves.',
                ]}
              />
              <p>
                More about our practices is on the <InlineLink to="/security">Security</InlineLink> and{' '}
                <InlineLink to="/trust">Trust Center</InlineLink> pages.
              </p>
            </SectionBody>

            {/* 8 */}
            <div className="mt-10">
              <SectionHeading id="transfer-mechanism" number="8" title="International Transfer Mechanism" />
              <div className="mt-5">
                <CalloutCard icon={Globe}>
                  <div className="space-y-4 text-base leading-relaxed text-text-secondary">
                    <p>
                      Where personal data originating in the EU, UK, or Switzerland is transferred to a country
                      that has not received an adequacy decision, the transfer is governed by the{' '}
                      <strong className="text-text-primary">
                        European Commission&apos;s Standard Contractual Clauses (&ldquo;SCCs&rdquo;)
                      </strong>
                      , incorporated by reference into this addendum, together with the UK International Data
                      Transfer Addendum where applicable.
                    </p>
                    <p>
                      Enterprise customers who need the fully executed SCC annexes for their own records can
                      request them using the contact details below.
                    </p>
                  </div>
                </CalloutCard>
              </div>
              <SectionBody>
                <Bullets
                  items={[
                    <>
                      <Strong>Which module:</Strong> the SCCs apply as controller-to-processor clauses, with the
                      Controller as data exporter and Vireek as data importer. Where Vireek engages a
                      Sub-processor for a Restricted Transfer, it puts in place the equivalent processor-to-
                      processor terms.
                    </>,
                    <>
                      <Strong>Options, law, and forum:</Strong> the choices the SCCs leave open, including
                      governing law and competent courts, and the annexes (description of transfer, security
                      measures, and sub-processors) are set out in the executed annexes available on request.
                      Section 4 and the Sub-processor list serve as the description of transfer and the list of
                      sub-processors.
                    </>,
                    <>
                      <Strong>UK and Switzerland:</Strong> for UK transfers the UK Addendum applies, and for Swiss
                      transfers the SCCs apply with the adaptations needed for Swiss law, including the Swiss
                      Federal Data Protection and Information Commissioner as the competent authority.
                    </>,
                    <>
                      <Strong>Change in law:</Strong> if a transfer mechanism is invalidated or replaced, the
                      parties will work together in good faith to put an alternative lawful mechanism in place.
                    </>,
                  ]}
                />
              </SectionBody>
            </div>

            {/* 9 */}
            <SectionHeading id="sub-processors" number="9" title="Sub-processors" />
            <SectionBody>
              <p>
                The Controller gives Vireek general authorization to engage Sub-processors. Vireek&apos;s current
                list of sub-processors, including those that may process EU/UK/Swiss personal data, is published
                on our <InlineLink to="/subprocessors">Sub-processor List</InlineLink>. Vireek imposes data
                protection obligations on each sub-processor that are no less protective than those in this
                addendum, remains responsible for each Sub-processor&apos;s performance of them, and will notify
                Controllers of any material change to that list.
              </p>
              <p>
                For an intended addition or replacement, Vireek gives the Controller the opportunity to object on
                reasonable data protection grounds. If the parties cannot resolve the objection, the Controller
                may stop using the affected part of the service, as set out in the DPA and the underlying
                agreement.
              </p>
            </SectionBody>

            {/* 10 */}
            <SectionHeading id="data-subject-rights" number="10" title="Data Subject Rights Under GDPR" />
            <SectionBody>
              <p>
                Taking into account the nature of the processing, Vireek will assist the Controller, by
                appropriate technical and organizational measures, in fulfilling its obligation to respond to
                requests from data subjects exercising their GDPR rights (access, rectification, erasure,
                restriction, portability, and objection).
              </p>
              <p>
                If Vireek receives a request directly from a data subject about personal data it processes for
                the Controller, it will not respond on the substance and will refer the person to the Controller
                or pass the request on, unless the Controller instructs otherwise or the law requires it. The{' '}
                <InlineLink to="/data-request">data request form</InlineLink> is one way for individuals to
                start a request.
              </p>
            </SectionBody>

            {/* 11 */}
            <SectionHeading id="regulatory-assistance" number="11" title="Assistance With DPIAs and Regulators" />
            <SectionBody>
              <p>
                Taking into account the nature of the processing and the information available to Vireek, Vireek
                will give the Controller reasonable assistance with the Controller&apos;s obligations under
                Articles 32 to 36 of the GDPR. This covers security of processing, breach notification, data
                protection impact assessments, and prior consultation with a supervisory authority. If a
                supervisory authority contacts Vireek about processing done for the Controller, Vireek will tell
                the Controller unless the law prohibits it, and will cooperate with the authority as required by
                law.
              </p>
            </SectionBody>

            {/* 12 */}
            <SectionHeading id="breach-notification" number="12" title="Breach Notification" />
            <SectionBody>
              <p>
                Vireek will notify the Controller without undue delay, and in any case within{' '}
                <strong className="text-text-primary">72 hours</strong> of becoming aware, of a confirmed
                personal data breach affecting EU/UK/Swiss personal data, so the Controller can meet its own
                regulatory notification obligations under Article 33 GDPR.
              </p>
              <p>
                To the extent known, the notice will describe the nature of the breach (including the categories
                and approximate number of data subjects and records affected), give a contact point, describe the
                likely consequences, and describe the measures taken or proposed. Where all this is not yet
                known, Vireek will provide it in phases as it becomes available. Vireek will take reasonable
                steps to contain and investigate the breach and to limit its effects.
              </p>
            </SectionBody>

            {/* 13 */}
            <SectionHeading id="deletion-return" number="13" title="Deletion and Return of Data" />
            <SectionBody>
              <p>
                When the underlying agreement ends, Vireek will delete or return personal data in accordance with
                the Controller&apos;s instructions, except where the law requires it to be kept. Deleted data may
                remain in encrypted backups for a limited time until they are overwritten in the normal cycle,
                and it is protected under this addendum for as long as it remains. During the term, the Controller
                can export and delete data using the service. On request, Vireek will confirm in writing that
                deletion has taken place. See the{' '}
                <InlineLink to="/data-retention">Data Retention &amp; Deletion Policy</InlineLink>.
              </p>
            </SectionBody>

            {/* 14 */}
            <SectionHeading id="audits" number="14" title="Audits and Compliance Information" />
            <SectionBody>
              <p>
                Vireek will make available to the Controller the information reasonably necessary to demonstrate
                compliance with this addendum and Article 28 of the GDPR, and will allow for and contribute to
                audits, including inspections, by the Controller or an independent auditor the Controller
                appoints, as set out in the DPA. Audits are subject to reasonable advance notice, confidentiality
                protections, and arrangements that protect the security and confidentiality of other customers&apos;
                data. Vireek may offer relevant security documentation or independent reports first, where they
                answer the Controller&apos;s questions. Vireek also maintains records of its processing activities
                as the GDPR requires of processors.
              </p>
            </SectionBody>

            {/* 15 */}
            <SectionHeading id="transfer-impact" number="15" title="Transfer Impact Assessment and Government Access" />
            <SectionBody>
              <p>
                Vireek will provide Controllers with reasonably requested information about the data protection
                laws and government access regimes applicable to the countries where sub-processors operate, to
                support the Controller&apos;s own transfer impact assessment where required.
              </p>
              <p>
                If Vireek receives a legally binding request from a public authority for personal data covered by
                this addendum, it will, unless the law prohibits it, tell the Controller promptly, review the
                request for legality, challenge it where there are reasonable grounds to do so, and disclose only
                the minimum needed to respond.
              </p>
            </SectionBody>

            {/* 16 */}
            <SectionHeading id="liability" number="16" title="Liability and Governing Terms" />
            <SectionBody>
              <p>
                Each party&apos;s liability under this addendum is subject to the limitations in the underlying
                agreement, except that nothing in this addendum limits liability that cannot be limited by law,
                or any rights that data subjects have under the SCCs. This addendum takes effect when the
                underlying agreement takes effect and continues for as long as Vireek processes personal data for
                the Controller.
              </p>
            </SectionBody>

            {/* 17 */}
            <SectionHeading id="requesting-a-copy" number="17" title="Requesting a Signed Copy" />
            <SectionBody>
              <p>
                Enterprise customers who need a countersigned copy of this addendum together with the SCC annexes
                for procurement or regulatory purposes can request one by emailing our team with their company
                name and account details. We typically respond within one business day.
              </p>
            </SectionBody>

            {/* 18 */}
            <SectionHeading id="changes" number="18" title="Changes to This Addendum" />
            <SectionBody>
              <p>
                We may update this addendum, for example to reflect changes in the law, the SCCs, or the service.
                The &ldquo;Last updated&rdquo; date above shows when it last changed. We will give Controllers
                notice of material changes by email, and will not reduce the protection of EU/UK/Swiss personal
                data below what this addendum provides.
              </p>
            </SectionBody>

            {/* 19 */}
            <SectionHeading id="contact-us" number="19" title="Contact Us" />
            <SectionBody>
              <p>
                Questions about this addendum, or need a signed copy? Email us at <MailLink /> and we&apos;ll get
                back to you.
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
            </SectionBody>

            <div className="mt-12 rounded-2xl border border-border bg-bg-secondary p-6 md:p-8">
              <p className="text-sm font-semibold uppercase tracking-[0.18em] text-text-secondary">
                Related
              </p>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {[
                  { to: '/dpa', label: 'Data Processing Agreement' },
                  { to: '/subprocessors', label: 'Sub-processor List' },
                  { to: '/privacy', label: 'Privacy Policy' },
                  { to: '/data-retention', label: 'Data Retention & Deletion' },
                  { to: '/call-recording-consent', label: 'Call Recording & Consent' },
                  { to: '/security', label: 'Security' },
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
