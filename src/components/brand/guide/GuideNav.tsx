import { useEffect, useState } from 'react';
import { SECTIONS } from './content';

/** Sticky section list: a side column on desktop, a scrolling strip on small screens. */
export function GuideNav() {
  const [active, setActive] = useState<string>(SECTIONS[0].id);

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => entries.forEach((e) => e.isIntersecting && setActive(e.target.id)),
      { rootMargin: '-30% 0px -60% 0px' },
    );
    SECTIONS.forEach(({ id }) => {
      const el = document.getElementById(id);
      if (el) observer.observe(el);
    });
    return () => observer.disconnect();
  }, []);

  return (
    <nav aria-label="Brand guidelines" className="sticky top-20 z-raised -mx-6 self-start bg-bg-primary px-6 lg:top-28 lg:mx-0 lg:px-0">
      <ul className="flex gap-6 overflow-x-auto border-b border-border lg:block lg:overflow-visible lg:border-b-0">
        {SECTIONS.map(({ id, label }) => (
          <li key={id} className="shrink-0 lg:border-t lg:border-border">
            <a
              href={`#${id}`}
              aria-current={active === id ? 'location' : undefined}
              className={`focus-ring flex min-h-11 items-center text-sm ${active === id ? 'font-semibold text-text-primary underline underline-offset-8' : 'text-text-secondary'}`}
            >
              {label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
