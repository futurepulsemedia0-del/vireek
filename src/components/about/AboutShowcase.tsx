import { useState, type KeyboardEvent } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { SHOWCASE_INTRO, SHOWCASE_SLIDES } from '@/lib/about/aboutContent';
import { ShowcaseArt } from './ShowcaseArt';

const CONTROL =
  'focus-ring inline-flex h-11 w-11 items-center justify-center rounded-control border border-border-strong text-text-primary hover:bg-bg-secondary';

/** Manual carousel: nothing moves unless the reader asks. All slides stay in the DOM for crawlers. */
export function AboutShowcase() {
  const [active, setActive] = useState(0);
  const total = SHOWCASE_SLIDES.length;
  const go = (step: number) => setActive((i) => (i + step + total) % total);

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const rtl = document.documentElement.dir === 'rtl';
    go((event.key === 'ArrowRight') !== rtl ? 1 : -1);
  };

  return (
    <section aria-roledescription="carousel" aria-labelledby="about-showcase-title" className="px-6">
      <div className="mx-auto max-w-6xl rounded-surface bg-bg-tertiary p-6 md:p-10">
        <div className="grid gap-8 lg:grid-cols-[1fr_22.5rem_1fr]">
          <header>
            <h2 id="about-showcase-title" className="font-sans text-xl font-semibold text-text-primary">
              {SHOWCASE_INTRO.title}
            </h2>
            <p className="mt-3 max-w-xs text-text-secondary">{SHOWCASE_INTRO.body}</p>
          </header>

          <div className="aspect-[4/5] w-full max-w-sm overflow-hidden justify-self-center">
            {SHOWCASE_SLIDES.map((slide, i) => (
              <div key={slide.art} hidden={i !== active} className="h-full">
                <ShowcaseArt kind={slide.art} />
              </div>
            ))}
          </div>

          <div className="flex flex-col justify-end">
            <div aria-live="polite" className="min-h-40">
              {SHOWCASE_SLIDES.map((slide, i) => (
                <div
                  key={slide.art}
                  hidden={i !== active}
                  role="group"
                  aria-roledescription="slide"
                  aria-label={`${i + 1} of ${total}`}
                >
                  <h3 className="text-xl font-semibold text-text-primary">{slide.title}</h3>
                  <p className="mt-3 text-text-secondary">{slide.body}</p>
                </div>
              ))}
            </div>
            <div className="mt-6 flex items-center gap-4">
              <button type="button" className={CONTROL} onClick={() => go(-1)} onKeyDown={onKeyDown} aria-label="Previous slide">
                <ArrowLeft size={18} aria-hidden="true" className="rtl:rotate-180" />
              </button>
              <span aria-hidden="true" className="text-sm tabular-nums text-text-secondary">
                {active + 1} / {total}
              </span>
              <button type="button" className={CONTROL} onClick={() => go(1)} onKeyDown={onKeyDown} aria-label="Next slide">
                <ArrowRight size={18} aria-hidden="true" className="rtl:rotate-180" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
