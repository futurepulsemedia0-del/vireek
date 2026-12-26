import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { MarqueeItem } from '@/components/ui/LogoMarquee';
import { usePrefersReducedMotion } from '@/lib/usePrefersReducedMotion';
import './LogoWall.css';

const SLOTS = 6;
/** Fixed visiting order: looks irregular and never picks the same slot twice in a row. */
const ORDER = [0, 4, 2, 3, 1, 5];
export const SWAP_MS = 1800;

interface Slot { item: MarqueeItem; prev?: MarqueeItem }

function Lockup({ item }: { item: MarqueeItem }) {
  return (
    <span className="logo-wall__lockup" data-brand={item.id}>
      <span className="logo-wall__mark">{item.logo}</span>
      <span>{item.name}</span>
    </span>
  );
}

export interface LogoWallProps {
  items: readonly MarqueeItem[];
  /** Accessible name of the full list. */
  label: string;
  paused?: boolean;
}

export function LogoWall({ items, label, paused = false }: LogoWallProps) {
  const reduced = usePrefersReducedMotion();
  const root = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(() => typeof IntersectionObserver === 'undefined');
  const [held, setHeld] = useState(false);
  const [state, setState] = useState(() => ({
    slots: items.slice(0, SLOTS).map((item): Slot => ({ item })),
    queue: items.slice(SLOTS),
    step: 0,
  }));

  useEffect(() => {
    const el = root.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([entry]) => setVisible(Boolean(entry?.isIntersecting)));
    io.observe(el);
    return () => io.disconnect();
  }, [reduced]);

  const running = !reduced && !paused && !held && visible && items.length > SLOTS;

  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      setState(({ slots, queue, step }) => {
        const index = ORDER[step % ORDER.length] ?? 0;
        const [next, ...rest] = queue;
        const old = slots[index];
        if (!next || !old) return { slots, queue, step: step + 1 };
        return {
          slots: slots.map((s, i) => (i === index ? { item: next, prev: old.item } : s)),
          queue: [...rest, old.item],
          step: step + 1,
        };
      });
    }, SWAP_MS);
    return () => window.clearInterval(timer);
  }, [running]);

  if (reduced) {
    return (
      <ul aria-label={label} className="logo-wall">
        {items.map((item) => (
          <li key={item.id} className="logo-wall__slot">
            {item.href ? (
              <Link to={item.href} className="focus-ring rounded-md"><Lockup item={item} /></Link>
            ) : (
              <Lockup item={item} />
            )}
          </li>
        ))}
      </ul>
    );
  }

  return (
    <>
      {/* Screen readers get the complete, stable list; the rotating tiles are visual only. */}
      <ul aria-label={label} className="sr-only">
        {items.map((item) => <li key={item.id}>{item.name}</li>)}
      </ul>
      <div
        ref={root}
        aria-hidden="true"
        dir="ltr"
        className="logo-wall"
        data-testid="logo-wall"
        data-running={running}
        onPointerEnter={(e) => e.pointerType === 'mouse' && setHeld(true)}
        onPointerLeave={() => setHeld(false)}
      >
        {state.slots.map(({ item, prev }, i) => (
          <div key={i} className="logo-wall__slot">
            {prev && (
              <span key={prev.id} className="logo-wall__layer logo-wall__layer--out">
                <Lockup item={prev} />
              </span>
            )}
            <span key={item.id} className={`logo-wall__layer${prev ? ' logo-wall__layer--in' : ''}`}>
              {item.href ? (
                <Link to={item.href} tabIndex={-1}><Lockup item={item} /></Link>
              ) : (
                <Lockup item={item} />
              )}
            </span>
          </div>
        ))}
      </div>
    </>
  );
}
