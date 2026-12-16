import { Img } from '@/components/ui/Img';
import { VerifiedBadge } from '@/components/ui/VerifiedBadge';
import { FOUNDER_BIO, FOUNDER_NAME, FOUNDER_TITLE } from '@/lib/founder';
import { container, eyebrow, sectionY } from './sectionStyles';

/** Compressed portrait (320×430 WebP, ~6 KB), shown as a small round avatar. */
const PHOTO = { src: '/founder-home-320.webp', width: 320, height: 430 } as const;

/**
 * Short "who is behind this" block. Renders nothing while FOUNDER_NAME in src/lib/founder.ts is still the
 * placeholder (equal to the title), so a card reading "Founder & CEO / Founder & CEO" can never ship.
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

          <figcaption className="mt-8 flex items-center gap-3">
            <Img
              src={PHOTO.src}
              width={PHOTO.width}
              height={PHOTO.height}
              alt={`${name}, ${FOUNDER_TITLE} of Vireek`}
              className="h-11 w-11 shrink-0 rounded-full border border-border object-cover object-top"
            />
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-sm font-semibold text-text-primary">
                <span>{name}</span>
                <VerifiedBadge size={15} />
              </p>
              <p className="text-sm text-text-secondary">{FOUNDER_TITLE}</p>
            </div>
          </figcaption>
        </figure>
      </div>
    </section>
  );
}
