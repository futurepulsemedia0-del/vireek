import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { container, sectionY, h2, textLink } from './sectionStyles';

const ITEMS = [
  { art: 'escalation', to: '/features/live-escalation', title: 'Live escalation', text: 'How an urgent call gets from Sarah to a person on your team.', cta: 'See how escalation works' },
  { art: 'qualification', to: '/features/lead-qualification', title: 'Lead qualification', text: 'What gets asked on a call, so you know which jobs to take first.', cta: 'Explore lead qualification' },
  { art: 'text-back', to: '/features/sms-text-back', title: 'SMS text-back', text: 'Follow up by text when a caller does not get through.', cta: 'Explore text-back' },
  { art: 'industries', to: '/industries', title: 'Built for your trade', text: 'Find the setup that matches the kind of work you do.', cta: 'Browse industries' },
  { art: 'security', to: '/security', title: 'Security', text: 'How we handle your business data and your customers’ details.', cta: 'Read about security' },
  { art: 'blog', to: '/blog', title: 'From the blog', text: 'Practical reading for owners who run field-service crews.', cta: 'Read the blog' },
] as const;

const arrow =
  'focus-ring inline-flex h-11 w-11 items-center justify-center rounded-lg border border-border text-text-primary hover:bg-bg-tertiary disabled:cursor-default disabled:opacity-40';

export function ExploreShowcase() {
  const track = useRef<HTMLUListElement>(null);
  const [edge, setEdge] = useState({ start: true, end: false });

  const measure = useCallback(() => {
    const el = track.current;
    if (!el) return;
    const x = Math.abs(el.scrollLeft); // negative in RTL
    const next = { start: x <= 2, end: x + el.clientWidth >= el.scrollWidth - 2 };
    setEdge((prev) => (prev.start === next.start && prev.end === next.end ? prev : next));
  }, []);

  useEffect(() => {
    measure();
    const el = track.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [measure]);

  const move = (step: 1 | -1) => {
    const el = track.current;
    const card = el?.firstElementChild as HTMLElement | null;
    if (!el || !card) return;
    const rtl = getComputedStyle(el).direction === 'rtl' ? -1 : 1;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollBy({ left: step * rtl * (card.offsetWidth + 16), behavior: calm ? 'auto' : 'smooth' });
  };

  return (
    <section aria-labelledby="explore-heading" className={sectionY}>
      <div className={container}>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h2 id="explore-heading" className={h2}>Explore Vireek</h2>
          <div className="flex gap-2">
            <button type="button" className={arrow} onClick={() => move(-1)} disabled={edge.start} aria-label="Previous cards">
              <ChevronLeft aria-hidden="true" className="h-5 w-5 rtl:rotate-180" />
            </button>
            <button type="button" className={arrow} onClick={() => move(1)} disabled={edge.end} aria-label="Next cards">
              <ChevronRight aria-hidden="true" className="h-5 w-5 rtl:rotate-180" />
            </button>
          </div>
        </div>

        <ul ref={track} onScroll={measure} className="mt-8 flex snap-x snap-mandatory gap-4 overflow-x-auto overscroll-x-contain p-1 pb-4">
          {ITEMS.map((item) => (
            <li key={item.art} className="w-[78%] shrink-0 snap-start sm:w-[44%] lg:w-[calc((100%-3rem)/3.5)]">
              <Link to={item.to} className="focus-ring group block rounded-xl">
                <div className="relative aspect-[4/5] overflow-hidden rounded-xl bg-bg-tertiary">
                  <img
                    src={`/explore/${item.art}.svg`}
                    alt=""
                    width={400}
                    height={500}
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03] motion-reduce:transform-none motion-reduce:transition-none"
                  />
                  <h3
                    className="absolute inset-x-0 bottom-0 px-5 pb-5 pt-16 font-display text-xl font-semibold"
                    style={{ color: 'rgb(var(--static-white))', background: 'linear-gradient(transparent, rgb(var(--static-black) / 0.72))' }}
                  >
                    {item.title}
                  </h3>
                </div>
                <p className="mt-4 text-base leading-relaxed text-text-primary">{item.text}</p>
                <span className={`${textLink} !text-cta-text !no-underline group-hover:!underline`}>
                  {item.cta}
                  <ChevronRight aria-hidden="true" className="h-4 w-4 rtl:rotate-180" />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
