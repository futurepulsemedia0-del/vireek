import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent } from 'react';
import { BarChart3, CalendarDays, CreditCard, FileText, MessageSquare, Pause, Play, ShieldCheck, Truck, Users, type LucideIcon } from 'lucide-react';
import { useMotionLoop } from '@/hooks/useMotionLoop';
import { isMotionReduced, subscribeMotion } from '@/lib/motionPolicy';
import { container, inkBand, inkH2, sectionY } from './sectionStyles';
import './platformMap.css';

/**
 * "The platform": Sarah in the middle, the rest of the system around her, on the brand ink band.
 * Every capability listed below comes from the product README; nothing here is a benchmark or a promise of results.
 * SVG + SMIL only (no new dependency). Colours are design tokens: blurple (`cta`) marks live flow,
 * orange (`accent`) stays the "answered" signal, per BRAND_MOTION.md.
 */

interface MapNode {
  label: string;
  icon: LucideIcon;
  /** What this module does in the illustrative call below. */
  step: string;
  x: number;
  y: number;
  chips: readonly [string, string];
  title: string;
  body: string;
  points: readonly string[];
}

const CORE = { x: 600, y: 300 } as const;
const TOUR_MS = 4200;
/** Order of the illustrative call, as indexes into NODES. */
const TOUR: readonly number[] = [0, 3, 1, 2, 4, 5, 6, 7];

const NODES: readonly MapNode[] = [
  { label: 'CRM', icon: Users, step: 'Sarah recognises the caller', x: 340, y: 70, chips: ['History', 'VIP'], title: 'One memory for every customer', body: 'Callers are recognised across calls, texts and visits, so Sarah can start from what she already knows.', points: ['Cross-channel customer history', 'VIP and no-show handling', 'Membership plan lifecycle'] },
  { label: 'Calendar', icon: CalendarDays, step: 'A visit is booked', x: 290, y: 220, chips: ['Booking', 'On-call'], title: 'Booking without the back-and-forth', body: 'Sarah books against real availability, with protection against double-booking.', points: ['Public no-login booking flow', 'Technician capacity locking', 'On-call rotation and escalation'] },
  { label: 'Messaging', icon: MessageSquare, step: 'A confirmation goes out', x: 290, y: 380, chips: ['Reminders', 'Reviews'], title: 'Follow-up that sends itself', body: 'Confirmations, reminders and requests go out automatically after the call.', points: ['A2P 10DLC registration support', 'Review and referral requests', 'Outbound campaign automation'] },
  { label: 'Compliance', icon: ShieldCheck, step: 'The AI disclosure is logged', x: 340, y: 530, chips: ['DNC', 'Audit log'], title: 'Guardrails built in', body: 'Do-not-call suppression, AI disclosure and audit trails, so growth never becomes risk.', points: ['Do-not-call suppression', 'AI disclosure ledger', 'Full audit log'] },
  { label: 'Dispatch', icon: Truck, step: 'A technician is assigned', x: 860, y: 70, chips: ['Auto-assign', 'Live ETA'], title: 'The right tech, sooner', body: 'AI-assisted and manual dispatch with auto-assignment, and live ETAs for the customer.', points: ['Auto-assignment', 'Live ETA tracking', 'Route optimisation'] },
  { label: 'Quotes', icon: FileText, step: 'The estimate is sent', x: 910, y: 220, chips: ['Follow-ups', 'BNPL'], title: 'Estimates that get chased', body: 'Quotes go out with automated follow-ups, so an estimate doesn’t quietly die.', points: ['Automated quote follow-ups', 'BNPL financing offers', 'Missed-revenue recovery ledger'] },
  { label: 'Payments', icon: CreditCard, step: 'Payment is collected', x: 910, y: 380, chips: ['Collection', 'Forecast'], title: 'Closing the estimate-to-cash gap', body: 'Collection and dunning run in the background, with your price book kept in sync.', points: ['Smart payment collection and dunning', 'Cash-flow forecasting', 'ServiceTitan and Housecall Pro price-book sync'] },
  { label: 'Analytics', icon: BarChart3, step: 'The job’s margin is recorded', x: 860, y: 530, chips: ['Margins', 'Attribution'], title: 'Know what actually earns', body: 'Margins, technician performance and marketing attribution computed from real job history.', points: ['Per-job gross margin', 'Technician scorecards', 'Multi-touch attribution'] },
];

/** Rounded elbow from a node's inner edge to the core. */
const pathFor = ({ x, y }: MapNode) => {
  const side = x < CORE.x ? 1 : -1;
  const down = y < CORE.y ? 1 : -1;
  const bend = CORE.x - side * 150;
  return `M${x + side * 75} ${y} H${bend - side * 12} Q${bend} ${y} ${bend} ${y + down * 12} V${CORE.y - down * 12} Q${bend} ${CORE.y} ${bend + side * 12} ${CORE.y} H${CORE.x}`;
};

export function PlatformMap() {
  // One motion policy for the whole site: OS setting + Accessibility Center. The loop also stops the map while it is off screen or the tab is hidden.
  const loop = useMotionLoop<HTMLElement>();
  const motionReduced = useSyncExternalStore(subscribeMotion, isMotionReduced, () => false);
  const reduced = loop.reduced || motionReduced;
  const svgRef = useRef<SVGSVGElement>(null);
  const [active, setActive] = useState(0);
  const [hovering, setHovering] = useState(false); // only while the pointer is on a node, or a node has keyboard focus
  const [stopped, setStopped] = useState(false);
  const flowing = !reduced && !stopped && loop.running; // signals, flowing lines, pulses
  const touring = flowing && !hovering; // the highlighted step advances

  useEffect(() => {
    if (!touring) return;
    const t = window.setInterval(() => setActive((a) => TOUR[(TOUR.indexOf(a) + 1) % TOUR.length]!), TOUR_MS);
    return () => window.clearInterval(t);
  }, [touring]);

  // Pause, off-screen and hidden-tab also freeze the SVG signals (absent in jsdom, hence the optional calls).
  useEffect(() => {
    if (flowing) svgRef.current?.unpauseAnimations?.();
    else svgRef.current?.pauseAnimations?.();
  }, [flowing]);

  const onKey = (i: number) => (e: KeyboardEvent<SVGGElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      setActive(i);
    }
  };

  const node = NODES[active]!;

  return (
    <section ref={loop.ref} id="platform" aria-labelledby="platform-heading" className={`${sectionY} ${inkBand}`}>
      <div className={container}>
        <h2 id="platform-heading" className={`${inkH2} max-w-3xl`}>One call in. Your whole business moves.</h2>
        <p className="mt-5 max-w-2xl text-base leading-relaxed text-on-inverse-muted sm:text-lg">
          Sarah isn’t a phone bot bolted onto your stack. She’s the front door to a system that books, dispatches,
          quotes and collects, wired together end to end.
        </p>

        <div
          onFocus={(e) => {
            try { if (e.target.matches(':focus-visible')) setHovering(true); } catch { /* selector unsupported: no hold */ }
          }}
          onBlur={() => setHovering(false)}
        >
          {/* Desktop: the live network */}
          <svg ref={svgRef} viewBox="0 0 1200 600" className="mt-12 hidden h-auto w-full lg:block" role="group" aria-label="Vireek platform map. Select a capability to read about it.">
            <defs>
              <pattern id="pm-dots" width="16" height="16" patternUnits="userSpaceOnUse">
                <circle cx="1.5" cy="1.5" r="1" className="fill-on-inverse" opacity={0.14} />
              </pattern>
              <radialGradient id="pm-glow" className="text-cta">
                <stop offset="0%" stopColor="currentColor" stopOpacity={0.45} />
                <stop offset="100%" stopColor="currentColor" stopOpacity={0} />
              </radialGradient>
            </defs>
            <rect width="1200" height="600" fill="url(#pm-dots)" aria-hidden="true" />
            <circle cx={CORE.x} cy={CORE.y} r={190} fill="url(#pm-glow)" aria-hidden="true">
              {!reduced && <animate attributeName="r" values="190;208;190" dur="4s" repeatCount="indefinite" />}
            </circle>

            {NODES.map((n, i) => (
              <g key={n.label} aria-hidden="true">
                <path id={`pm-path-${i}`} d={pathFor(n)} className="fill-none stroke-on-inverse" strokeOpacity={0.16} strokeWidth={1.5} />
                {i === active && (
                  <path d={pathFor(n)} className="fill-none stroke-cta" strokeWidth={2.5} strokeDasharray={reduced ? undefined : '7 7'}>
                    {!reduced && <animate attributeName="stroke-dashoffset" from="0" to="-14" dur="0.8s" repeatCount="indefinite" />}
                  </path>
                )}
                {!reduced && [0, 1.6].map((off) => (
                  <circle key={off} r={i === active ? 5.5 : 3.5} className={i === active ? 'fill-on-inverse' : 'fill-cta'}>
                    <animateMotion dur="3.2s" begin={`-${(i * 0.4 + off).toFixed(1)}s`} keyPoints="1;0" keyTimes="0;1" calcMode="linear" repeatCount="indefinite">
                      <mpath href={`#pm-path-${i}`} />
                    </animateMotion>
                  </circle>
                ))}
              </g>
            ))}

            {NODES.map((n, i) => {
              const on = i === active;
              const Icon = n.icon;
              const chipX = n.x < CORE.x ? n.x - 269 : n.x + 85;
              return (
                <g key={n.label}>
                  {n.chips.map((chip, k) => (
                    <g key={chip} aria-hidden="true" opacity={on ? 1 : 0.65}>
                      {!reduced && !on && (
                        <animate attributeName="opacity" values="0.45;0.85;0.45" dur="6s" begin={`${(i * 0.7 + k * 1.9).toFixed(1)}s`} repeatCount="indefinite" />
                      )}
                      <rect x={chipX + k * 94} y={n.y - 17} width={90} height={34} rx={8} className={on ? 'fill-cta stroke-cta' : 'fill-surface-inverse stroke-on-inverse'} strokeOpacity={0.3} />
                      <text x={chipX + k * 94 + 45} y={n.y} textAnchor="middle" dominantBaseline="central" className={`text-[14px] ${on ? 'fill-on-cta' : 'fill-on-inverse'}`}>{chip}</text>
                    </g>
                  ))}
                  {on && !reduced && !stopped && (
                    <rect key={active} aria-hidden="true" x={n.x - 75} y={n.y - 24} width={150} height={48} rx={11} className="origin-center animate-ping fill-none stroke-cta [animation-iteration-count:1] [animation-fill-mode:forwards] [transform-box:fill-box]" />
                  )}
                  <g
                    role="button"
                    tabIndex={0}
                    aria-pressed={on}
                    aria-label={`${n.label}: ${n.title}`}
                    onClick={() => setActive(i)}
                    onMouseEnter={() => setActive(i)}
                    onPointerEnter={(e) => { if (e.pointerType === 'mouse') setHovering(true); }}
                    onPointerLeave={() => setHovering(false)}
                    onKeyDown={onKey(i)}
                    className="group cursor-pointer outline-none"
                  >
                    <rect x={n.x - 75} y={n.y - 24} width={150} height={48} rx={11} strokeWidth={2} className={`transition-colors duration-slow group-focus-visible:stroke-accent ${on ? 'fill-on-inverse stroke-on-inverse' : 'fill-cta stroke-cta'}`} />
                    <Icon aria-hidden="true" x={n.x - 63} y={n.y - 9} width={18} height={18} className={`pointer-events-none ${on ? 'text-surface-inverse' : 'text-on-cta'}`} />
                    <text x={n.x + 12} y={n.y} textAnchor="middle" dominantBaseline="central" className={`pointer-events-none text-[16px] font-semibold ${on ? 'fill-surface-inverse' : 'fill-on-cta'}`}>{n.label}</text>
                  </g>
                </g>
              );
            })}

            <g aria-hidden="true">
              <rect x={518} y={218} width={164} height={164} rx={32} className="fill-none stroke-cta" strokeOpacity={0.4}>
                {!reduced && <animate attributeName="stroke-opacity" values="0.2;0.7;0.2" dur="3.2s" repeatCount="indefinite" />}
              </rect>
              <rect x={530} y={230} width={140} height={140} rx={24} className="fill-surface-inverse stroke-cta" strokeWidth={2} />
              <rect x={530} y={230} width={140} height={140} rx={24} className="fill-cta" opacity={0.28} />
              <circle cx={600} cy={263} r={7} className="fill-accent" />
              <text x={600} y={308} textAnchor="middle" dominantBaseline="central" className="fill-on-inverse font-display text-[36px] font-semibold">Sarah</text>
              <text x={600} y={343} textAnchor="middle" dominantBaseline="central" className="fill-on-inverse text-[14px]">Voice AI</text>
            </g>
          </svg>

          {/* Phone and tablet: the same map as a vertical hub. Inputs on the left, outputs on the right, one trunk into Sarah. */}
          <div className="pm-mobile relative mx-auto mt-10 max-w-md lg:hidden" data-paused={String(!flowing)}>
            <span aria-hidden="true" className="pointer-events-none absolute inset-x-6 -top-6 h-44 rounded-full bg-cta opacity-25 blur-3xl" />
            <div className="relative mx-auto flex w-44 flex-col items-center rounded-3xl border-2 border-cta bg-surface-inverse px-4 py-5 text-center">
              <span aria-hidden="true" className="h-2 w-2 rounded-full bg-accent" />
              <span className="mt-2 font-display text-3xl font-semibold leading-none text-on-inverse">Sarah</span>
              <span className="mt-1.5 text-xs text-on-inverse-muted">Voice AI</span>
            </div>

            <div className="relative pt-6">
              <span aria-hidden="true" className="absolute bottom-8 left-1/2 top-0 w-px -translate-x-1/2 bg-cta">
                {!reduced && [0, 1.07, 2.13].map((d) => <i key={d} className="pm-dot bg-on-inverse" style={{ '--d': `${d}s` } as CSSProperties} />)}
              </span>
              <div className="relative grid gap-y-3">
                {[0, 1, 2, 3].map((r) => (
                  <div key={r} className="grid grid-cols-2 gap-x-8">
                    {[NODES[r]!, NODES[r + 4]!].map((n, side) => {
                      const i = r + side * 4;
                      const on = i === active;
                      return (
                        <div key={n.label} className="relative">
                          <span
                            aria-hidden="true"
                            className={`absolute top-1/2 h-px w-4 transition-colors duration-slow ${on ? 'bg-on-inverse' : 'bg-cta'}`}
                            style={side === 0 ? { insetInlineEnd: '-1rem' } : { insetInlineStart: '-1rem' }}
                          />
                          <button
                            type="button"
                            aria-pressed={on}
                            aria-label={`${n.label}: ${n.title}`}
                            onClick={() => {
                              setActive(i);
                              setStopped(true);
                            }}
                            className={`focus-ring flex h-full min-h-[64px] w-full flex-col justify-center gap-1 rounded-xl border-2 px-3 py-2 text-start transition-colors duration-slow ${on ? 'border-on-inverse bg-on-inverse text-surface-inverse' : 'border-cta bg-cta text-on-cta'}`}
                          >
                            <span className="flex items-center gap-2 text-sm font-semibold">
                              <n.icon aria-hidden="true" className="h-4 w-4 shrink-0" />
                              {n.label}
                            </span>
                            <span aria-hidden="true" className="text-[11px] leading-tight opacity-80">{n.chips.join(' · ')}</span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div aria-hidden="true" className="mt-10 grid grid-cols-8 gap-1.5">
            {TOUR.map((n, k) => (
              <span key={n} className={`h-1 rounded-full bg-cta transition-opacity duration-slow ${k <= TOUR.indexOf(active) ? 'opacity-100' : 'opacity-25'}`} />
            ))}
          </div>

          <div className="grid gap-6 pt-8 lg:min-h-[11rem] lg:grid-cols-[1.1fr_1fr] lg:gap-16" aria-live={touring ? 'off' : 'polite'}>
            <div>
              <p className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-on-inverse-muted">
                <span aria-hidden="true" className="h-2 w-2 rounded-full bg-accent" />
                <span>Example call, step {TOUR.indexOf(active) + 1} of {TOUR.length}</span>
                <span className="font-semibold text-on-inverse">{node.step}</span>
              </p>
              <h3 className="font-display text-2xl font-semibold leading-snug tracking-tight text-on-inverse sm:text-3xl">{node.title}</h3>
              <p className="mt-3 max-w-xl text-base leading-relaxed text-on-inverse-muted">{node.body}</p>
            </div>
            <ul className="grid content-start gap-3 text-base text-on-inverse">
              {node.points.map((p) => (
                <li key={p} className="flex gap-3">
                  <span aria-hidden="true" className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-cta" />
                  {p}
                </li>
              ))}
            </ul>
          </div>
        </div>

        {!reduced && (
          <button type="button" onClick={() => setStopped((s) => !s)} className="focus-ring mt-6 inline-flex min-h-[44px] items-center gap-2 text-sm font-semibold text-on-inverse-muted">
            {stopped ? <Play aria-hidden="true" className="h-4 w-4" /> : <Pause aria-hidden="true" className="h-4 w-4" />}
            {stopped ? 'Play animation' : 'Pause animation'}
          </button>
        )}
      </div>
    </section>
  );
}
