import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type FocusEvent, type KeyboardEvent, type ReactNode } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Link, useLocation } from 'react-router-dom';
import { ArrowRight, ChevronDown } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useDirection } from '@/hooks/useDirection';
import { NavGlyph } from '@/components/header/NavGlyph';
import {
  NAV_ITEMS,
  isInternalHref,
  isNavItemActive,
  type MegaLink,
  type MegaPanel,
} from '@/lib/headerNav';

const EASE = [0.16, 1, 0.3, 1] as const;
/* Compare lives in the header's "more" menu on desktop. */
const DESKTOP_ITEMS = NAV_ITEMS.filter((i) => i.id !== 'compare');
const ARROW =
  'transition-transform duration-150 group-hover:translate-x-0.5 rtl:-scale-x-100 rtl:group-hover:-translate-x-0.5';

/** Internal routes use client-side <Link>; tel:/mailto:/https: fall back to a plain <a>. */
function NavAnchor({
  href,
  className,
  onClick,
  children,
}: {
  href: string;
  className: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return isInternalHref(href) ? (
    <Link to={href} className={className} onClick={onClick}>
      {children}
    </Link>
  ) : (
    <a href={href} className={className} onClick={onClick}>
      {children}
    </a>
  );
}

function MegaItemLink({ link, compact, onNavigate }: { link: MegaLink; compact?: boolean; onNavigate: () => void }) {
  const cls = `focus-ring group flex gap-3 rounded-lg px-3 transition-colors duration-150 hover:bg-bg-tertiary ${
    compact ? 'items-center py-1.5' : 'items-start py-2'
  }`;
  return (
    <NavAnchor href={link.href} className={cls} onClick={onNavigate}>
      <NavGlyph glyph={link.glyph} tone={link.tone} size={compact ? 'sm' : 'md'} />
      <span className="min-w-0">
        <span className="block text-[0.8125rem] font-medium text-text-primary">{link.label}</span>
        {!compact && link.description && (
          <span className="mt-0.5 line-clamp-2 block text-xs leading-snug text-text-secondary">{link.description}</span>
        )}
      </span>
    </NavAnchor>
  );
}

function PanelContent({ panel, onNavigate }: { panel: MegaPanel; onNavigate: () => void }) {
  const f = panel.featured;
  return (
    <>
      <div className="flex items-stretch gap-2 p-2">
        {panel.groups.map((g) => (
          <div key={g.title} className={g.compact ? 'w-52' : 'w-64'}>
            <p className="px-3 pb-1 pt-2 text-xs font-medium text-text-secondary">{g.title}</p>
            <ul>
              {g.links.map((l) => (
                <li key={`${l.href}-${l.label}`}>
                  <MegaItemLink link={l} compact={g.compact} onNavigate={onNavigate} />
                </li>
              ))}
            </ul>
          </div>
        ))}
        {f && (
          <div className="ms-1 hidden w-56 flex-col rounded-xl bg-bg-tertiary p-4 xl:flex">
            <NavGlyph glyph={f.glyph} tone={f.tone} size="md" className="mb-3" />
            <p className="text-xs font-medium text-text-secondary">{f.eyebrow}</p>
            <p className="mt-1 text-sm font-semibold leading-snug text-text-primary">{f.title}</p>
            <p className="mt-2 text-[0.8125rem] leading-relaxed text-text-secondary">{f.description}</p>
            <NavAnchor
              href={f.cta.href}
              onClick={onNavigate}
              className="focus-ring group mt-auto inline-flex items-center gap-1.5 rounded pt-4 text-[0.8125rem] font-semibold text-accent"
            >
              {f.cta.label}
              <ArrowRight size={14} className={ARROW} aria-hidden="true" />
            </NavAnchor>
          </div>
        )}
      </div>
      <div className="border-t border-border p-2">
        <NavAnchor
          href={panel.overview.href}
          onClick={onNavigate}
          className="focus-ring group inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-[0.8125rem] font-medium text-text-primary transition-colors duration-150 hover:bg-bg-tertiary"
        >
          {panel.overview.label}
          <ArrowRight size={14} className={ARROW} aria-hidden="true" />
        </NavAnchor>
      </div>
    </>
  );
}

type OpenMode = 'hover' | 'pinned' | null;

export function DesktopMegaNav() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const reduce = useReducedMotion();
  const { isRtl } = useDirection();
  const baseId = useId();
  const [openId, setOpenId] = useState<string | null>(null);
  const mode = useRef<OpenMode>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const wrapRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const triggers = useRef<Array<HTMLElement | null>>([]);
  const focusPanel = useRef(false);

  const clear = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = undefined;
  }, []);

  const close = useCallback(() => {
    clear();
    mode.current = null;
    setOpenId(null);
  }, [clear]);

  useEffect(() => clear, [clear]);
  useEffect(() => close(), [pathname, close]);

  // Pinned panels (opened by click / keyboard) close on any outside press.
  useEffect(() => {
    if (!openId) return;
    const onDown = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) close();
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [openId, close]);

  // Keyboard open moves focus into the freshly opened panel.
  useEffect(() => {
    if (openId && focusPanel.current) {
      focusPanel.current = false;
      panelRef.current?.querySelector<HTMLElement>('a[href]')?.focus();
    }
  }, [openId]);

  // Anchor the panel under its trigger, then clamp it inside the viewport (16px margin).
  // Measured before paint and written straight to the DOM (no re-render, no flash at a stale position).
  useLayoutEffect(() => {
    if (!openId) return;
    const wrap = wrapRef.current;
    const panel = panelRef.current;
    const trigger = triggers.current[DESKTOP_ITEMS.findIndex((i) => i.id === openId)];
    if (!wrap || !panel || !trigger) return;
    const margin = 16;
    const width = panel.offsetWidth;
    const maxLeft = Math.max(margin, window.innerWidth - margin - width);
    const left = Math.min(Math.max(trigger.getBoundingClientRect().left, margin), maxLeft);
    panel.style.left = `${left - wrap.getBoundingClientRect().left}px`;
  }, [openId]);

  // A resize changes every measurement above; closing is simpler and safer than re-measuring.
  useEffect(() => {
    if (!openId) return;
    window.addEventListener('resize', close);
    return () => window.removeEventListener('resize', close);
  }, [openId, close]);

  const hoverOpen = (id: string) => {
    clear();
    if (openId !== null) {
      setOpenId(id);
      if (mode.current === null) mode.current = 'hover';
      return;
    }
    timer.current = setTimeout(() => {
      mode.current = 'hover';
      setOpenId(id);
    }, 90);
  };

  const scheduleClose = () => {
    clear();
    timer.current = setTimeout(close, 160);
  };

  const toggle = (id: string, viaKeyboard = false) => {
    clear();
    if (openId === id && mode.current === 'hover') {
      mode.current = 'pinned'; // first click after a hover-open keeps it open
      return;
    }
    if (openId === id) {
      close();
      return;
    }
    mode.current = 'pinned';
    focusPanel.current = viaKeyboard; // Enter/Space: move focus into the panel
    setOpenId(id);
  };

  const onTriggerKeyDown = (e: KeyboardEvent<HTMLElement>, index: number, id: string, hasPanel: boolean) => {
    if (e.key === 'ArrowDown' && hasPanel) {
      e.preventDefault();
      mode.current = 'pinned';
      if (openId === id) {
        panelRef.current?.querySelector<HTMLElement>('a[href]')?.focus();
      } else {
        focusPanel.current = true;
        setOpenId(id);
      }
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const forward = (e.key === 'ArrowRight') !== isRtl;
      const next = (index + (forward ? 1 : -1) + DESKTOP_ITEMS.length) % DESKTOP_ITEMS.length;
      triggers.current[next]?.focus();
    }
  };

  const onWrapKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Escape' || !openId) return;
    const idx = DESKTOP_ITEMS.findIndex((i) => i.id === openId);
    close();
    triggers.current[idx]?.focus();
  };

  const onWrapBlur = (e: FocusEvent<HTMLDivElement>) => {
    const next = e.relatedTarget as Node | null;
    if (next && !wrapRef.current?.contains(next)) close();
  };

  const openItem = DESKTOP_ITEMS.find((i) => i.id === openId);

  return (
    <div
      ref={wrapRef}
      className="relative hidden items-center self-stretch lg:flex"
      onPointerEnter={clear}
      onPointerLeave={(e) => {
        if (e.pointerType === 'mouse' && mode.current !== 'pinned') scheduleClose();
      }}
      onKeyDown={onWrapKeyDown}
      onBlur={onWrapBlur}
    >
      <nav aria-label="Main">
        <ul className="flex items-center gap-2">
          {DESKTOP_ITEMS.map((item, index) => {
            const label = t(item.labelKey);
            const active = isNavItemActive(item, pathname);
            const open = openId === item.id;
            const hasPanel = Boolean(item.panel);
            const cls = `nav-pill focus-ring group relative inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-full border text-sm font-normal leading-none transition-colors duration-150 ${
              hasPanel ? 'ps-4 pe-3' : 'px-4'
            } ${
              open
                ? 'border-text-primary bg-text-primary text-bg-primary'
                : active
                  ? 'border-border/60 bg-bg-tertiary text-text-primary'
                  : 'border-border/50 bg-bg-tertiary/70 text-text-primary hover:bg-bg-tertiary'
            }`;
            return (
              <li key={item.id}>
                {hasPanel ? (
                  <button
                    type="button"
                    ref={(el) => {
                      triggers.current[index] = el;
                    }}
                    className={cls}
                    aria-expanded={open}
                    aria-haspopup="true"
                    aria-controls={open ? `${baseId}-panel` : undefined}
                    aria-current={active ? 'page' : undefined}
                    onClick={(e) => toggle(item.id, e.detail === 0)}
                    onKeyDown={(e) => onTriggerKeyDown(e, index, item.id, true)}
                    onPointerEnter={(e) => e.pointerType === 'mouse' && hoverOpen(item.id)}
                  >
                    {label}
                    <ChevronDown size={14} strokeWidth={1.5} aria-hidden="true" className={`transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
                  </button>
                ) : (
                  <Link
                    to={item.href}
                    ref={(el) => {
                      triggers.current[index] = el;
                    }}
                    className={cls}
                    aria-current={active ? 'page' : undefined}
                    onKeyDown={(e) => onTriggerKeyDown(e, index, item.id, false)}
                    onPointerEnter={(e) => {
                      if (e.pointerType === 'mouse' && mode.current !== 'pinned' && openId) scheduleClose();
                    }}
                  >
                    {label}
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      </nav>

      <AnimatePresence>
        {openItem?.panel && (
          <motion.div
            key="mega-panel"
            ref={panelRef}
            id={`${baseId}-panel`}
            role="group"
            aria-label={t(openItem.labelKey)}
            initial={reduce ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, y: 4 }}
            transition={{ duration: reduce ? 0 : 0.16, ease: EASE }}
            className="absolute top-full z-dropdown w-max max-w-[calc(100vw-2rem)] pt-3"
          >
            <div className="max-h-[calc(100dvh-6.5rem)] overflow-y-auto overscroll-contain rounded-2xl border border-border bg-bg-secondary shadow-elevation-4">
              <PanelContent key={openItem.id} panel={openItem.panel} onNavigate={close} />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
