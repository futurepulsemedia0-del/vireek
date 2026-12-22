import { useEffect, useRef } from 'react';
import { HeaderLogo } from './HeaderLogo';

/* Distance (px) below the header logo at which the footer logo is gone, and the length of the fade. */
const GONE_AT = 70;
const FADE = 80;

/**
 * The footer's copy of the header mark. It sits on the same vertical line as the header logo, scrolls up with
 * the footer and fades into it, so the two read as one logo. Scroll-linked, so it reverses on the way back.
 */
export function FooterLogo() {
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    let frame = 0;
    let shift = 0;
    const update = () => {
      frame = 0;
      const box = ref.current;
      const mark = box?.querySelector('.vk-hl');
      const target = document.querySelector('header .vk-hl');
      if (!box || !mark || !target) return;
      const from = mark.getBoundingClientRect();
      const to = target.getBoundingClientRect();
      shift += to.left - from.left;
      box.style.transform = `translateX(${shift}px)`;
      box.style.opacity = String(Math.min(1, Math.max(0, (from.top - to.top - GONE_AT) / FADE)));
    };
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(update);
    };

    schedule();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    document.addEventListener('transitionend', schedule);
    const size = typeof ResizeObserver === 'function' ? new ResizeObserver(schedule) : null;
    size?.observe(document.body);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      document.removeEventListener('transitionend', schedule);
      size?.disconnect();
    };
  }, []);

  return (
    <span ref={ref} className="inline-block" role="img" aria-label="Vireek">
      <HeaderLogo compact className="text-on-inverse" />
    </span>
  );
}
