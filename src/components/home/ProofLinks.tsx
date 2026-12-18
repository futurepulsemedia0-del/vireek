import { ArrowRight, BarChart3, Calculator, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { trackHomeCta } from '@/lib/homeAnalytics';
import type { HomeCtaId } from '@/lib/homeAnalytics';
import { TONES, container, eyebrow, h2, type Tone } from './sectionStyles';

/**
 * "Check it yourself" row: the three public pages that back up the homepage claims.
 * Every card is a real, public (no login) route:
 *   /calculator           – revenue calculator
 *   /trust                – Trust Center
 *   /open-voice-benchmark – public voice-agent benchmark (/benchmarks redirects here, see App.tsx)
 *
 * Compact on purpose: header and lead share one row on tablet and laptop, each card is one link
 * with a verb kicker, a two-line description and an arrow (no separate footer link), so the whole
 * section is roughly half the height of the old three-row cards.
 */
const ITEMS: ReadonlyArray<{
  id: HomeCtaId;
  to: string;
  Icon: typeof Calculator;
  tone: Tone;
  /** Whole class strings (Tailwind only generates classes it can read in full). */
  kickerClass: string;
  kicker: string;
  title: string;
  text: string;
  cta: string;
}> = [
  {
    id: 'proof_calculator',
    to: '/calculator',
    Icon: Calculator,
    tone: 'cta',
    kickerClass: 'text-cta-text',
    kicker: 'Test it',
    title: 'Revenue calculator',
    text: 'Enter your own call volume and job value to see what missed calls may be costing you.',
    cta: 'Open the calculator',
  },
  {
    id: 'proof_trust',
    to: '/trust',
    Icon: ShieldCheck,
    tone: 'success',
    kickerClass: 'text-success-text',
    kicker: 'Verify it',
    title: 'Trust Center',
    text: 'See how we handle security, privacy and AI disclosure, and what we do and do not claim.',
    cta: 'Visit the Trust Center',
  },
  {
    id: 'proof_benchmarks',
    to: '/open-voice-benchmark',
    Icon: BarChart3,
    tone: 'info',
    kickerClass: 'text-info-text',
    kicker: 'Compare it',
    title: 'Open Voice Benchmark',
    text: 'A public leaderboard with the methodology behind it, so voice agents can be compared on the same scenarios.',
    cta: 'See the benchmarks',
  },
];

export function ProofLinks() {
  return (
    <section id="proof" aria-labelledby="proof-links-heading" className="border-t border-border py-12 sm:py-14">
      <div className={container}>
        <div className="md:flex md:items-end md:justify-between md:gap-10">
          <div>
            <p className={eyebrow}>Check it yourself</p>
            <h2 id="proof-links-heading" className={h2}>Run the numbers. Read the proof.</h2>
          </div>
          <p className="mt-3 max-w-md text-base leading-relaxed text-text-secondary md:mt-0 md:pb-1">
            Three public pages that let you test our claims instead of taking our word for it. No login needed.
          </p>
        </div>

        <ul className="mt-7 grid gap-3 md:grid-cols-3 md:gap-4">
          {ITEMS.map(({ id, to, Icon, tone, kickerClass, kicker, title, text, cta }) => (
            <li key={id}>
              <Link
                to={to}
                onClick={() => trackHomeCta(id)}
                className="focus-ring group relative flex h-full flex-col overflow-hidden rounded-xl border border-border bg-bg-secondary p-4 transition-[border-color,background-color,transform,box-shadow] duration-200 hover:border-text-primary hover:bg-bg-tertiary sm:p-5 motion-safe:hover:-translate-y-0.5"
              >
                {/* A thin bar in the card's tone draws in from the start edge on hover and focus. */}
                <span
                  aria-hidden="true"
                  className={`absolute inset-x-0 top-0 h-0.5 origin-left scale-x-0 transition-transform duration-300 ease-out rtl:origin-right group-hover:scale-x-100 group-focus-visible:scale-x-100 ${TONES[tone].bar}`}
                />
                <div className="flex items-center gap-3">
                  <span
                    className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg transition-transform duration-200 motion-safe:group-hover:scale-105 ${TONES[tone].tile}`}
                  >
                    <Icon size={20} aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className={`text-xs font-semibold uppercase tracking-wide rtl:normal-case rtl:tracking-normal ${kickerClass}`}>{kicker}</p>
                    <h3 className="font-display text-lg font-semibold leading-tight text-text-primary">{title}</h3>
                  </div>
                  <span
                    aria-hidden="true"
                    className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-border text-text-primary transition-colors duration-200 group-hover:border-text-primary"
                  >
                    <ArrowRight
                      size={16}
                      className="transition-transform duration-200 rtl:-scale-x-100 motion-safe:group-hover:translate-x-0.5 motion-safe:rtl:group-hover:-translate-x-0.5"
                    />
                  </span>
                </div>
                <p className="mt-3 text-sm leading-snug text-text-secondary">{text}</p>
                <span className="sr-only">{cta}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
