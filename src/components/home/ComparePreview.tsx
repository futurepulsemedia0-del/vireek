import { ArrowRight, Headset, UserRound, Voicemail } from 'lucide-react';
import { Link } from 'react-router-dom';
import { trackHomeCta } from '@/lib/homeAnalytics';
import type { HomeCtaId } from '@/lib/homeAnalytics';
import { TONES, container, eyebrow, h2, lead, sectionY, textLink, type Tone } from './sectionStyles';

/**
 * Short comparison: Vireek vs a human receptionist, an answering service and voicemail.
 * Every sentence restates what the linked pages already say (AIReceptionistVsHumanPage, competitors.ts
 * "answering-service", ComparePage); no numbers, prices or invented benchmarks.
 *   /ai-receptionist-vs-human-receptionist  human receptionist
 *   /compare/answering-service              answering service
 *   /compare                                voicemail (and every other comparison)
 */
const ITEMS: ReadonlyArray<{
  id: HomeCtaId;
  to: string;
  Icon: typeof UserRound;
  tone: Tone;
  rival: string;
  limit: string;
  vireek: string;
  cta: string;
}> = [
  {
    id: 'compare_human',
    to: '/ai-receptionist-vs-human-receptionist',
    Icon: UserRound,
    tone: 'accent',
    rival: 'A human receptionist',
    limit: 'Answers during their shift, one call at a time. Nights and weekends go to voicemail.',
    vireek: 'Sarah picks up around the clock and can take several calls at once. Keep your people for the judgment calls.',
    cta: 'AI vs human receptionist',
  },
  {
    id: 'compare_answering',
    to: '/compare/answering-service',
    Icon: Headset,
    tone: 'info',
    rival: 'An answering service',
    limit: 'A live operator reads a generic script, takes a message and passes it on to you.',
    vireek: 'Sarah is trained on the trades, asks the questions the job needs and books it onto your calendar.',
    cta: 'Vireek vs answering service',
  },
  {
    id: 'compare_voicemail',
    to: '/compare',
    Icon: Voicemail,
    tone: 'warning',
    rival: 'Voicemail',
    limit: 'The caller has to leave a message and wait. Many call the next company instead.',
    vireek: 'Sarah answers right away, flags what is urgent and keeps the job from walking away.',
    cta: 'See every comparison',
  },
];

export function ComparePreview() {
  return (
    <section id="compare" aria-labelledby="compare-heading" className={`${sectionY} border-t border-border`}>
      <div className={container}>
        <p className={eyebrow}>How Vireek compares</p>
        <h2 id="compare-heading" className={h2}>Versus the ways you cover calls today</h2>
        <p className={lead}>A quick look at what changes when Sarah answers instead of a person, a service or voicemail.</p>

        <ul className="mt-10 grid gap-5 md:grid-cols-3">
          {ITEMS.map(({ id, to, Icon, tone, rival, limit, vireek, cta }) => (
            <li key={id} className="flex flex-col rounded-2xl border border-border bg-bg-secondary p-6">
              <span className={`inline-flex h-11 w-11 items-center justify-center rounded-xl ${TONES[tone].tile}`}>
                <Icon size={20} aria-hidden="true" />
              </span>
              <h3 className="mt-5 font-display text-xl font-semibold text-text-primary">{rival}</h3>
              <p className="mt-3 text-sm leading-relaxed text-text-secondary">{limit}</p>
              <p className="mt-3 border-t border-border pt-3 text-sm leading-relaxed text-text-primary">
                <span className="font-semibold">With Vireek: </span>
                {vireek}
              </p>
              <Link to={to} onClick={() => trackHomeCta(id)} className={`${textLink} mt-auto pt-3`}>
                {cta}
                <ArrowRight size={16} aria-hidden="true" className="rtl:-scale-x-100" />
              </Link>
            </li>
          ))}
        </ul>

        <div className="mt-8">
          <Link to="/compare" onClick={() => trackHomeCta('compare_hub')} className={textLink}>
            Compare Vireek with every option
            <ArrowRight size={16} aria-hidden="true" className="rtl:-scale-x-100" />
          </Link>
        </div>
      </div>
    </section>
  );
}
