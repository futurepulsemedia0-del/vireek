import { useEffect, useState, type ReactNode } from 'react';
import { motion } from 'framer-motion';
import { ChevronDown, Mail, MessageSquareText } from 'lucide-react';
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
  { id: 'program-description', number: '1', title: 'Program Description' },
  { id: 'who-sends', number: '2', title: 'Who Sends the Messages' },
  { id: 'how-you-opt-in', number: '3', title: 'How You Opt In' },
  { id: 'message-types', number: '4', title: 'Message Types and Frequency' },
  { id: 'costs', number: '5', title: 'Costs' },
  { id: 'opt-out', number: '6', title: 'How to Opt Out' },
  { id: 'help', number: '7', title: 'Getting Help' },
  { id: 'wrong-number', number: '8', title: 'Wrong Numbers and Changed Numbers' },
  { id: 'carriers', number: '9', title: 'Carriers and Delivery' },
  { id: 'privacy', number: '10', title: 'Privacy and Data Sharing' },
  { id: 'business-responsibilities', number: '11', title: 'Business Customer Responsibilities' },
  { id: 'changes', number: '12', title: 'Changes to These Terms' },
  { id: 'contact-us', number: '13', title: 'Contact Us' },
];

function CalloutCard({ icon: Icon, children }: { icon: typeof MessageSquareText; children: ReactNode }) {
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
            Key Disclosure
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

function SubHeading({ children }: { children: ReactNode }) {
  return <h3 className="pt-2 text-lg font-semibold text-text-primary">{children}</h3>;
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

function Quote({ children }: { children: ReactNode }) {
  return (
    <blockquote className="rounded-xl border border-border bg-bg-tertiary px-5 py-4 text-sm leading-relaxed text-text-primary">
      {children}
    </blockquote>
  );
}

const strong = 'text-text-primary';
const linkClass = 'font-semibold text-accent hover:underline';

export function SmsTermsContent() {
  const [activeId, setActiveId] = useState<string>('program-description');
  const [mobileTocOpen, setMobileTocOpen] = useState(false);

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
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
              <nav className="flex flex-col gap-1 border-l border-border" aria-label="SMS Terms sections">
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
                  aria-label="SMS Terms sections"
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
                SMS Terms &amp; Conditions
              </h1>
              <p className="mt-4 text-sm text-text-secondary">Last updated: {LAST_UPDATED}</p>
            </motion.div>

            {/* 1 */}
            <div className="mt-10">
              <SectionHeading id="program-description" number="1" title="Program Description" />
              <div className="mt-5">
                <CalloutCard icon={MessageSquareText}>
                  <div className="space-y-4 text-base leading-relaxed text-text-secondary">
                    <p>
                      <strong className={strong}>Vireek Appointment &amp; Service Messaging</strong> is a text
                      messaging program operated by Vireek on behalf of home-service businesses that use Vireek
                      (&ldquo;business customers&rdquo;). It sends you text messages about appointments and
                      service requests you have made with one of those businesses.
                    </p>
                    <ul className="ml-1 space-y-2">
                      <li>• <strong className={strong}>Message frequency varies</strong> based on your interactions with the business.</li>
                      <li>• <strong className={strong}>Message and data rates may apply.</strong></li>
                      <li>• Reply <strong className={strong}>STOP</strong> at any time to cancel. Reply <strong className={strong}>HELP</strong> for help.</li>
                      <li>• Consent to receive text messages is not a condition of any purchase.</li>
                    </ul>
                  </div>
                </CalloutCard>
              </div>
              <SectionBody>
                <p>
                  These SMS Terms &amp; Conditions describe how the program works, what you agree to when you
                  opt in, and how to stop it. They supplement our{' '}
                  <Link to="/terms" className={linkClass}>
                    Terms of Service
                  </Link>{' '}
                  and{' '}
                  <Link to="/privacy" className={linkClass}>
                    Privacy Policy
                  </Link>
                  . By opting in, you agree to them.
                </p>
              </SectionBody>
            </div>

            {/* 2 */}
            <SectionHeading id="who-sends" number="2" title="Who Sends the Messages" />
            <SectionBody>
              <p>
                Vireek provides an AI voice receptionist and messaging service to home-service businesses such
                as HVAC, plumbing, roofing, electrical, and restoration companies. When one of these businesses
                texts you, Vireek sends the message for that business. The message relates to the business
                you contacted, and replies are handled for that business.
              </p>
              <p>
                Each business that uses Vireek is a separate company. Vireek is the technology provider that
                operates the program and delivers the messages. For questions about a specific appointment,
                price, or job, contact the business that texted you.
              </p>
            </SectionBody>

            {/* 3 */}
            <SectionHeading id="how-you-opt-in" number="3" title="How You Opt In" />
            <SectionBody>
              <p>
                You opt in by giving your mobile number to a business that uses Vireek and agreeing to receive
                text messages about your appointment or service request. This can happen when you:
              </p>
              <Bullets
                items={[
                  'Provide your number by phone while booking with the business or its AI receptionist, and agree to receive texts',
                  'Submit your number in a booking or contact form that asks for your consent to receive texts',
                  'Text the business directly and ask it to continue the conversation by text',
                ]}
              />
              <SubHeading>What you agree to</SubHeading>
              <p>When you opt in, you confirm that:</p>
              <Bullets
                items={[
                  'You are the subscriber or the regular authorized user of the mobile number you gave.',
                  'You agree to receive appointment and service-related text messages from or on behalf of that business through Vireek, which may be sent using automated technology.',
                  'Consent is not a condition of any purchase or of getting service. You can book by phone or another method instead.',
                  'You understand that message and data rates may apply, and that you can stop messages at any time by replying STOP.',
                ]}
              />
              <SubHeading>Example consent wording</SubHeading>
              <p>Where a booking or contact form asks for your consent, it says something like:</p>
              <Quote>
                I agree to receive appointment and service text messages from [Business name], sent through
                Vireek. Message frequency varies. Message and data rates may apply. Reply STOP to cancel or HELP
                for help. Consent is not a condition of any purchase. See the SMS Terms and Privacy Policy.
              </Quote>
              <p>
                Business customers are responsible for obtaining your consent before using Vireek to text you, as
                required by our{' '}
                <Link to="/terms" className={linkClass}>
                  Terms of Service
                </Link>{' '}
                and applicable law, including the Telephone Consumer Protection Act (TCPA). We do not send text
                messages to numbers that have opted out.
              </p>
            </SectionBody>

            {/* 4 */}
            <SectionHeading id="message-types" number="4" title="Message Types and Frequency" />
            <SectionBody>
              <p>Messages sent through this program are limited to:</p>
              <Bullets
                items={[
                  'Appointment confirmations, reminders, and rescheduling or cancellation notices',
                  'Updates about a service request you made, such as arrival windows or job status',
                  'Replies to questions you sent to the business by call or text',
                ]}
              />
              <p>
                This program is not used for promotional or marketing messages. Message frequency varies; for most
                people it is a few messages per appointment.
              </p>
              <SubHeading>Examples</SubHeading>
              <Quote>
                [Business name]: Your appointment is confirmed for Tuesday at 2:00 PM. Reply STOP to opt out, HELP
                for help. Msg &amp; data rates may apply.
              </Quote>
              <Quote>
                [Business name]: Your technician is on the way and should arrive between 2:00 and 2:30 PM.
              </Quote>
            </SectionBody>

            {/* 5 */}
            <SectionHeading id="costs" number="5" title="Costs" />
            <SectionBody>
              <p>
                Vireek does not charge you to receive messages. <strong className={strong}>Message and data rates
                may apply</strong>, depending on your mobile plan, including for messages you send us such as STOP
                or HELP. Check with your wireless provider for details.
              </p>
            </SectionBody>

            {/* 6 */}
            <div className="mt-10">
              <SectionHeading id="opt-out" number="6" title="How to Opt Out" />
              <SectionBody>
                <p>
                  You can stop receiving text messages at any time by replying{' '}
                  <strong className={strong}>STOP</strong> to any message. You may also use{' '}
                  <strong className={strong}>STOPALL, UNSUBSCRIBE, CANCEL, END,</strong> or{' '}
                  <strong className={strong}>QUIT</strong>. You may receive one final message confirming your
                  request; after that, you will receive no further texts from that business through Vireek.
                </p>
                <p>
                  Opting out applies to the business whose number you replied to. If you receive texts from more than
                  one business that uses Vireek, reply STOP to each. An opt-out may also stop automated calls from
                  that business. If you want to receive messages again after opting out, ask the business to enroll
                  you again, and give your consent again.
                </p>
                <p>
                  You can also ask us to stop texting you by emailing{' '}
                  <a href={`mailto:${CONTACT_EMAIL}`} className={linkClass}>
                    {CONTACT_EMAIL}
                  </a>{' '}
                  with the mobile number and, if you know it, the name of the business. Opting out of texts does
                  not cancel an appointment you already booked. Contact the business to change or cancel it.
                </p>
              </SectionBody>
            </div>

            {/* 7 */}
            <SectionHeading id="help" number="7" title="Getting Help" />
            <SectionBody>
              <p>
                Reply <strong className={strong}>HELP</strong> to any message for help, or email us at{' '}
                <a href={`mailto:${CONTACT_EMAIL}`} className={linkClass}>
                  {CONTACT_EMAIL}
                </a>
                . For questions about a specific appointment, contact the business that texted you.
              </p>
              <p>
                If you are not receiving messages you expect, check that your number was entered correctly, that
                you have not previously replied STOP to that business, that the number is not blocked on your
                phone, and that your carrier has not filtered the messages.
              </p>
            </SectionBody>

            {/* 8 */}
            <SectionHeading id="wrong-number" number="8" title="Wrong Numbers and Changed Numbers" />
            <SectionBody>
              <p>
                If you receive a text meant for someone else, for example because a number was reassigned to
                you, reply <strong className={strong}>STOP</strong> and we will stop messages to your number from
                that business. You can also email us so we can look into it.
              </p>
              <p>
                If you change or give up your mobile number, please tell the business, and reply STOP from the old
                number if you can, so that messages do not reach the next person who uses it.
              </p>
            </SectionBody>

            {/* 9 */}
            <SectionHeading id="carriers" number="9" title="Carriers and Delivery" />
            <SectionBody>
              <p>
                Wireless carriers and Vireek are not liable for delayed or undelivered messages. Delivery depends
                on your carrier and device and is not guaranteed. This program is intended for mobile numbers in
                the United States.
              </p>
            </SectionBody>

            {/* 10 */}
            <SectionHeading id="privacy" number="10" title="Privacy and Data Sharing" />
            <SectionBody>
              <p>
                We collect and use your phone number and message content only to provide this program for the
                business you contacted. Your mobile number and SMS opt-in information are{' '}
                <strong className={strong}>not shared with third parties or affiliates for marketing or
                promotional purposes</strong>. We share information only with service providers that help us deliver
                messages (such as our messaging provider), and where required by law.
              </p>
              <Bullets
                items={[
                  <>
                    <strong className={strong}>What we keep:</strong> your number, the message content, delivery
                    status, and a record of your consent and any opt-out, so that we can provide the service,
                    honor your choices, and show that consent was given.
                  </>,
                  <>
                    <strong className={strong}>Who handles it:</strong> our messaging and telephony providers, who
                    are listed on our{' '}
                    <Link to="/subprocessors" className={linkClass}>
                      Sub-processors
                    </Link>{' '}
                    page, and the business whose messages you receive.
                  </>,
                  <>
                    <strong className={strong}>How long:</strong> as described in our{' '}
                    <Link to="/data-retention" className={linkClass}>
                      Data Retention &amp; Deletion Policy
                    </Link>
                    . Opt-out records are kept so that we continue to honor your request.
                  </>,
                ]}
              />
              <p>
                Read our full{' '}
                <Link to="/privacy#sms-consent" className={linkClass}>
                  Privacy Policy
                </Link>
                . To access, delete, or correct your data, use our{' '}
                <Link to="/data-request" className={linkClass}>
                  data request form
                </Link>
                .
              </p>
            </SectionBody>

            {/* 11 */}
            <SectionHeading
              id="business-responsibilities"
              number="11"
              title="Business Customer Responsibilities"
            />
            <SectionBody>
              <p>Businesses that use Vireek to send text messages agree to:</p>
              <Bullets
                items={[
                  'Get the consent that the law requires from each person before texting them, and keep records of it.',
                  'Use the program only for appointment and service-related messages, and not for promotional content unless they have separate, valid consent and a separate, approved program.',
                  'Honor opt-out requests promptly, including requests sent to the business by any other channel.',
                  'Follow all laws that apply to their messages, including the TCPA, state telemarketing and messaging laws, and carrier rules.',
                ]}
              />
              <p>
                Vireek may suspend messaging for a business that does not meet these requirements.
              </p>
            </SectionBody>

            {/* 12 */}
            <SectionHeading id="changes" number="12" title="Changes to These Terms" />
            <SectionBody>
              <p>
                We may update these terms, or change or discontinue the program, from time to time. The &ldquo;Last
                updated&rdquo; date above shows when they last changed. If a change materially affects your rights,
                we will provide notice as required by law.
              </p>
            </SectionBody>

            {/* 13 */}
            <SectionHeading id="contact-us" number="13" title="Contact Us" />
            <SectionBody>
              <p>Questions about our text messaging program? Email us.</p>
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
              <div className="mt-3 flex flex-col gap-2">
                <Link
                  to="/privacy"
                  className="flex items-center gap-2 text-base font-semibold text-accent hover:underline"
                >
                  Privacy Policy &rarr;
                </Link>
                <Link
                  to="/terms"
                  className="flex items-center gap-2 text-base font-semibold text-accent hover:underline"
                >
                  Terms of Service &rarr;
                </Link>
                <Link
                  to="/data-request"
                  className="flex items-center gap-2 text-base font-semibold text-accent hover:underline"
                >
                  Submit a data request &rarr;
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
