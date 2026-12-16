import { Link } from 'react-router-dom';
import { Img } from '@/components/ui/Img';
import { VerifiedBadge } from '@/components/ui/VerifiedBadge';
import { FOUNDER_BIO, FOUNDER_NAME, FOUNDER_TITLE } from '@/lib/founder';
import { BLOCKS, container, sectionY } from './sectionStyles';

/** Compressed portrait (320×430 WebP, ~6 KB), shown as a small round avatar. */
const PHOTO = { src: '/founder-studio-320.webp', width: 320, height: 400 } as const;
/** Flat backdrop of the portrait photo itself (image pixels, not a theme colour): the avatar circle must match it in both themes. */
const PHOTO_BACKDROP = 'bg-[#d7d7d7]'; // color-ok: matches the baked-in backdrop of /founder-home-320.webp

/**
 * Short "who is behind this" block. Renders nothing while FOUNDER_NAME in src/lib/founder.ts is still the
 * placeholder (equal to the title), so a card reading "Founder & CEO / Founder & CEO" can never ship.
 * The avatar (with a slowly rotating dashed ring) and the name are one link to the full founder page at /founder.
 * The ring stops for visitors who prefer reduced motion.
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
                className="focus-ring group inline-flex items-center gap-3 rounded-lg"
              >
                <span className="relative h-[72px] w-[72px] shrink-0" aria-hidden="true">
                  <svg
                    viewBox="0 0 56 56"
                    className="absolute inset-0 h-full w-full animate-spin text-surface-inverse motion-reduce:animate-none"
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
                  <span className={`absolute inset-[7px] overflow-hidden rounded-full ${PHOTO_BACKDROP}`}>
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
