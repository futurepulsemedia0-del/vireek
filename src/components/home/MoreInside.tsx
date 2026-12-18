import { ArrowRight, CalendarClock, ClipboardCheck, Inbox, SmilePlus } from 'lucide-react';
import { Link } from 'react-router-dom';
import { USE_CASES, useCasePath } from '@/lib/useCases';
import { TONES, container, eyebrow, h2, type Tone } from './sectionStyles';

/**
 * Compact "what else is inside" strip: capabilities that exist in the product (see FeaturesPage) but had no
 * place on the homepage, plus links to the use-case pages. Kept short on purpose: one row of tiles and one
 * row of links. No figures or timings are stated here; the feature pages carry the detail.
 */
const TILES: ReadonlyArray<{ Icon: typeof Inbox; tone: Tone; title: string; text: string }> = [
  { Icon: CalendarClock, tone: 'cta', title: 'Reschedule by text', text: 'A customer texts to reschedule and Sarah offers new open slots. The booking updates itself.' },
  { Icon: Inbox, tone: 'info', title: 'One inbox for leads', text: 'Messages from Facebook, Angi, Thumbtack and Google chat land in a single thread.' },
  { Icon: SmilePlus, tone: 'success', title: 'Tone alerts', text: 'Every call is scored for sentiment, with an alert when a conversation goes badly.' },
  { Icon: ClipboardCheck, tone: 'accent', title: 'Daily call checks', text: 'Sample calls are graded for professionalism, empathy and accuracy.' },
];

export function MoreInside() {
  return (
    <section aria-labelledby="more-inside-heading" className="border-t border-border py-12 sm:py-14">
      <div className={container}>
        <p className={eyebrow}>Also inside</p>
        <h2 id="more-inside-heading" className={h2}>The details that keep the work moving</h2>

        <ul className="mt-7 grid gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:gap-4">
          {TILES.map(({ Icon, tone, title, text }) => (
            <li key={title} className="rounded-xl border border-border bg-bg-secondary p-4 sm:p-5">
              <span className={`inline-flex h-9 w-9 items-center justify-center rounded-lg ${TONES[tone].tile}`}>
                <Icon size={18} aria-hidden="true" />
              </span>
              <h3 className="mt-3 font-display text-base font-semibold leading-tight text-text-primary">{title}</h3>
              <p className="mt-1.5 text-sm leading-snug text-text-secondary">{text}</p>
            </li>
          ))}
        </ul>

        <nav aria-label="Use cases" className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2">
          <span className="text-sm font-semibold text-text-primary">See it in your situation:</span>
          {USE_CASES.map((u) => (
            <Link
              key={u.slug}
              to={useCasePath(u.slug)}
              className="focus-ring group inline-flex min-h-[44px] items-center gap-1 text-sm font-semibold text-text-primary underline decoration-border underline-offset-4 hover:decoration-text-primary"
            >
              {u.name}
              <ArrowRight size={14} aria-hidden="true" className="transition-transform group-hover:translate-x-0.5 rtl:-scale-x-100" />
            </Link>
          ))}
        </nav>
      </div>
    </section>
  );
}
