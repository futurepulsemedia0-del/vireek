import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { I } from './ui';

const FOCUSABLE = 'button:not([disabled]),[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

/** Portal root that carries the page scope class so `.ov-*` styles, tokens and dir/lang apply to overlays. */
export function Layer({ rtl, lang, children }: { rtl: boolean; lang: string; children: ReactNode }) {
  if (typeof document === 'undefined') return null;
  return createPortal(<div className="ov-root ov-layers" dir={rtl ? 'rtl' : 'ltr'} lang={lang}>{children}</div>, document.body);
}

/** Esc closes, optional focus trap, focus returns to `restore` on unmount. */
function useDismiss(ref: RefObject<HTMLElement | null>, onClose: () => void, o: { trap?: boolean; restore?: HTMLElement | null; outside?: boolean; anchor?: HTMLElement | null }) {
  const close = useRef(onClose); close.current = onClose;
  useEffect(() => {
    const el = ref.current;
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close.current(); return; }
      if (e.key === 'Tab' && o.trap && el) {
        const f = Array.from(el.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((x) => x.offsetParent !== null);
        if (!f.length) { e.preventDefault(); return; }
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && (document.activeElement === first || !el.contains(document.activeElement))) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && (document.activeElement === last || !el.contains(document.activeElement))) { e.preventDefault(); first.focus(); }
      }
    };
    const down = (e: PointerEvent) => {
      if (!o.outside || !el) return;
      const t = e.target as Node;
      if (!el.contains(t) && !(o.anchor && o.anchor.contains(t))) close.current();
    };
    document.addEventListener('keydown', key, true);
    document.addEventListener('pointerdown', down, true);
    const restore = o.restore;
    return () => {
      document.removeEventListener('keydown', key, true);
      document.removeEventListener('pointerdown', down, true);
      if (restore && document.contains(restore)) restore.focus({ preventScroll: true });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

function usePlace(anchor: HTMLElement | null, ref: RefObject<HTMLElement | null>, placement: 'bottom-start' | 'bottom-end' | 'end-start', rtl: boolean, point?: { x: number; y: number } | null) {
  useLayoutEffect(() => {
    const pop = ref.current;
    if (!pop || (!anchor && !point)) return;
    const a = anchor ? anchor.getBoundingClientRect() : new DOMRect(point!.x, point!.y, 1, 1);
    const vw = window.innerWidth, vh = window.innerHeight, p = pop.getBoundingClientRect(), gap = 6;
    let x: number, y: number;
    if (placement === 'end-start') {
      const right = !rtl;
      x = right ? a.right + gap : a.left - p.width - gap; y = a.top - 4;
      if (x + p.width > vw - 8) x = a.left - p.width - gap;
      if (x < 8) x = a.right + gap;
    } else {
      x = (placement === 'bottom-start') !== rtl ? a.left : a.right - p.width;
      y = a.bottom + gap;
      if (y + p.height > vh - 8 && a.top - p.height - gap > 8) y = a.top - p.height - gap;
    }
    x = Math.min(Math.max(8, x), Math.max(8, vw - p.width - 8)); y = Math.min(Math.max(8, y!), Math.max(8, vh - p.height - 8));
    pop.style.left = `${x}px`; pop.style.top = `${y}px`;
  });
}

export function Popover({ anchor, label, rtl, lang, placement = 'bottom-start', onClose, children }: { anchor: HTMLElement; label: string; rtl: boolean; lang: string; placement?: 'bottom-start' | 'bottom-end'; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useDismiss(ref, onClose, { outside: true, anchor, restore: anchor });
  usePlace(anchor, ref, placement, rtl);
  useEffect(() => { (ref.current?.querySelector<HTMLElement>(FOCUSABLE) ?? ref.current)?.focus({ preventScroll: true }); }, []);
  return (
    <Layer rtl={rtl} lang={lang}>
      <div ref={ref} className="ov-pop ov-pop--pad" role="dialog" aria-label={label} tabIndex={-1} style={{ maxHeight: 'min(640px,calc(100% - 24px))', overflow: 'auto' }}>{children}</div>
    </Layer>
  );
}

export interface MenuItem {
  label?: string; icon?: ReactNode; shortcut?: string; onSelect?: () => void; danger?: boolean; disabled?: boolean;
  check?: boolean; sep?: boolean; heading?: string;
}

export function Menu({ anchor, point, items, label, rtl, lang, restore, placement = 'bottom-start', onClose }: {
  anchor: HTMLElement | null; point?: { x: number; y: number } | null; items: MenuItem[]; label: string; rtl: boolean; lang: string; restore?: HTMLElement | null; placement?: 'bottom-start' | 'bottom-end'; onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useDismiss(ref, onClose, { outside: true, anchor, restore: restore ?? anchor });
  usePlace(anchor, ref, placement, rtl, point);
  const btns = () => Array.from(ref.current?.querySelectorAll<HTMLButtonElement>('button.ov-menu__item') ?? []);
  useEffect(() => { btns().find((b) => b.getAttribute('aria-disabled') !== 'true')?.focus({ preventScroll: true }); }, []);
  const run = (it: MenuItem) => { if (it.disabled) return; onClose(); it.onSelect?.(); };
  const onKey = (e: React.KeyboardEvent) => {
    const b = btns(), i = b.indexOf(document.activeElement as HTMLButtonElement), at = (j: number) => b[(j + b.length) % b.length]?.focus({ preventScroll: true });
    if (e.key === 'ArrowDown') { e.preventDefault(); at(i + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); at(i < 0 ? -1 : i - 1); }
    else if (e.key === 'Home') { e.preventDefault(); at(0); }
    else if (e.key === 'End') { e.preventDefault(); at(-1); }
    else if (e.key === 'Tab') { e.preventDefault(); onClose(); }
  };
  return (
    <Layer rtl={rtl} lang={lang}>
      <div ref={ref} className="ov-pop ov-menu" role="menu" aria-label={label} onKeyDown={onKey} tabIndex={-1}>
        {items.map((it, i) => {
          if (it.sep) return <div key={i} className="ov-menu__sep" role="separator" />;
          if (it.heading) return <div key={i} className="ov-menu__label" role="presentation">{it.heading}</div>;
          const checkable = it.check !== undefined;
          return (
            <button key={i} type="button" tabIndex={-1} className={`ov-menu__item${it.danger ? ' ov-menu__item--danger' : ''}`}
              role={checkable ? 'menuitemcheckbox' : 'menuitem'} aria-checked={checkable ? !!it.check : undefined} aria-disabled={it.disabled || undefined}
              onClick={() => run(it)} onMouseEnter={(e) => { if (!it.disabled) e.currentTarget.focus({ preventScroll: true }); }}>
              {checkable ? <span className="ov-menu__check">{it.check ? <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg> : null}</span> : it.icon}
              <span>{it.label}</span>
              {it.shortcut ? <kbd className="ov-kbd">{it.shortcut}</kbd> : null}
            </button>
          );
        })}
      </div>
    </Layer>
  );
}

function Modal({ rtl, lang, restore, onClose, children }: { rtl: boolean; lang: string; restore?: HTMLElement | null; onClose: () => void; children: (ref: RefObject<HTMLElement>) => ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  useDismiss(ref, onClose, { trap: true, restore });
  // Make the rest of the app inert while a modal is open.
  useEffect(() => {
    const roots = Array.from(document.body.children).filter((e) => !e.classList.contains('ov-layers')) as HTMLElement[];
    const prev = roots.map((r) => r.inert);
    roots.forEach((r) => { r.inert = true; });
    return () => { roots.forEach((r, i) => { r.inert = prev[i]; }); };
  }, []);
  return (
    <Layer rtl={rtl} lang={lang}>
      <div className="ov-modal" style={{ position: 'absolute', inset: 0 }}>
        <div className="ov-scrim" onPointerDown={onClose} />
        {children(ref)}
      </div>
    </Layer>
  );
}

export function Drawer({ rtl, lang, restore, title, head, children, foot, closeLabel, onClose }: {
  rtl: boolean; lang: string; restore?: HTMLElement | null; title: string; head: ReactNode; children: ReactNode; foot?: ReactNode; closeLabel: string; onClose: () => void;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => { closeRef.current?.focus({ preventScroll: true }); }, []);
  return (
    <Modal rtl={rtl} lang={lang} restore={restore} onClose={onClose}>
      {(ref) => (
        <aside ref={ref} className="ov-drawer" role="dialog" aria-modal="true" aria-label={title}>
          <div className="ov-drawer__grab" aria-hidden="true" />
          <div className="ov-drawer__head">
            <div style={{ flex: 1, minWidth: 0 }}>{head}</div>
            <button ref={closeRef} type="button" className="ov-btn ov-btn--ghost ov-btn--icon" aria-label={closeLabel} onClick={onClose}><I as={X} /></button>
          </div>
          <div className="ov-drawer__body">{children}</div>
          {foot ? <div className="ov-drawer__foot">{foot}</div> : null}
        </aside>
      )}
    </Modal>
  );
}

/** Controlled anchored-layer state: remembers the opener so focus can return to it. */
export function useAnchor<T extends HTMLElement = HTMLElement>() {
  const [el, setEl] = useState<T | null>(null);
  const open = useCallback((e: T) => setEl(e), []);
  const close = useCallback(() => setEl(null), []);
  return { el, open, close };
}
