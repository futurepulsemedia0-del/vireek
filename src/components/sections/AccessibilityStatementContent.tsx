import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Mail, ShieldCheck } from 'lucide-react';

const CONTACT_EMAIL = 'ali@vireek.com';
const LAST_UPDATED = 'December 17, 2026';
// Edit if your real response time differs. This number is a public commitment.
const RESPONSE_BUSINESS_DAYS = 5;

const SECTIONS: { id: string; title: string }[] = [
  { id: 'commitment', title: 'Our commitment' },
  { id: 'standards', title: 'Standards we follow' },
  { id: 'scope', title: 'What this statement covers' },
  { id: 'built', title: "What we've built" },
  { id: 'toolbar', title: 'Accessibility toolbar and profiles' },
  { id: 'testing', title: 'How we test' },
  { id: 'compatibility', title: 'Assistive technology we test with' },
  { id: 'limitations', title: 'Known limitations' },
  { id: 'ongoing', title: 'Ongoing work' },
  { id: 'feedback', title: 'Report a barrier' },
];

const AT_COMBINATIONS = [
  'NVDA with Google Chrome (Windows)',
  'VoiceOver with Safari (macOS)',
  'VoiceOver with Safari (iOS)',
  'TalkBack with Chrome (Android)',
];

function H2({ id, children }: { id: string; children: ReactNode }) {
  return (
    <h2 id={id} className="scroll-mt-28 text-xl font-semibold text-text-primary">
      {children}
    </h2>
  );
}

function Bullets({ items }: { items: ReactNode[] }) {
  return (
    <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed text-text-secondary">
      {items.map((item, i) => (
        <li key={i}>{item}</li>
      ))}
    </ul>
  );
}

function P({ children }: { children: ReactNode }) {
  return <p className="mt-3 text-sm leading-relaxed text-text-secondary">{children}</p>;
}

function Strong({ children }: { children: ReactNode }) {
  return <strong className="font-semibold text-text-primary">{children}</strong>;
}

function InlineLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} className="focus-ring font-semibold text-accent underline underline-offset-2">
      {children}
    </Link>
  );
}

export function AccessibilityStatementContent() {
  return (
    <div className="mx-auto max-w-3xl px-6 pb-24 pt-4">
      <div className="mb-8 flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent/15 text-accent">
          <ShieldCheck size={20} aria-hidden="true" />
        </span>
        <p className="text-sm font-semibold uppercase tracking-[0.18em] text-accent">Accessibility</p>
      </div>

      <h1 className="text-3xl font-bold tracking-tight text-text-primary md:text-4xl">Accessibility Statement</h1>
      <p className="mt-3 text-sm text-text-secondary">Last updated: {LAST_UPDATED}</p>
      <p className="mt-4 text-base leading-relaxed text-text-secondary">
        Vireek is committed to making our product usable by everyone, including people who rely on
        assistive technology such as screen readers, keyboard-only navigation, voice control, or
        high-contrast display modes. We are actively working toward conformance with the{' '}
        <strong className="text-text-primary">Web Content Accessibility Guidelines (WCAG) 2.2, Level AA</strong>.
      </p>

      <nav
        aria-label="On this page"
        className="mt-8 rounded-2xl border border-border bg-bg-secondary p-5"
      >
        <p className="text-sm font-semibold uppercase tracking-[0.18em] text-text-secondary">On this page</p>
        <ul className="mt-3 grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
          {SECTIONS.map((s) => (
            <li key={s.id}>
              <a href={`#${s.id}`} className="focus-ring text-text-secondary hover:text-accent hover:underline">
                {s.title}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <section className="mt-10">
        <H2 id="commitment">Our commitment</H2>
        <P>
          Home service businesses and their customers include people with a wide range of abilities,
          and some of them reach Vireek only through a keyboard, a screen reader, a magnifier, or
          switch or voice input. We design, build, and test with those users in mind, and we treat an
          accessibility barrier as a product defect, not a feature request.
        </P>
        <P>
          We are not claiming perfection. This statement says what we have done, how we check it, and
          where we know we fall short, so you can judge whether Vireek will work for you.
        </P>
      </section>

      <section className="mt-10">
        <H2 id="standards">Standards we follow</H2>
        <Bullets
          items={[
            <>
              <Strong>WCAG 2.2 Level AA</Strong> is our target for the website and web dashboard.
            </>,
            'We are guided by related requirements where they apply, such as the Americans with Disabilities Act (ADA), Section 508, and EN 301 549.',
            'We build with semantic HTML first, adding WAI-ARIA only where native elements are not enough.',
          ]}
        />
      </section>

      <section className="mt-10">
        <H2 id="scope">What this statement covers</H2>
        <P>
          This statement covers vireek.com and the Vireek web dashboard. Some third-party content,
          such as embedded payment or scheduling widgets, is outside our direct control; see{' '}
          <a href="#limitations" className="focus-ring font-semibold text-accent underline underline-offset-2">
            Known limitations
          </a>
          .
        </P>
      </section>

      <section className="mt-10">
        <H2 id="built">What we&apos;ve built</H2>
        <Bullets
          items={[
            'Dialogs keep keyboard focus inside and return it to the control that opened them when closed. Dashboard widgets can be moved and resized with the keyboard.',
            'A shared, clearly visible focus style on interactive elements, plus an optional stronger focus mode in the accessibility toolbar.',
            'A skip link at the start of each page so keyboard and screen reader users can jump straight to the main content.',
            'Status messages, such as saved changes and errors, are announced to screen readers through a live region.',
            'Design tokens checked for color contrast, and automated contrast checks on sampled pages.',
            'Respect for your system settings, including reduced motion, and layouts that stay usable when text is enlarged or the page is zoomed.',
            'Form fields with associated labels, and error messages that identify the field and what to fix.',
          ]}
        />
      </section>

      <section className="mt-10">
        <H2 id="toolbar">Accessibility toolbar and profiles</H2>
        <P>
          A built-in accessibility toolbar is available from any page. It lets you adjust text size,
          contrast, motion, and reading preferences, and turn on a stronger focus indicator.
          Preferences are applied on top of the standard site, so you do not need any extra software.
          You can also pick a ready-made profile and read more on our{' '}
          <InlineLink to="/accessibility">Accessibility page</InlineLink>.
        </P>
      </section>

      <section className="mt-10">
        <H2 id="testing">How we test</H2>
        <Bullets
          items={[
            'Automated axe-core checks run on a sample of pages in our continuous integration for pull requests, so regressions are caught before release.',
            'A design token audit script checks color contrast of our palette.',
            'Manual keyboard-only walkthroughs of key flows, such as signing up, signing in, and using the dashboard.',
            'Manual checks with screen readers on the combinations listed below.',
          ]}
        />
        <P>
          Automated tools find only a portion of accessibility problems, so we combine them with
          manual testing and with the reports we receive from users.
        </P>
      </section>

      <section className="mt-10">
        <H2 id="compatibility">Assistive technology we test with</H2>
        <P>Vireek is designed to work with current versions of the following combinations:</P>
        <Bullets items={AT_COMBINATIONS} />
        <P>
          Other modern browsers and assistive technologies should work too, but we test most
          thoroughly on the list above.
        </P>
      </section>

      <section className="mt-10">
        <H2 id="limitations">Known limitations</H2>
        <P>We know of the following kinds of limitations and are working on them:</P>
        <Bullets
          items={[
            'Some tooltips that appear on hover may not yet stay visible when you move the pointer onto them.',
            'Third-party embedded widgets, such as payment or scheduling embeds, render inside frames we do not control and may not show our focus styling or fully meet WCAG.',
            'Complex charts and dashboards may offer less detail to screen reader users than to sighted users. Where this happens, tell us and we will provide the underlying data in another form.',
          ]}
        />
        <P>
          The current status of each known issue, with the WCAG criterion it relates to, is on our{' '}
          <InlineLink to="/accessibility/conformance">WCAG conformance statement</InlineLink>.
        </P>
      </section>

      <section className="mt-10">
        <H2 id="ongoing">Ongoing work</H2>
        <P>
          Accessibility is an ongoing process, not a one-time audit. We review the conformance
          statement on a schedule, re-test when we change significant parts of the interface, and
          prioritize fixes that block people from completing a task.
        </P>
      </section>

      <section className="mt-10 rounded-2xl border border-border bg-bg-secondary p-6">
        <h2 id="feedback" className="flex scroll-mt-28 items-center gap-2 text-lg font-semibold text-text-primary">
          <Mail size={18} aria-hidden="true" className="text-accent" />
          Report a barrier
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-text-secondary">
          If you encounter an accessibility barrier anywhere in Vireek, please tell us. We treat these
          reports as priority bugs. It helps if you include:
        </p>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-relaxed text-text-secondary">
          <li>The page URL and what you were trying to do.</li>
          <li>What went wrong.</li>
          <li>The browser, device, and assistive technology you were using, if you know.</li>
        </ul>
        <p className="mt-3 text-sm leading-relaxed text-text-secondary">
          We aim to reply within {RESPONSE_BUSINESS_DAYS} business days. If you cannot use part of
          the product, we will work with you to get the information or complete the task another way,
          for example by email, while we fix the problem. If you are not satisfied with our reply,
          tell us and we will escalate it.
        </p>
        <a
          href={`mailto:${CONTACT_EMAIL}?subject=Accessibility%20issue`}
          className="focus-ring mt-3 inline-block text-sm font-semibold text-accent underline underline-offset-2"
        >
          {CONTACT_EMAIL}
        </a>
      </section>
    </div>
  );
}
