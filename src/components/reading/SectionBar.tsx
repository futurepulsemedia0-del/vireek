import { useEffect, useId, useMemo, useRef, useState, type MouseEvent } from 'react';
import { ChevronDown } from 'lucide-react';
import '@/styles/reading-layout.css';

export interface SectionBarItem {
  id: string;
  title: string;
  /** 3 nests the item under the previous level 2 item. */
  level?: number;
}

export interface NumberedSection extends SectionBarItem {
  number: string;
  nested: boolean;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** 01, 02 … for sections and 01.01 … for their subsections. */
export function numberSections(sections: readonly SectionBarItem[]): NumberedSection[] {
  let major = 0;
  let minor = 0;
  return sections.map((s) => {
    const nested = s.level === 3 && major > 0;
    if (nested) minor += 1;
    else {
      major += 1;
      minor = 0;
    }
    return { ...s, nested, number: nested ? `${pad(major)}.${pad(minor)}` : pad(major) };
  });
}

/** Last heading that has passed under the bar; the first one before any has. */
function useCurrentSection(ids: string[], line: () => number) {
  const [current, setCurrent] = useState('');
  const key = ids.join('|');
  useEffect(() => {
    const list = key ? key.split('|') : [];
    let frame = 0;
    const read = () => {
      frame = 0;
      const limit = line();
      let next = list[0] ?? '';
      for (const id of list) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top <= limit) next = id;
      }
      setCurrent(next);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(read);
    };
    read();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
    };
  }, [key, line]);
  return current;
}

/** Table of contents as a bar under the site header, so the article can sit in the centre of the page. */
export function SectionBar({ sections, label = 'On this page' }: { sections: readonly SectionBarItem[]; label?: string }) {
  const items = useMemo(() => numberSections(sections), [sections]);
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const listId = useId();
  // A heading counts as current once it is within a short distance below the bar.
  const line = useMemo(() => () => (rootRef.current?.getBoundingClientRect().bottom ?? 0) + 48, []);
  const currentId = useCurrentSection(items.map((i) => i.id), line);
  const current = items.find((i) => i.id === currentId) ?? items[0];

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      toggleRef.current?.focus();
    };
    const onPointer = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [open]);

  if (items.length < 2 || !current) return null;

  const go = (e: MouseEvent<HTMLAnchorElement>, id: string) => {
    setOpen(false);
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    const el = document.getElementById(id);
    if (!el) return;
    e.preventDefault();
    window.history.replaceState(window.history.state, '', `#${id}`);
    el.scrollIntoView({ block: 'start' });
    if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
    el.focus({ preventScroll: true });
  };

  return (
    <nav ref={rootRef} aria-label={label} className="vk-sectionbar font-nav print:hidden">
      <button
        ref={toggleRef}
        type="button"
        className="vk-sectionbar__toggle focus-ring"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="vk-sectionbar__num" aria-hidden="true">{current.number}</span>
        <span className="vk-sectionbar__title">{current.title}</span>
        <ChevronDown size={18} aria-hidden="true" className={`vk-sectionbar__chevron${open ? ' is-open' : ''}`} />
      </button>
      <ol id={listId} className="vk-sectionbar__list" hidden={!open}>
        {items.map((item) => (
          <li key={item.id}>
            <a
              href={`#${item.id}`}
              className={`vk-sectionbar__link focus-ring${item.nested ? ' is-nested' : ''}`}
              aria-current={item.id === current.id ? 'location' : undefined}
              onClick={(e) => go(e, item.id)}
            >
              <span className="vk-sectionbar__num" aria-hidden="true">{item.number}</span>
              <span>{item.title}</span>
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
