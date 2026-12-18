import { useCallback, useEffect, useRef, useState } from 'react';
import { usePrefersReducedMotion } from '@/lib/usePrefersReducedMotion';
import { CallExample, ForwardingExample, JobExample } from './ExampleUi';
import { container, eyebrow, h2, sectionY, BLOCKS } from './sectionStyles';

const STEPS = [
  { title: 'Forward your number', body: 'Keep your number. Point it at Sarah and tell her your services, hours and service area.', visual: <ForwardingExample /> },
  { title: 'Sarah answers', body: 'She greets the caller, asks the right questions, and flags emergencies.', visual: <CallExample /> },
  { title: 'The job lands on your calendar', body: 'She books a slot and texts the customer. You get a summary of the call.', visual: <JobExample /> },
] as const;

const STEP_BLOCKS = ['sky', 'clay', 'sage'] as const;

/**
 * Phones: the three steps sit in ONE horizontal scroll-snap row (about one card tall instead of three stacked),
 * the next card peeks in so it is obvious the row scrolls, and dots show / jump to the current step.
 * md and up: the original three-column grid, unchanged.
 */
export function HowItWorks() {
  const listRef = useRef<HTMLOListElement>(null);
  const [active, setActive] = useState(0);
  const reduceMotion = usePrefersReducedMotion();

  // Which card is nearest the centre of the row. Uses geometry (not scrollLeft), so it also works in RTL.
  const syncActive = useCallback(() => {
    const list = listRef.current;
    if (!list) return;
    const mid = list.getBoundingClientRect().left + list.clientWidth / 2;
    let best = 0;
    let bestDist = Number.POSITIVE_INFINITY;
    Array.from(list.children).forEach((el, i) => {
      const r = el.getBoundingClientRect();
      const d = Math.abs(r.left + r.width / 2 - mid);
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    });
    setActive(best);
  }, []);

  useEffect(() => {
    const list = listRef.current;
    if (!list) return undefined;
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(syncActive);
    };
    list.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      list.removeEventListener('scroll', onScroll);
    };
  }, [syncActive]);

  const goTo = (i: number) => {
    const el = listRef.current?.children[i] as HTMLElement | undefined;
    // block:'nearest' keeps the page from jumping vertically; only the row moves.
    el?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', inline: 'start', block: 'nearest' });
  };

  return (
    <section id="how-it-works" aria-labelledby="how-heading" className={`${sectionY} border-t border-border`}>
      <div className={container}>
        <p className={eyebrow}>How it works</p>
        <h2 id="how-heading" className={h2}>Live in three steps</h2>

        <ol
          ref={listRef}
          tabIndex={0}
          aria-label="Steps. Swipe sideways to see each step."
          className="no-scrollbar -mx-5 mt-6 flex snap-x snap-mandatory scroll-px-5 items-stretch gap-3 overflow-x-auto overscroll-x-contain px-5 pb-1 focus-visible:outline-offset-[-2px] sm:-mx-6 sm:mt-8 sm:scroll-px-6 sm:px-6 md:mx-0 md:mt-10 md:grid md:snap-none md:grid-cols-3 md:gap-6 md:overflow-visible md:px-0 md:pb-0"
        >
          {STEPS.map((s, i) => (
            <li
              key={s.title}
              className={`flex w-[86%] max-w-[22rem] shrink-0 snap-start flex-col gap-3 rounded-2xl p-4 sm:w-[60%] sm:max-w-none md:w-auto md:shrink md:gap-4 md:p-5 ${BLOCKS[STEP_BLOCKS[i % STEP_BLOCKS.length]].box}`}
            >
              <div>
                <p className="flex items-center gap-2.5 font-display text-sm font-semibold">
                  <span aria-hidden="true" className="flex h-6 w-6 items-center justify-center rounded-full bg-surface-inverse text-xs font-semibold text-on-inverse md:h-7 md:w-7">{i + 1}</span>
                  Step {i + 1}
                </p>
                <h3 className="mt-1.5 text-base font-semibold md:mt-2 md:text-lg">{s.title}</h3>
                <p className="mt-1 text-sm leading-snug md:mt-1.5 md:leading-relaxed">{s.body}</p>
              </div>
              <div className="mt-auto">{s.visual}</div>
            </li>
          ))}
        </ol>

        {/* Progress dots: phones/tablets only. Each is a real button, so keyboard and screen-reader users can jump too. */}
        <div className="mt-3 flex items-center justify-center gap-1 md:hidden" role="group" aria-label="Choose a step">
          {STEPS.map((s, i) => (
            <button
              key={s.title}
              type="button"
              onClick={() => goTo(i)}
              aria-label={`Step ${i + 1}: ${s.title}`}
              aria-current={active === i ? 'step' : undefined}
              className="focus-ring flex h-8 w-8 items-center justify-center rounded-full"
            >
              <span
                aria-hidden="true"
                className={`block h-2 rounded-full bg-text-primary transition-all duration-200 motion-reduce:transition-none ${active === i ? 'w-6 opacity-90' : 'w-2 opacity-25'}`}
              />
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
