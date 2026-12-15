import { useEffect, useState, type KeyboardEvent } from 'react';
import { usePrefersReducedMotion } from '@/lib/usePrefersReducedMotion';
import { container, eyebrow, h2, lead, panel, sectionY } from './sectionStyles';

/**
 * "The platform" — Sarah in the middle, the rest of the system around her.
 * Every capability listed below comes from the product README; nothing here is a benchmark or a promise of results.
 * SVG + SMIL only (no new dependency). Colours are design tokens; blurple (`cta`) marks live flow, per BRAND_MOTION.md.
 */

interface MapNode {
  label: string;
  x: number;
  y: number;
  title: string;
  body: string;
  points: readonly string[];
}

const CORE = { x: 450, y: 260 } as const;

const NODES: readonly MapNode[] = [
  { label: 'CRM', x: 120, y: 90, title: 'One memory for every customer', body: 'Callers are recognised across calls, texts and visits, so Sarah can start from what she already knows.', points: ['Cross-channel customer history', 'VIP and no-show handling', 'Membership plan lifecycle'] },
  { label: 'Calendar', x: 120, y: 200, title: 'Booking without the back-and-forth', body: 'Sarah books against real availability, with protection against double-booking.', points: ['Public no-login booking flow', 'Technician capacity locking', 'On-call rotation and escalation'] },
  { label: 'Messaging', x: 120, y: 320, title: 'Follow-up that sends itself', body: 'Confirmations, reminders and requests go out automatically after the call.', points: ['A2P 10DLC registration support', 'Review and referral requests', 'Outbound campaign automation'] },
  { label: 'Compliance', x: 120, y: 430, title: 'Guardrails built in', body: 'Do-not-call suppression, AI disclosure and audit trails, so growth never becomes risk.', points: ['Do-not-call suppression', 'AI disclosure ledger', 'Full audit log'] },
  { label: 'Dispatch', x: 780, y: 90, title: 'The right tech, sooner', body: 'AI-assisted and manual dispatch with auto-assignment, and live ETAs for the customer.', points: ['Auto-assignment', 'Live ETA tracking', 'Route optimisation'] },
  { label: 'Quotes', x: 780, y: 200, title: 'Estimates that get chased', body: 'Quotes go out with automated follow-ups, so an estimate doesn’t quietly die.', points: ['Automated quote follow-ups', 'BNPL financing offers', 'Missed-revenue recovery ledger'] },
  { label: 'Payments', x: 780, y: 320, title: 'Closing the estimate-to-cash gap', body: 'Collection and dunning run in the background, with your price book kept in sync.', points: ['Smart payment collection and dunning', 'Cash-flow forecasting', 'ServiceTitan and Housecall Pro price-book sync'] },
  { label: 'Analytics', x: 780, y: 430, title: 'Know what actually earns', body: 'Margins, technician performance and marketing attribution computed from real job history.', points: ['Per-job gross margin', 'Technician scorecards', 'Multi-touch attribution'] },
] as const;

const pathFor = (n: MapNode) => {
  const left = n.x < CORE.x;
  return `M${CORE.x} ${CORE.y} H${left ? 300 : 600} V${n.y} H${left ? n.x + 65 : n.x - 65}`;
};

export function PlatformMap() {
  const reduced = usePrefersReducedMotion();
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);

  // Gentle auto-tour until the visitor touches the map; never under reduced motion.
  useEffect(() => {
    if (reduced || paused) return;
    const t = window.setInterval(() => setActive((a) => (a + 1) % NODES.length), 4200);
    return () => window.clearInterval(t);
  }, [reduced, paused]);

  const onKey = (i: number) => (e: KeyboardEvent<SVGGElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      setActive(i);
    }
  };

  const node = NODES[active]!;

  return (
    <section id="platform" aria-labelledby="platform-heading" className={`${sectionY} border-t border-border bg-bg-tertiary`}>
      <div className={container}>
        <p className={eyebrow}>The platform</p>
        <h2 id="platform-heading" className={h2}>One call in. Your whole business moves.</h2>
        <p className={lead}>
          Sarah isn’t a phone bot bolted onto your stack. She’s the front door to a system that books, dispatches,
          quotes and collects — wired together end to end.
        </p>

        <div
          className="mt-10 grid items-center gap-6 lg:grid-cols-[1.7fr_1fr]"
          onPointerEnter={() => setPaused(true)}
          onPointerLeave={() => setPaused(false)}
          onFocus={() => setPaused(true)}
          onBlur={() => setPaused(false)}
        >
          <div className={`${panel} overflow-hidden p-3 sm:p-6`}>
            <svg viewBox="0 0 900 520" className="h-auto w-full" role="group" aria-label="Vireek platform map. Select a capability to read about it.">
              {NODES.map((n, i) => (
                <path key={`w${n.label}`} id={`pm-path-${i}`} d={pathFor(n)} className="fill-none stroke-border" strokeWidth={1.5} />
              ))}

              {!reduced &&
                NODES.map((n, i) =>
                  [0, 1].map((k) => (
                    <circle key={`p${n.label}${k}`} r={3.6} className="fill-cta" aria-hidden="true">
                      <animateMotion dur={`${3.2 + k * 0.5}s`} begin={`${(i * 0.45 + k * 1.6).toFixed(2)}s`} repeatCount="indefinite">
                        <mpath href={`#pm-path-${i}`} />
                      </animateMotion>
                    </circle>
                  )),
                )}

              {NODES.map((n, i) => {
                const on = i === active;
                return (
                  <g
                    key={n.label}
                    role="button"
                    tabIndex={0}
                    aria-pressed={on}
                    aria-label={`${n.label}: ${n.title}`}
                    onClick={() => setActive(i)}
                    onMouseEnter={() => setActive(i)}
                    onKeyDown={onKey(i)}
                    className="group cursor-pointer outline-none"
                  >
                    <rect
                      x={n.x - 65}
                      y={n.y - 19}
                      width={130}
                      height={38}
                      rx={9}
                      strokeWidth={1.5}
                      className={`transition-colors duration-300 group-focus-visible:stroke-text-primary ${on ? 'fill-cta stroke-cta' : 'fill-bg-secondary stroke-border'}`}
                    />
                    <text x={n.x} y={n.y} textAnchor="middle" dominantBaseline="central" className={`pointer-events-none text-[13px] font-medium ${on ? 'fill-white' : 'fill-text-primary'}`}>
                      {n.label}
                    </text>
                  </g>
                );
              })}

              {/* Sarah — the V mark's orange dot is the "answered" signal */}
              <g aria-hidden="true">
                {!reduced && <rect x={378} y={230} width={144} height={60} rx={16} className="origin-center animate-ping fill-none stroke-cta [transform-box:fill-box]" strokeWidth={1.2} opacity={0.5} />}
                <rect x={385} y={237} width={130} height={46} rx={13} className="fill-text-primary" />
                <circle cx={407} cy={260} r={5} className="fill-accent" />
                <text x={460} y={260} textAnchor="middle" dominantBaseline="central" className="fill-bg-primary text-[14px] font-semibold">Sarah · Voice AI</text>
              </g>
            </svg>
          </div>

          <div className={`${panel} p-6 sm:p-8`} aria-live="polite">
            <p className={eyebrow}>{node.label}</p>
            <h3 className="mt-2 font-display text-2xl font-semibold leading-snug tracking-tight text-text-primary sm:text-3xl">{node.title}</h3>
            <p className="mt-3 text-base leading-relaxed text-text-secondary">{node.body}</p>
            <ul className="mt-5 grid gap-2 font-mono text-sm text-text-secondary">
              {node.points.map((p) => (
                <li key={p} className="flex gap-2">
                  <span aria-hidden="true" className="text-cta">→</span>
                  {p}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
