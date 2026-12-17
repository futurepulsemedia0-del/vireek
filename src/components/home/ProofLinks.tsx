import { ArrowRight, BarChart3, Calculator, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { trackHomeCta } from '@/lib/homeAnalytics';
import type { HomeCtaId } from '@/lib/homeAnalytics';
import { TONES, container, eyebrow, h2, lead, sectionY, textLink, type Tone } from './sectionStyles';

/**
 * "Check it yourself" row: the three public pages that back up the homepage claims.
 * Every card is a real, public (no login) route:
 *   /calculator           – revenue calculator
 *   /trust                – Trust Center
 *   /open-voice-benchmark – public voice-agent benchmark (/benchmarks redirects here, see App.tsx)
 */
const ITEMS: ReadonlyArray<{
  id: HomeCtaId;
  to: string;
  Icon: typeof Calculator;
  tone: Tone;
  title: string;
  text: string;
  cta: string;
}> = [
  {
    id: 'proof_calculator',
    to: '/calculator',
    Icon: Calculator,
    tone: 'cta',
    title: 'Revenue calculator',
    text: 'Enter your own call volume and job value to see what missed calls may be costing you.',
    cta: 'Open the calculator',
  },
  {
    id: 'proof_trust',
    to: '/trust',
    Icon: ShieldCheck,
    tone: 'success',
    title: 'Trust Center',
    text: 'See how we handle security, privacy and AI disclosure, and what we do and do not claim.',
    cta: 'Visit the Trust Center',
  },
  {
    id: 'proof_benchmarks',
    to: '/open-voice-benchmark',
    Icon: BarChart3,
    tone: 'info',
    title: 'Open Voice Benchmark',
    text: 'A public leaderboard with the methodology behind it, so voice agents can be compared on the same scenarios.',
    cta: 'See the benchmarks',
  },
];

export function ProofLinks() {
  return (
    <section id="proof" aria-labelledby="proof-links-heading" className={`${sectionY} border-t border-border`}>
      <div className={container}>
        <p className={eyebrow}>Check it yourself</p>
        <h2 id="proof-links-heading" className={h2}>Run the numbers. Read the proof.</h2>
        <p className={lead}>Three pages that let you test our claims instead of taking our word for it.</p>

        <ul className="mt-10 grid gap-5 md:grid-cols-3">
          {ITEMS.map(({ id, to, Icon, tone, title, text, cta }) => (
            <li key={id}>
              <Link
                to={to}
                onClick={() => trackHomeCta(id)}
                className="focus-ring group flex h-full flex-col rounded-2xl border border-border bg-bg-secondary p-6 transition-colors hover:bg-bg-tertiary"
              >
                <span className={`inline-flex h-11 w-11 items-center justify-center rounded-xl ${TONES[tone].tile}`}>
                  <Icon size={20} aria-hidden="true" />
                </span>
                <h3 className="mt-5 font-display text-xl font-semibold text-text-primary">{title}</h3>
                <p className="mt-2 flex-1 text-base leading-relaxed text-text-secondary">{text}</p>
                <span className={`${textLink} mt-4 !text-cta-text !no-underline group-hover:!underline`}>
                  {cta}
                  <ArrowRight size={16} aria-hidden="true" className="rtl:-scale-x-100" />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
