import { Link } from 'react-router-dom';
import { Img } from '@/components/ui/Img';
import { VerifiedBadge } from '@/components/ui/VerifiedBadge';
import { FOUNDER_BIO, FOUNDER_NAME, FOUNDER_TITLE } from '@/lib/founder';
import { BLOCKS, container, sectionY } from './sectionStyles';

/** Square black-and-white portrait (640×640 WebP), shown in a circle with a slowly rotating dashed ring. */
const PHOTO = { src: '/founder-avatar-bw.webp', width: 640, height: 640 } as const;

/**
 * Short "who is behind this" block. Renders nothing while FOUNDER_NAME in src/lib/founder.ts is still the
 * placeholder (equal to the title), so a card reading "Founder & CEO / Founder & CEO" can never ship.
 * The portrait and the name are one link to the full founder page at /founder.
 * Colour: the whole note sits on a solid Sage block (Anthropic art-tile look). Everything inside inherits the
 * block's Slate text, so no text-text-* class is used here (those flip to Ivory in dark mode and would fail on Sage).
 */
export function FounderNote() {
  const name = FOUNDER_NAME.trim();
  if (!name || name === FOUNDER_TITLE) return null;

  return (
    <section id="founder" aria-labelledby="founder-heading" className={`${sectionY} border-t border-border`}>
      <div className={container}>
        <div className={`rounded-2xl p-6 sm:p-10 ${BLOCKS.sage.box}`}>
          <p id="founder-heading" className="text-xs font-semibold uppercase tracking-[0.16em]">Who is behind Vireek</p>

          <figure className="mt-8 border-s-2 border-surface-inverse ps-6 sm:mt-10 sm:ps-10">
            <blockquote className="max-w-3xl font-display text-xl font-medium leading-snug tracking-tight sm:text-2xl lg:text-[1.75rem] lg:leading-[1.35]">
              <p>{FOUNDER_BIO}</p>
            </blockquote>

            <figcaption className="mt-8">
              <Link
                to="/founder"
                className="focus-ring group inline-flex items-center gap-4 rounded-lg"
              >
                <span className="relative grid h-28 w-28 shrink-0 place-items-center sm:h-32 sm:w-32" aria-hidden="true">
                  <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full animate-[spin_16s_linear_infinite]" fill="none">
                    <circle cx="50" cy="50" r="48.5" pathLength="40" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeDasharray="1.1 0.9" />
                  </svg>
                  <span className="h-[84%] w-[84%] overflow-hidden rounded-full">
                    <Img
                      src={PHOTO.src}
                      width={PHOTO.width}
                      height={PHOTO.height}
                      decorative
                      className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                  </span>
                </span>
                <span className="min-w-0">
                  <span className="flex items-center gap-1.5 text-sm font-semibold underline decoration-transparent underline-offset-4 transition-colors group-hover:decoration-current">
                    {name}
                    <VerifiedBadge size={15} />
                  </span>
                  <span className="block text-sm">{FOUNDER_TITLE}</span>
                </span>
              </Link>
            </figcaption>
          </figure>
        </div>
      </div>
    </section>
  );
}
