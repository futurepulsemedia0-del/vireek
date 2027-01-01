import { useState, type ElementType } from 'react';
import { Link } from 'react-router-dom';
import { BackButton } from '@/components/ui/BackButton';

const IMG = '/images';
const PANELS = [
  { label: 'Emergency dispatch', src: `${IMG}/home-stack/emergency.webp`, alt: 'Technician inspecting an outdoor AC unit' },
  { label: 'Front desk', src: `${IMG}/home-stack/answering.webp`, alt: 'Mechanic taking a phone call in a workshop' },
  { label: 'Field teams', src: `${IMG}/spotlight/photo.webp`, alt: 'Technician photographing rooftop equipment' },
  { label: 'Customers', src: `${IMG}/home-stack/follow-up.webp`, alt: 'Person reading a message on a phone' },
];

const CAPABILITIES = [
  { title: 'Answer in your voice', body: 'A voice and script trained on your brand, service lines and escalation policies.', src: `${IMG}/home-stack/answering.webp` },
  { title: 'Route by location', body: 'Every location gets its own number, voice configuration and dispatch routing.', src: `${IMG}/home-stack/insights.webp` },
  { title: 'Book the job', body: 'Appointments are captured while the caller is still on the line.', src: `${IMG}/home-stack/booking.webp` },
  { title: 'Follow up by text', body: 'Keep the conversation going in writing after the call ends.', src: `${IMG}/spotlight/sms.webp` },
];

const STEPS = [
  ['Scope', 'Locations, call volume and requirements.'],
  ['Review', 'Agreement, DPA and SLA with legal and procurement.'],
  ['Configure', 'Voice, scripts and routing for each location.'],
  ['Go live', 'Locations launch in stages.'],
];

const primary = 'focus-ring inline-flex min-h-touch items-center rounded-xl bg-text-primary px-5 text-sm font-semibold text-bg-primary';
const secondary = 'focus-ring inline-flex min-h-touch items-center rounded-xl bg-bg-tertiary px-5 text-sm font-semibold text-text-primary';
const h2 = 'mx-auto mb-10 max-w-2xl text-balance text-center text-3xl font-semibold tracking-tight text-text-primary md:text-4xl';
const wrap = 'mx-auto max-w-6xl px-6';

interface Props {
  terms: string;
  features: readonly string[];
  startingAt: number | string;
  licensing: readonly { icon: ElementType; title: string; body: string }[];
}

export function EnterpriseShowcase({ terms, features, startingAt, licensing }: Props) {
  const [active, setActive] = useState(0);

  return (
    <>
      <section className={`${wrap} pb-20 pt-6`}>
        <BackButton />
        <div className="grid items-end gap-8 py-12 lg:grid-cols-[1.6fr_1fr]">
          <div>
            <p className="mb-3 text-sm text-text-secondary">Vireek Enterprise</p>
            <h1 className="max-w-[17ch] text-balance font-display text-5xl leading-[1.05] text-text-primary lg:text-6xl">
              One contract. Every location. A written SLA.
            </h1>
          </div>
          <div>
            <p className="text-lg leading-8 text-text-secondary">
              Built for multi-location operators who need one system across every branch.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <a href="#request-access" className={primary}>Request access</a>
              <a href="#live-demo" className={secondary}>Book a live demo</a>
            </div>
            <p className="mt-4 text-xs text-text-muted">
              Starting from ${startingAt}/mo. Response within 1 business day.
            </p>
          </div>
        </div>

        <div className="flex h-[34rem] flex-col gap-3 md:h-[26rem] md:flex-row">
          {PANELS.map((panel, i) => (
            <button
              key={panel.label}
              type="button"
              aria-pressed={active === i}
              onClick={() => setActive(i)}
              onMouseEnter={() => setActive(i)}
              onFocus={() => setActive(i)}
              className={`focus-ring relative min-h-0 min-w-0 overflow-hidden rounded-2xl transition-[flex-grow] duration-500 motion-reduce:transition-none ${active === i ? 'flex-[4]' : 'flex-1'}`}
            >
              <img src={panel.src} alt={panel.alt} className="absolute inset-0 h-full w-full object-cover" />
              <span className="absolute left-3 top-3 rounded-lg bg-bg-secondary px-3 py-1.5 text-sm font-medium text-text-primary">
                {panel.label}
              </span>
            </button>
          ))}
        </div>
      </section>

      <section className={`${wrap} pb-24`}>
        <h2 className={h2}>One platform for every team that picks up the phone</h2>
        <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {CAPABILITIES.map((item) => (
            <li key={item.title}>
              <img src={item.src} alt="" loading="lazy" className="aspect-[4/5] w-full rounded-2xl object-cover" />
              <h3 className="mt-4 font-semibold text-text-primary">{item.title}</h3>
              <p className="mt-1 text-sm leading-6 text-text-secondary">{item.body}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="bg-bg-tertiary py-20">
        <div className={wrap}>
          <h2 className={h2}>What the agreement covers</h2>
          <p className="mb-8 text-center text-sm text-text-secondary">{terms}.</p>
          <ul className="grid gap-x-10 md:grid-cols-3">
            {licensing.map(({ icon: Icon, title, body }) => (
              <li key={title} className="border-t border-border py-5">
                <Icon size={22} aria-hidden="true" className="text-text-primary" />
                <h3 className="mt-3 font-semibold text-text-primary">{title}</h3>
                <p className="mt-1 text-sm leading-6 text-text-secondary">{body}</p>
              </li>
            ))}
          </ul>
          <h3 className="mb-4 mt-12 font-display text-2xl text-text-primary">Everything included</h3>
          <ul className="grid gap-x-8 sm:grid-cols-2">
            {features.map((feature) => (
              <li key={feature} className="border-t border-border py-3 text-sm text-text-primary">{feature}</li>
            ))}
          </ul>
          <Link to="/pricing" className="focus-ring mt-6 inline-block text-sm font-semibold text-text-primary underline">
            Compare against every plan
          </Link>
        </div>
      </section>

      <section className={`${wrap} py-20`}>
        <h2 className={h2}>A staged rollout</h2>
        <ol className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map(([title, body], i) => (
            <li key={title} className="border-t-2 border-text-primary pt-4">
              <h3 className="font-display text-2xl text-text-primary">{i + 1}. {title}</h3>
              <p className="mt-2 text-sm text-text-secondary">{body}</p>
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}
