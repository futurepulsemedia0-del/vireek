import { ArrowRight, CalendarClock, ClipboardCheck, Inbox, SmilePlus } from 'lucide-react';
import { Link } from 'react-router-dom';
import { USE_CASES, useCasePath } from '@/lib/useCases';
import { TONES, container, eyebrow, h2, type Tone } from './sectionStyles';

/**
 * Compact "what else is inside" strip: capabilities that exist in the product (see FeaturesPage) but had no
 * place on the homepage, plus links to the use-case pages. Kept short on purpose: one block of tiles and one
 * block of links. No figures or timings are stated here; the feature pages carry the detail.
 *
 * Phones: ONE bordered list (icon left, text right, hairline dividers) instead of four stacked cards, so the
 * section is roughly half as tall. From `sm` up it is the familiar grid of cards (2 columns, then 4).
 */
const TILES: ReadonlyArray<{ Icon: typeof Inbox; tone: Tone; title: string; text: string }> = [
  { Icon: CalendarClock, tone: 'cta', title: 'Reschedule by text', text: 'A customer texts to reschedule and Sarah offers new open slots. The booking updates itself.' },
  { Icon: Inbox, tone: 'info', title: 'One inbox for leads', text: 'Messages from Facebook, Angi, Thumbtack and Google chat land in a single thread.' },
  { Icon: SmilePlus, tone: 'success', title: 'Tone alerts', text: 'Every call is scored for sentiment, with an alert when a conversation goes badly.' },
  { Icon: ClipboardCheck, tone: 'accent', title: 'Daily call checks', text: 'Sample calls are graded for professionalism, empathy and accuracy.' },
];

export function MoreInside() {
  return (
    <section aria-labelledby="more-inside-heading" className="border-t border-border py-10 sm:py-14">
      <div className={container}>
        <p className={eyebrow}>Also inside</p>
        <h2 id="more-inside-heading" className={h2}>The details that keep the work moving</h2>

        <ul className="mt-5 divide-y divide-border rounded-xl border border-border bg-bg-secondary px-4 sm:mt-7 sm:grid sm:grid-cols-2 sm:gap-3 sm:divide-y-0 sm:rounded-none sm:border-0 sm:bg-transparent sm:px-0 lg:grid-cols-4 lg:gap-4">
          {TILES.map(({ Icon, tone, title, text }) => (
            <li
              key={title}
              className="flex items-start gap-3 py-3.5 sm:block sm:rounded-xl sm:border sm:border-border sm:bg-bg-secondary sm:p-5"
            >
              <span className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${TONES[tone].tile}`}>
                <Icon size={18} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h3 className="font-display text-base font-semibold leading-tight text-text-primary sm:mt-3">{title}</h3>
                <p className="mt-0.5 text-sm leading-snug text-text-secondary sm:mt-1.5">{text}</p>
              </div>
            </li>
          ))}
        </ul>

        <nav aria-label="Use cases" className="mt-4 sm:mt-6 sm:flex sm:flex-wrap sm:items-center sm:gap-x-5 sm:gap-y-2">
          <p className="text-sm font-semibold text-text-primary">See it in your situation:</p>
          <div className="grid grid-cols-2 gap-x-4 sm:contents">
            {USE_CASES.map((u) => (
              <Link
                key={u.slug}
                to={useCasePath(u.slug)}
                className="focus-ring group inline-flex min-h-[44px] items-center gap-1 text-sm font-semibold text-text-primary underline decoration-border underline-offset-4 hover:decoration-text-primary"
              >
                {u.name}
                <ArrowRight size={14} aria-hidden="true" className="transition-transform group-hover:translate-x-0.5 rtl:-scale-x-100 rtl:group-hover:-translate-x-0.5" />
              </Link>
            ))}
          </div>
        </nav>
      </div>
    </section>
  );
}
