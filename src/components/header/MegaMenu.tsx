import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type FocusEvent, type KeyboardEvent, type ReactNode } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useDirection } from '@/hooks/useDirection';
import {
  NAV_ITEMS,
  isInternalHref,
  isNavItemActive,
  type MegaLink,
  type MegaPanel,
} from '@/lib/headerNav';

const EASE = [0.16, 1, 0.3, 1] as const;
const DESKTOP_ITEMS = NAV_ITEMS;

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

const FOOTER_BUTTON =
  'focus-ring inline-flex h-[27px] items-center rounded-lg border border-border px-3 text-xs font-medium text-text-primary transition-colors duration-150 hover:bg-bg-secondary';

function PanelContent({ panel, onNavigate }: { panel: MegaPanel; onNavigate: () => void }) {
  const cta = panel.featured?.cta;
  return (
    <>
      <div className="flex items-stretch ps-1 pb-[15px] pt-[14px]">
        {panel.groups.map((g) => (
          <div key={g.title} className="min-w-[188px] border-s border-border px-1 first:min-w-[192px] first:border-s-0 first:ps-1">
            <p className="mb-[7px] px-2.5 text-xs leading-4 text-text-secondary">{g.title}</p>
            <ul className="space-y-px">
              {g.links.map((l) => (
                <li key={`${l.href}-${l.label}`}>
                  <NavAnchor
                    href={l.href}
                    onClick={onNavigate}
                    className="focus-ring block whitespace-nowrap rounded-md px-2.5 py-1.5 text-sm leading-[1.375rem] text-text-secondary transition-colors duration-300 hover:bg-bg-tertiary hover:text-text-primary hover:duration-0 focus-visible:bg-bg-tertiary focus-visible:text-text-primary motion-reduce:transition-none"
                  >
                    {l.label}
                  </NavAnchor>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="flex h-12 items-center justify-between gap-3 border-t border-border bg-bg-tertiary px-5">
        <NavAnchor
          href={panel.overview.href}
          onClick={onNavigate}
          className="focus-ring rounded text-xs font-medium text-text-primary underline underline-offset-4"
        >
          {panel.overview.label}
        </NavAnchor>
        <div className="flex gap-1.5">
          {cta && (
            <NavAnchor href={cta.href} onClick={onNavigate} className={FOOTER_BUTTON}>
              {cta.label}
            </NavAnchor>
          )}
          <NavAnchor href="/contact-sales" onClick={onNavigate} className={FOOTER_BUTTON}>
            Contact sales
          </NavAnchor>
        </div>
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
  const boxRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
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
    const box = boxRef.current;
    const content = contentRef.current;
    const width = content?.offsetWidth || panel.offsetWidth;
    // Explicit pixel sizes let CSS animate from one menu to the next. The first open goes auto -> px, so it does not animate.
    if (box && content?.offsetWidth) {
      box.style.width = `${content.offsetWidth + 2}px`;
      box.style.height = `${content.offsetHeight + 2}px`;
    }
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
    if (!openId) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const links = Array.from(panelRef.current?.querySelectorAll<HTMLElement>('a[href]') ?? []);
      const at = links.indexOf(e.target as HTMLElement);
      if (at === -1) return;
      e.preventDefault();
      links[(at + (e.key === 'ArrowDown' ? 1 : -1) + links.length) % links.length].focus();
      return;
    }
    if (e.key !== 'Escape') return;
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
        <ul className="flex items-center gap-1">
          {DESKTOP_ITEMS.map((item, index) => {
            const label = t(item.labelKey);
            const active = isNavItemActive(item, pathname);
            const open = openId === item.id;
            const hasPanel = Boolean(item.panel);
            const cls = `focus-ring relative inline-flex h-10 shrink-0 items-center whitespace-nowrap rounded-full px-[10px] text-[15px] font-[450] leading-5 text-text-primary transition-colors duration-150 hover:bg-bg-tertiary min-[1180px]:px-[14px] ${
              open || active ? 'bg-bg-tertiary' : ''
            }`;
            return (
              <li key={item.id} className="flex">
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
            initial={reduce ? false : { opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, y: -4 }}
            transition={{ duration: reduce ? 0 : 0.18, ease: EASE }}
            className="absolute top-full z-dropdown w-max max-w-[calc(100vw-2rem)] pt-[11px] transition-[left] duration-300 ease-out motion-reduce:transition-none"
          >
            <div
              ref={boxRef}
              className="max-h-[calc(100dvh-6.5rem)] overflow-y-auto overflow-x-hidden overscroll-contain rounded-lg border border-border bg-bg-secondary shadow-elevation-4 transition-[width,height] duration-300 ease-out motion-reduce:transition-none"
            >
              <div ref={contentRef} className="w-max">
                <motion.div
                  key={openItem.id}
                  initial={reduce ? false : { opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: reduce ? 0 : 0.2 }}
                >
                  <PanelContent panel={openItem.panel} onNavigate={close} />
                </motion.div>
              </div>
            </div>
          </motion.div>
        )}
            </AnimatePresence>
    </div>
  );
}
