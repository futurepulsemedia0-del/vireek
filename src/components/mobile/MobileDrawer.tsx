import { useEffect, useRef, type ReactNode } from 'react';
import { motion, useIsPresent, useReducedMotion, type PanInfo } from 'framer-motion';
import { useScrollLock } from '@/hooks/useScrollLock';
import { useFocusTrap } from '@/lib/a11y/focusTrap';

/** Swipe distance (px) or fling speed (px/s) toward the screen edge that dismisses the drawer. */
const SWIPE_OFFSET = 80;
const SWIPE_VELOCITY = 500;

interface Props {
  label: string;
  isRtl: boolean;
  onClose: () => void;
  children: ReactNode;
}

/**
 * Modal navigation drawer for phones and tablets (below `lg`). Render it inside <AnimatePresence>.
 * Closes with: the close button (drawn by the content), a tap on the scrim, Escape, a swipe toward
 * the edge it came from, or the window growing to the desktop layout.
 */
export function MobileDrawer({ label, isRtl, onClose, children }: Props) {
  // False while the exit animation runs: release the page and focus right away, not after it.
  const present = useIsPresent();
  const reduceMotion = useReducedMotion();
  useScrollLock(present);
  const trapRef = useFocusTrap(present);
  const panelRef = useRef<HTMLDivElement | null>(null);

  // Focus the panel itself, so no control shows a focus ring just because the drawer opened.
  useEffect(() => {
    panelRef.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return undefined;
    const desktop = window.matchMedia('(min-width: 1024px)');
    const onChange = () => { if (desktop.matches) onClose(); };
    desktop.addEventListener?.('change', onChange);
    return () => desktop.removeEventListener?.('change', onChange);
  }, [onClose]);

  const offscreen = isRtl ? '100%' : '-100%';
  const onDragEnd = (_: unknown, info: PanInfo) => {
    const direction = isRtl ? 1 : -1;
    if (info.offset.x * direction > SWIPE_OFFSET || info.velocity.x * direction > SWIPE_VELOCITY) onClose();
  };

  return (
    <>
      <motion.div
        data-testid="mobile-drawer-scrim"
        aria-hidden="true"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: reduceMotion ? 0 : 0.2 }}
        onClick={onClose}
        className="fixed inset-0 z-50 touch-none bg-overlay/50 lg:hidden"
      />
      <motion.div
        ref={(el) => {
          panelRef.current = el;
          (trapRef as { current: HTMLDivElement | null }).current = el;
        }}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        initial={{ x: offscreen }}
        animate={{ x: 0 }}
        exit={{ x: offscreen }}
        transition={{ duration: reduceMotion ? 0 : 0.28, ease: [0.16, 1, 0.3, 1] }}
        drag={reduceMotion ? false : 'x'}
        dragDirectionLock
        dragConstraints={{ left: 0, right: 0 }}
        dragElastic={isRtl ? { left: 0, right: 0.6 } : { left: 0.6, right: 0 }}
        onDragEnd={onDragEnd}
        onKeyDown={(e) => {
          // The account sheet inside handles its own Escape first.
          if (e.key !== 'Escape' || (e.target as Element).closest('[data-testid="account-menu-panel"]')) return;
          onClose();
        }}
        className="fixed start-0 top-0 z-50 h-dvh w-[min(86vw,320px)] overflow-hidden rounded-e-2xl border-e border-border bg-bg-secondary pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)] shadow-2xl outline-none [--icon-stroke:1.5] sm:w-[360px] lg:hidden print:hidden"
      >
        {children}
      </motion.div>
    </>
  );
}
