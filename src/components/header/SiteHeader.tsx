import { forwardRef, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion, useScroll, useSpring } from 'framer-motion';
import { Link, useLocation } from 'react-router-dom';
import { ArrowRight, LayoutDashboard, LogIn, Phone } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/contexts/AuthContext';
import { useDirection } from '@/hooks/useDirection';
import { SARAH_PHONE } from '@/lib/site';
import { DesktopMegaNav } from '@/components/header/MegaMenu';
import { MobileNav } from '@/components/header/MobileNav';
import { HeaderLoginButton } from '@/components/header/HeaderLoginButton';
import { ScrollWordmark, wordmarkWidth } from '@/components/brand/ScrollWordmark';
import { HeaderAccount } from '@/components/header/HeaderAccount';
import { Tooltip } from '@/components/ui/Tooltip';
import { ThemeWaveToggle } from '@/components/ThemeWaveToggle';
import { ThemeSegmentedControl } from '@/components/ThemeSegmentedControl';

const EASE = [0.16, 1, 0.3, 1] as const;

/* ------------------------------------------------------------------ */
/*  Logo (mark + wordmark)                                             */
/* ------------------------------------------------------------------ */

const WORDMARK_H = 28;
// Hysteresis: collapse past 36px of scroll, rebuild only once back under 10px (no flicker near the edge).
const COMPACT_ON = 36;
const COMPACT_OFF = 10;
const readCompact = (): boolean => typeof window !== 'undefined' && window.scrollY > COMPACT_ON;

/* The full desktop header (logo, mega menu, actions) needs room. Below this width it is never tried. */
const DESKTOP_QUERY = '(min-width: 1024px)';
const ROW_GAP = 16; // gap-4 between logo, nav and actions
const PHONE_SLOT = 44; // 32px phone button + 12px gap
const FIT_MARGIN = 24; // hysteresis: switch back to desktop only with this much spare room
const readWide = (): boolean =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(DESKTOP_QUERY).matches : true;

/* ------------------------------------------------------------------ */
/*  Auth-aware actions                                                 */
/* ------------------------------------------------------------------ */

// Tolerant of being rendered outside <AuthProvider> (tests, error fallbacks):
// useAuth() always runs useContext() before it throws, so hook order is stable.
function useIsSignedIn(): boolean {
  try {
    return Boolean(useAuth().user);
  } catch {
    return false;
  }
}

function DesktopActions() {
  const { t } = useTranslation();
  const signedIn = useIsSignedIn();
  const primary =
    'focus-ring group relative hidden h-8 items-center gap-1.5 rounded-full bg-accent px-3.5 text-[0.8125rem] font-semibold text-on-accent transition-all duration-200 hover:shadow-glow-accent active:scale-95 lg:flex';

  if (signedIn) {
    return (
      <>
        <Link to="/dashboard" className={primary}>
          <LayoutDashboard size={13} className="relative" aria-hidden="true" />
          <span className="relative">Dashboard</span>
        </Link>
        <HeaderAccount />
      </>
    );
  }
  return (
    <>
      <HeaderLoginButton />
      <Link to="/signup" className={primary}>
        <span className="relative">{t('cta.startFreeTrial')}</span>
        <ArrowRight size={13} className="relative transition-transform duration-200 group-hover:translate-x-0.5 rtl:-scale-x-100 rtl:group-hover:-translate-x-0.5" aria-hidden="true" />
      </Link>
    </>
  );
}

/** Compact sign-up shortcut for tablet widths, where the desktop actions are hidden. */
function TabletCta() {
  const { t } = useTranslation();
  if (useIsSignedIn()) return null;
  return (
    <Link to="/signup" className="focus-ring hidden h-9 items-center rounded-full bg-accent px-3.5 text-[0.8125rem] font-semibold text-on-accent sm:flex">
      {t('cta.startFreeTrial')}
    </Link>
  );
}

function DrawerActions({ onNavigate }: { onNavigate: () => void }) {
  const { t } = useTranslation();
  const signedIn = useIsSignedIn();
  const base =
    'focus-ring flex h-12 w-full items-center justify-center gap-2 rounded-full text-sm font-semibold transition-all active:scale-[0.98]';
  return (
    <div className="space-y-3 border-t border-border px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-5">
      {signedIn ? (
        <Link to="/dashboard" onClick={onNavigate} className={`${base} bg-accent text-on-accent shadow-sm hover:shadow-glow-accent`}>
          <LayoutDashboard size={16} aria-hidden="true" />
          Dashboard
        </Link>
      ) : (
        <>
          <Link to="/signup" onClick={onNavigate} className={`group ${base} bg-accent text-on-accent shadow-sm hover:shadow-glow-accent`}>
            {t('cta.startFreeTrial')}
            <ArrowRight size={16} className="transition-transform group-hover:translate-x-0.5 rtl:-scale-x-100 rtl:group-hover:-translate-x-0.5" aria-hidden="true" />
          </Link>
          <Link to="/login" onClick={onNavigate} className={`${base} border border-border bg-bg-tertiary text-text-primary`}>
            <LogIn size={16} aria-hidden="true" />
            {t('cta.login')}
          </Link>
        </>
      )}
      <div className="space-y-2 pt-1">
        <p id="drawer-theme-label" className="px-2 text-xs font-semibold uppercase tracking-wide text-text-muted">
          {t('nav.appearance', { defaultValue: 'Appearance' })}
        </p>
        <ThemeSegmentedControl labelledBy="drawer-theme-label" layout="inline" />
      </div>
      <a href={SARAH_PHONE} onClick={onNavigate} className={`${base} text-text-secondary hover:bg-bg-tertiary hover:text-text-primary`}>
        <Phone size={16} aria-hidden="true" />
        {t('cta.talkToSarah')}
      </a>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Hamburger                                                          */
/* ------------------------------------------------------------------ */

const HamburgerButton = forwardRef<HTMLButtonElement, { open: boolean; onClick: () => void }>(function HamburgerButton(
  { open, onClick },
  ref,
) {
  const { t } = useTranslation();
  return (
    <button
      ref={ref}
      type="button"
      onClick={onClick}
      aria-label={open ? t('menu.close') : t('menu.open')}
      aria-expanded={open}
      className="focus-ring relative flex h-9 w-9 items-center justify-center rounded-full border border-border bg-bg-secondary/80 text-text-primary transition-colors hover:bg-bg-tertiary"
    >
      <div className="relative flex h-4 w-5 flex-col justify-between">
        <motion.span
          animate={open ? { rotate: 45, y: 7 } : { rotate: 0, y: 0 }}
          transition={{ duration: 0.2, ease: EASE }}
          className="block h-0.5 w-5 rounded-full bg-current"
        />
        <motion.span
          animate={open ? { opacity: 0, scaleX: 0 } : { opacity: 1, scaleX: 1 }}
          transition={{ duration: 0.15 }}
          className="block h-0.5 w-5 rounded-full bg-current"
        />
        <motion.span
          animate={open ? { rotate: -45, y: -7 } : { rotate: 0, y: 0 }}
          transition={{ duration: 0.2, ease: EASE }}
          className="block h-0.5 w-5 rounded-full bg-current"
        />
      </div>
    </button>
  );
});

/* ------------------------------------------------------------------ */
/*  Header                                                             */
/* ------------------------------------------------------------------ */

const FOCUSABLE = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function SiteHeader() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const reduce = useReducedMotion();
  const { isRtl } = useDirection();
  const [scrolled, setScrolled] = useState(false);
  const [compact, setCompact] = useState(readCompact);
  const [overFooter, setOverFooter] = useState(false);
  const headerRef = useRef<HTMLElement>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const drawerRef = useRef<HTMLElement>(null);
  const hamburgerRef = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  const { scrollYProgress } = useScroll();
  const progress = useSpring(scrollYProgress, { stiffness: 280, damping: 40, mass: 0.3 });
  const signedIn = useIsSignedIn();

  // Desktop vs. menu-button layout. The full desktop header is used whenever it really fits; when the page is
  // zoomed in (or the window is narrow) and it would not fit, the header switches to the same menu-button
  // layout that small screens use, instead of letting the pills wrap or overflow.
  const rowRef = useRef<HTMLDivElement>(null);
  const logoRef = useRef<HTMLDivElement>(null);
  const navWrapRef = useRef<HTMLDivElement>(null);
  const actionsRef = useRef<HTMLDivElement>(null);
  const neededRef = useRef(0);
  const [wide, setWide] = useState(readWide);
  const [fits, setFits] = useState(true);
  const [showPhone, setShowPhone] = useState(false);
  const desktop = wide && fits;

  const closeDrawer = useCallback((restore = false) => {
    restoreFocus.current = restore;
    setDrawerOpen(false);
  }, []);

  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY;
      setScrolled(y > 12);
      setCompact((prev) => (y > COMPACT_ON ? true : y < COMPACT_OFF ? false : prev));
      // Hide the header once the footer has scrolled up underneath it (pages without a footer never hide it).
      const head = headerRef.current;
      const footer = document.querySelector('[data-site-footer]');
      if (head && footer) {
        const covered = footer.getBoundingClientRect().top <= head.offsetHeight;
        setOverFooter(covered && !head.contains(document.activeElement));
      } else {
        setOverFooter(false);
      }
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [pathname]);

  // Lock page scroll while the drawer is open. Compensates for a classic scrollbar
  // disappearing (no layout jump) and restores whatever inline styles were there before.
  useEffect(() => {
    if (!drawerOpen) return;
    const { body, documentElement } = document;
    const prevOverflow = body.style.overflow;
    const prevPaddingRight = body.style.paddingRight;
    const scrollbarGap = window.innerWidth - documentElement.clientWidth;
    body.style.overflow = 'hidden';
    if (scrollbarGap > 0) body.style.paddingRight = `${scrollbarGap}px`;
    return () => {
      body.style.overflow = prevOverflow;
      body.style.paddingRight = prevPaddingRight;
    };
  }, [drawerOpen]);

  // Close on route change.
  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  // Track the lg breakpoint (browser zoom changes the CSS width, so zooming fires this too).
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia(DESKTOP_QUERY);
    const onChange = () => setWide(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Decide whether the full desktop header fits. Measured before paint, so there is no flash of a broken header.
  useLayoutEffect(() => {
    const row = rowRef.current;
    if (!row || !wide) return;
    const measure = () => {
      const available = row.clientWidth;
      if (!fits) {
        if (neededRef.current > 0 && available >= neededRef.current + FIT_MARGIN) setFits(true);
        return;
      }
      const logoW = logoRef.current?.offsetWidth ?? 0;
      const navW = navWrapRef.current?.offsetWidth ?? 0;
      const actionsW = actionsRef.current?.offsetWidth ?? 0;
      const base = logoW + navW + (actionsW - (showPhone ? PHONE_SLOT : 0)) + ROW_GAP * 2;
      neededRef.current = base;
      if (base > available) {
        setFits(false);
        return;
      }
      setShowPhone((prev) => (prev ? base + PHONE_SLOT <= available : base + PHONE_SLOT + FIT_MARGIN <= available));
    };
    measure();
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    [row, navWrapRef.current, actionsRef.current].forEach((el) => el && ro?.observe(el));
    window.addEventListener('resize', measure);
    void document.fonts?.ready.then(measure);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [wide, fits, showPhone, signedIn, t]);

  // The drawer only exists in the menu-button layout; close it if the desktop layout takes over.
  useEffect(() => {
    if (desktop) setDrawerOpen(false);
  }, [desktop]);

  // Escape closes; Tab is trapped inside the drawer (list re-read on every keypress,
  // because the accordion adds and removes links while it is open).
  useEffect(() => {
    if (!drawerOpen) return;
    const drawer = drawerRef.current;
    if (!drawer) return;
    drawer.querySelector<HTMLElement>(FOCUSABLE)?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeDrawer(true);
        return;
      }
      if (e.key !== 'Tab') return;
      const items = Array.from(drawer.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === first || !drawer.contains(active))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (active === last || !drawer.contains(active))) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawerOpen, closeDrawer]);

  // After an explicit close (Escape / X), hand focus back to the hamburger.
  useEffect(() => {
    if (!drawerOpen && restoreFocus.current) {
      restoreFocus.current = false;
      hamburgerRef.current?.focus();
    }
  }, [drawerOpen]);

  return (
    <>
      <motion.header
        ref={headerRef}
        onFocus={() => setOverFooter(false)}
        initial={reduce ? false : { y: -24, opacity: 0 }}
        animate={
          overFooter && !drawerOpen
            ? { y: '-100%', opacity: 0, transitionEnd: { visibility: 'hidden' } }
            : { y: 0, opacity: 1, visibility: 'visible' }
        }
        transition={{ duration: reduce ? 0 : overFooter ? 0.25 : 0.4, ease: EASE }}
        className={`font-nav fixed inset-x-0 top-0 z-sticky border-b transition-colors duration-300 ${
          scrolled ? 'border-border bg-bg-primary/85 backdrop-blur-md' : 'border-border/50 bg-transparent'
        }`}
      >
        {/* Scroll progress */}
        <motion.div
          aria-hidden="true"
          style={{ scaleX: progress }}
          className="scroll-progress pointer-events-none absolute inset-x-0 top-0 h-0.5 origin-left bg-accent"
        />

        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div ref={rowRef} className="relative flex items-center justify-between gap-4 py-3">
            {/* Fixed-width slot = full wordmark, so the nav never shifts while the logo morphs. */}
            <div ref={logoRef} className="shrink-0" style={{ width: wordmarkWidth(WORDMARK_H) }}>
              <Link
                to="/"
                className="focus-ring inline-flex rounded-lg transition-opacity duration-200 hover:opacity-90"
                aria-label="Vireek home"
              >
                <ScrollWordmark collapsed={compact} height={WORDMARK_H} reserveSpace={false} decorative />
              </Link>
            </div>

            {desktop && (
              <div ref={navWrapRef} className="flex shrink-0 items-center">
                <DesktopMegaNav />
              </div>
            )}

            <div ref={actionsRef} className="flex shrink-0 items-center gap-2 sm:gap-3">
              {desktop && showPhone && (
                <Tooltip content={t('cta.talkToSarah')} side="bottom" delayMs={150}>
                  <a
                    href={SARAH_PHONE}
                    aria-label={t('cta.talkToSarah')}
                    className="focus-ring flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border text-text-secondary transition-colors hover:bg-bg-tertiary hover:text-text-primary"
                  >
                    <Phone size={14} aria-hidden="true" />
                  </a>
                </Tooltip>
              )}
              {desktop ? (
                <>
               <ThemeWaveToggle size="sm" rounded="full" />
                <DesktopActions />
                  </>
              ) : (
                <>
                  <span className="hidden sm:inline-flex">
                    <ThemeWaveToggle size="nav" rounded="full" />
                    </span>
                  <TabletCta />
                  <HamburgerButton ref={hamburgerRef} open={drawerOpen} onClick={() => setDrawerOpen((v) => !v)} />
                </>
              )}
            </div>
          </div>
        </div>
      </motion.header>

      <AnimatePresence>
        {drawerOpen && !desktop && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              onClick={() => closeDrawer(true)}
              aria-hidden="true"
              className="fixed inset-0 z-overlay bg-overlay/60 backdrop-blur-md"
            />
            <motion.aside
              ref={drawerRef}
              role="dialog"
              aria-modal="true"
              aria-label="Site menu"
              initial={{ x: isRtl ? '-100%' : '100%' }}
              animate={{ x: 0 }}
              exit={{ x: isRtl ? '-100%' : '100%' }}
              transition={{ duration: reduce ? 0 : 0.35, ease: EASE }}
              className="font-nav fixed inset-y-0 end-0 z-modal flex w-full flex-col bg-bg-primary shadow-elevation-4 sm:max-w-sm sm:border-s sm:border-border"
            >
              <div className="flex items-center justify-between border-b border-border px-5 pb-4 pt-[max(1rem,env(safe-area-inset-top))]">
                <Link to="/" className="focus-ring flex items-center gap-2.5 rounded-lg" onClick={() => closeDrawer()} aria-label="Vireek home">
                  <ScrollWordmark height={30} reserveSpace={false} decorative />
                </Link>
                <button
                  type="button"
                  onClick={() => closeDrawer(true)}
                  aria-label={t('menu.close')}
                  className="focus-ring flex h-10 w-10 items-center justify-center rounded-full border border-border bg-bg-tertiary text-text-secondary transition-colors hover:text-text-primary active:scale-95"
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M18 6 6 18M6 6l12 12" />
                  </svg>
                </button>
              </div>

              <MobileNav onNavigate={() => closeDrawer()} />
              <DrawerActions onNavigate={() => closeDrawer()} />
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    </>
  );
}
