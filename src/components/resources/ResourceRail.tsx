import { useCallback, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { ResourceGlyph } from '@/components/resources/ResourceGlyph';
import { KIND_LABEL, resourcePath } from '@/lib/resources';
import type { Resource } from '@/lib/resources';
import './resources-hub.css';

const pad = (n: number) => String(n).padStart(2, '0');

export function ResourceRail({ resources }: { resources: Resource[] }) {
  const track = useRef<HTMLUListElement>(null);
  const [index, setIndex] = useState(0);

  const stepWidth = () => track.current?.firstElementChild?.getBoundingClientRect().width ?? 0;

  const onScroll = useCallback(() => {
    const el = track.current;
    const width = stepWidth();
    if (el && width > 0) setIndex(Math.round(el.scrollLeft / width));
  }, []);

  const move = (direction: 1 | -1) => {
    const el = track.current;
    if (!el) return;
    const behavior: ScrollBehavior = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
    const max = el.scrollWidth - el.clientWidth;
    // Wrap around at either end.
    if (direction === 1 && el.scrollLeft >= max - 2) el.scrollTo({ left: 0, behavior });
    else if (direction === -1 && el.scrollLeft <= 2) el.scrollTo({ left: max, behavior });
    else el.scrollBy({ left: direction * stepWidth(), behavior });
  };

  const arrow = 'focus-ring flex h-11 w-11 items-center justify-center rounded-control bg-bg-tertiary text-text-primary hover:bg-border';

  return (
    <div>
      <ul ref={track} onScroll={onScroll} className="rail flex snap-x snap-mandatory overflow-x-auto [scrollbar-width:none]">
        {resources.map((r) => (
          <li key={r.slug} className="shrink-0 basis-[84%] snap-start sm:basis-1/2 lg:basis-1/4">
            <Link to={resourcePath(r.slug)} className="rail-item focus-ring group block h-full border-t border-border py-6 pr-6 text-text-primary">
              <span className="flex items-center gap-3.5">
                <ResourceGlyph slug={r.slug} />
                <span>
                  <span className="block text-base font-bold leading-snug">
                    {r.title}
                    <ArrowRight size={14} aria-hidden="true" className="ml-1 inline opacity-0 transition-opacity group-hover:opacity-100" />
                  </span>
                  <span className="block text-sm text-text-secondary">{KIND_LABEL[r.kind]}</span>
                </span>
              </span>
              <span className="mt-4 block text-sm leading-relaxed text-text-secondary">{r.summary}</span>
            </Link>
          </li>
        ))}
      </ul>
      <div className="mt-6 flex items-center justify-between">
        <button type="button" className={arrow} onClick={() => move(-1)} aria-label="Previous resources">
          <ArrowLeft size={18} aria-hidden="true" />
        </button>
        <span className="text-xs tabular-nums text-text-secondary">
          {pad(Math.min(index + 1, resources.length))} / {pad(resources.length)}
        </span>
        <button type="button" className={arrow} onClick={() => move(1)} aria-label="Next resources">
          <ArrowRight size={18} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
