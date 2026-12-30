import { Link } from 'react-router-dom';
import { ChevronDown } from 'lucide-react';

/** Minutes add up to the 30-minute slot offered by the booking calendar. */
export const AGENDA = [
  { minutes: 5, title: 'Your calls today', body: 'You tell us your trade, service area, busy hours and what happens now when nobody picks up.' },
  { minutes: 10, title: 'A live call with Sarah', body: 'Play your own customer. Try an urgent job, a price question or an awkward request.' },
  { minutes: 10, title: 'After the call', body: 'We walk through what Sarah captured, how follow-up works and when a person takes over.' },
  { minutes: 5, title: 'Your questions', body: 'Setup, your current tools, pricing and anything that would stop you from switching it on.' },
] as const;

const CAPABILITIES = [
  { to: '/features/lead-qualification', title: 'Lead qualification', body: 'Screen every caller before they reach your team.' },
  { to: '/features/sms-text-back', title: 'SMS text-back', body: 'Reply to missed calls by text.' },
  { to: '/features/whatsapp-instagram-dm', title: 'WhatsApp and Instagram messages', body: 'Answer customers in the apps they already use.' },
  { to: '/features/live-escalation', title: 'Live escalation', body: 'Hand urgent calls to a real person.' },
] as const;

const PREPARE = [
  'Three calls you get often, including one that usually goes wrong',
  'Your service area and opening hours',
  'What counts as an emergency for your crew',
  'The scheduling or field service software you use now',
] as const;

export const FAQ = [
  { q: 'How long is the demo?', a: 'Thirty minutes. Pick any open time on the calendar and it is confirmed as soon as you book.' },
  { q: 'Do I need to prepare or install anything?', a: 'No. A few real examples of your calls make the session more useful, but they are optional.' },
  { q: 'Who should join?', a: 'Whoever owns the phone today, such as the owner, office manager or dispatcher, plus anyone who approves new software.' },
  { q: 'Can I try Vireek without a demo?', a: 'Yes. You can start a free trial and set it up yourself.' },
] as const;

const H2 = 'text-balance text-2xl font-bold tracking-tight text-text-primary sm:text-3xl';
const WRAP = 'mx-auto max-w-6xl';

export function DemoGuide() {
  return (
    <>
      <section aria-labelledby="demo-agenda" className="px-6 py-16 sm:py-20">
        <div className={WRAP}>
          <h2 id="demo-agenda" className={H2}>Your 30 minutes, start to finish</h2>
          {/* Each column is as wide as its share of the half hour. */}
          <ol className="mt-10 grid gap-8 lg:grid-cols-[5fr_10fr_10fr_5fr] lg:gap-3">
            {AGENDA.map((step, i) => (
              <li key={step.title} className={`border-s-4 ps-4 lg:border-s-0 lg:border-t-4 lg:ps-0 lg:pt-4 ${i === 1 ? 'border-cta' : 'border-accent/40'}`}>
                <p className="text-sm font-semibold tabular-nums text-text-secondary">{step.minutes} min</p>
                <h3 className="mt-1 text-base font-bold text-text-primary">{step.title}</h3>
                <p className="mt-2 text-sm leading-6 text-text-secondary">{step.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section aria-labelledby="demo-see" className="bg-bg-secondary px-6 py-16 sm:py-20">
        <div className={`${WRAP} grid gap-12 lg:grid-cols-[1.4fr_1fr]`}>
          <div>
            <h2 id="demo-see" className={H2}>What you can ask us to show</h2>
            <ul className="mt-6 divide-y divide-border border-y border-border">
              {CAPABILITIES.map((c) => (
                <li key={c.to}>
                  <Link to={c.to} className="focus-ring block py-4 hover:bg-bg-tertiary">
                    <span className="block font-semibold text-text-primary underline underline-offset-4">{c.title}</span>
                    <span className="mt-1 block text-sm text-text-secondary">{c.body}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h2 className={H2}>Worth bringing</h2>
            <ul className="mt-6 list-disc space-y-3 ps-5 text-sm leading-6 text-text-secondary">
              {PREPARE.map((item) => <li key={item}>{item}</li>)}
            </ul>
          </div>
        </div>
      </section>

      <section aria-labelledby="demo-faq" className="px-6 py-16 sm:py-20">
        <div className="mx-auto max-w-3xl">
          <h2 id="demo-faq" className={H2}>Before you book</h2>
          <div className="mt-6 divide-y divide-border border-y border-border">
            {FAQ.map((item) => (
              <details key={item.q} className="group">
                <summary className="focus-ring flex min-h-[56px] cursor-pointer list-none items-center justify-between gap-4 py-3 font-semibold text-text-primary [&::-webkit-details-marker]:hidden">
                  {item.q}
                  <ChevronDown aria-hidden="true" className="h-4 w-4 shrink-0 transition-transform group-open:rotate-180 motion-reduce:transition-none" />
                </summary>
                <p className="pb-5 text-sm leading-6 text-text-secondary">{item.a}</p>
              </details>
            ))}
          </div>
          <div className="mt-12 flex flex-col items-start gap-4 sm:flex-row sm:items-center">
            <a href="#book" className="focus-ring inline-flex h-12 items-center rounded-full bg-accent px-6 text-sm font-semibold text-on-accent">Choose a demo time</a>
            <Link to="/signup" className="focus-ring text-sm font-semibold text-text-primary underline underline-offset-4">Start a free trial</Link>
          </div>
        </div>
      </section>
    </>
  );
}
