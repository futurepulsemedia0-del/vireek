import { Link } from 'react-router-dom';
import { Img } from '@/components/ui/Img';
import { VerifiedBadge } from '@/components/ui/VerifiedBadge';
import { FOUNDER_BIO, FOUNDER_NAME, FOUNDER_TITLE } from '@/lib/founder';
import { container, eyebrow, sectionY } from './sectionStyles';

/** Compressed portrait (320×430 WebP, ~6 KB), shown as a small round avatar. */
const PHOTO = { src: '/founder-home-320.webp', width: 320, height: 430 } as const;

/**
 * Short "who is behind this" block. Renders nothing while FOUNDER_NAME in src/lib/founder.ts is still the
 * placeholder (equal to the title), so a card reading "Founder & CEO / Founder & CEO" can never ship.
 * The avatar (with a slowly rotating dashed ring) and the name are one link to the full founder page at /founder.
 * The ring stops for visitors who prefer reduced motion.
 */
export function FounderNote() {
  const name = FOUNDER_NAME.trim();
  if (!name || name === FOUNDER_TITLE) return null;

  return (
    <section id="founder" aria-labelledby="founder-heading" className={`${sectionY} border-t border-border`}>
      <div className={container}>
        <p id="founder-heading" className={eyebrow}>Who is behind Vireek</p>

        <figure className="mt-8 border-l border-border pl-6 sm:mt-10 sm:pl-10">
          <blockquote className="max-w-3xl font-display text-xl font-medium leading-snug tracking-tight text-text-primary sm:text-2xl lg:text-[1.75rem] lg:leading-[1.35]">
            <p>{FOUNDER_BIO}</p>
          </blockquote>

          <figcaption className="mt-8">
            <Link
              to="/founder"
              className="focus-ring group inline-flex items-center gap-3 rounded-lg"
            >
              <span className="relative h-[72px] w-[72px] shrink-0" aria-hidden="true">
                <svg
                  viewBox="0 0 56 56"
                  className="absolute inset-0 h-full w-full animate-spin text-[#0A84FF] motion-reduce:animate-none"
                  style={{ animationDuration: '16s' }}
                  focusable="false"
                >
                  <circle
                    cx="28"
                    cy="28"
                    r="26"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.75"
                    strokeLinecap="round"
                    strokeDasharray="7 4.669"
                  />
                </svg>
                <span className="absolute inset-[7px] overflow-hidden rounded-full bg-[#d7d7d7]">
                  <Img
                    src={PHOTO.src}
                    width={PHOTO.width}
                    height={PHOTO.height}
                    decorative
                    className="absolute left-1/2 top-0 h-auto w-[85%] -translate-x-1/2 transition-opacity group-hover:opacity-90"
                  />
                </span>
              </span>
              <span className="min-w-0">
                <span className="flex items-center gap-1.5 text-sm font-semibold text-text-primary underline decoration-transparent underline-offset-4 transition-colors group-hover:decoration-text-primary">
                  {name}
                  <VerifiedBadge size={15} />
                </span>
                <span className="block text-sm text-text-secondary">{FOUNDER_TITLE}</span>
              </span>
            </Link>
          </figcaption>
        </figure>
      </div>
    </section>
  );
}
