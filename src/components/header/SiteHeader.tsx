import { forwardRef, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Link, useLocation } from 'react-router-dom';
import { ArrowUpRight, LayoutDashboard, Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/contexts/AuthContext';
import { useHeaderSurface } from '@/hooks/useHeaderSurface';
import { DesktopMegaNav } from '@/components/header/MegaMenu';
import { SiteMenu } from '@/components/header/SiteMenu';
import { HeaderLoginButton } from '@/components/header/HeaderLoginButton';
import { HeaderLogo } from '@/components/brand/HeaderLogo';
import { HeaderAccount } from '@/components/header/HeaderAccount';
import { HeaderTryMenu } from '@/components/header/HeaderTryMenu';

const EASE = [0.16, 1, 0.3, 1] as const;

/* ------------------------------------------------------------------ */
/*  Logo (mark + wordmark)                                             */
/* ------------------------------------------------------------------ */

// Hysteresis: collapse past 8px of scroll, rebuild only once back under 2px (no flicker near the edge).
const COMPACT_ON = 8;
const COMPACT_OFF = 2;
const readCompact = (): boolean => typeof window !== 'undefined' && window.scrollY > COMPACT_ON;

/* The full desktop header (logo, mega menu, actions) needs room. Below this width it is never tried. */
const DESKTOP_QUERY = '(min-width: 1024px)';
const ACTIONS_GAP = 16; // minimum room between the menu and the actions
const FIT_MARGIN = 24; // hysteresis: switch back to desktop only with this much spare room

/* One square icon button, shared by search and menu: 44px for touch, 40px in the desktop layout. */
/* Below lg: a 32px box drawn inside a 44px touch target. From lg up: a plain 40px box. */
const ICON_BUTTON =
  'focus-ring relative isolate -mx-[6px] flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] text-text-primary transition-transform duration-150 before:absolute before:inset-[6px] before:-z-10 before:rounded-[9px] before:border before:border-border before:bg-bg-tertiary active:scale-95 lg:mx-0 lg:h-10 lg:w-10 lg:before:inset-0 lg:before:rounded-[10px]';
const PRIMARY_PILL =
  'focus-ring group inline-flex h-11 min-w-0 items-center gap-2 whitespace-nowrap rounded-full bg-text-primary px-4 text-[15px] leading-5 text-bg-primary transition-[transform,opacity] duration-150 hover:opacity-90 active:scale-95 sm:px-5 lg:h-10';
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

function PrimaryActions() {
  const { t } = useTranslation();
  const signedIn = useIsSignedIn();

  if (signedIn) {
    return (
      <>
        <Link to="/dashboard" className={PRIMARY_PILL}>
          <LayoutDashboard size={15} aria-hidden="true" />
          <span>Dashboard</span>
        </Link>
        <HeaderAccount />
      </>
    );
  }
  return (
    <>
      <HeaderLoginButton />
      <Link to="/signup" className={PRIMARY_PILL}>
        <span className="truncate">{t('cta.startFreeTrial')}</span>
        <ArrowUpRight size={15} strokeWidth={1.75} className="hidden shrink-0 sm:block rtl:-scale-x-100" aria-hidden="true" />
      </Link>
    </>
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
  const reduce = useReducedMotion();
  return (
    <button
      ref={ref}
      type="button"
      onClick={onClick}
      aria-label={open ? t('menu.close') : t('menu.open')}
      aria-expanded={open}
      className={ICON_BUTTON}
    >
      {/* 18px, 18px, 9px; the short line sits at the inline start, so it mirrors in RTL. */}
      <span className="flex w-[18px] flex-col items-start gap-[4.5px]" aria-hidden="true">
        <motion.span
          initial={false}
          animate={open ? { rotate: 45, y: 6 } : { rotate: 0, y: 0 }}
          transition={{ duration: reduce ? 0 : 0.2, ease: EASE }}
          className="block h-[1.5px] w-[18px] rounded-full bg-current"
        />
        <motion.span
          initial={false}
          animate={open ? { opacity: 0 } : { opacity: 1 }}
          transition={{ duration: reduce ? 0 : 0.15 }}
          className="block h-[1.5px] w-[18px] rounded-full bg-current"
        />
        <motion.span
          initial={false}
          animate={open ? { rotate: -45, y: -6, width: 18 } : { rotate: 0, y: 0, width: 9 }}
          transition={{ duration: reduce ? 0 : 0.2, ease: EASE }}
          className="block h-[1.5px] rounded-full bg-current"
        />
      </span>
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
  const [scrolled, setScrolled] = useState(false);
  const [compact, setCompact] = useState(readCompact);
  const headerRef = useRef<HTMLElement>(null);
  const surface = useHeaderSurface(headerRef, pathname);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [tryOpen, setTryOpen] = useState(false);
  const drawerRef = useRef<HTMLDivElement>(null);
  const hamburgerRef = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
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
      if (available === 0) return; // not laid out yet (hidden tab, tests): nothing to judge
      if (!fits) {
        if (neededRef.current > 0 && available >= neededRef.current + FIT_MARGIN) setFits(true);
        return;
      }
      const logoW = logoRef.current?.offsetWidth ?? 0;
      const navW = navWrapRef.current?.offsetWidth ?? 0;
      const actionsW = actionsRef.current?.offsetWidth ?? 0;
      const navGap = navWrapRef.current ? parseFloat(getComputedStyle(navWrapRef.current).marginInlineStart) || 0 : 0;
      const needed = logoW + navGap + navW + ACTIONS_GAP + actionsW;
      neededRef.current = needed;
      if (needed > available) setFits(false);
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
  }, [wide, fits, signedIn, t]);

  // The drawer opens in both layouts; a change of layout (resize, zoom) closes it.
  useEffect(() => {
    setDrawerOpen(false);
    setTryOpen(false);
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
        data-scrolled={scrolled}
        initial={reduce ? false : { y: -24, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: reduce ? 0 : 0.4, ease: EASE }}
        // Takes the colour and palette of whatever section is scrolled underneath it.
        className={`font-nav fixed inset-x-0 top-0 z-sticky border-b border-transparent text-text-primary transition-colors duration-200 motion-reduce:transition-none ${
          surface?.dark ? 'dark' : ''
        } ${scrolled ? (surface ? '' : 'bg-bg-primary') : 'bg-transparent'}`}
        style={scrolled && surface ? { backgroundColor: surface.color } : undefined}
      >
        <div className="w-full px-8 max-[359px]:px-5 lg:px-6 min-[1180px]:px-12">
          <div ref={rowRef} className="relative flex h-[84px] items-center lg:h-20">
            {/* Fixed-width slot = full wordmark, so the menu never shifts while the logo morphs. */}
            <div ref={logoRef} className="shrink-0">
              <Link
                to="/"
                className="focus-ring inline-flex min-h-11 items-center rounded-lg transition-opacity duration-200 hover:opacity-90"
                aria-label="Vireek home"
              >
                <HeaderLogo compact={compact} />
              </Link>
            </div>

            {desktop && (
              <div ref={navWrapRef} className="ms-6 flex shrink-0 items-center self-stretch min-[1180px]:ms-[72px]">
                <DesktopMegaNav />
              </div>
            )}

            <div ref={actionsRef} className={`ms-auto flex items-center ${desktop ? 'shrink-0 gap-2' : 'min-w-0 gap-[10px] ps-3'}`}>
              {/* Phone and tablet order: Try pill, search, menu. */}
              {!desktop && (signedIn ? (
                <Link to="/dashboard" className="focus-ring flex h-8 items-center whitespace-nowrap rounded-full border border-border bg-bg-tertiary px-4 text-[14px] leading-none text-text-primary">
                  Dashboard
                </Link>
              ) : (
                <HeaderTryMenu open={tryOpen} onOpenChange={setTryOpen} />
              ))}
              <Link to="/search" aria-label={t('nav.search')} className={ICON_BUTTON}>
                <Search size={18} strokeWidth={1.5} aria-hidden="true" />
              </Link>
              {desktop && <PrimaryActions />}
              <HamburgerButton ref={hamburgerRef} open={drawerOpen} onClick={() => {
                setTryOpen(false);
                setDrawerOpen((v) => !v);
              }} />
            </div>
          </div>
        </div>
      </motion.header>

      <AnimatePresence>
        {drawerOpen && (
          <div ref={drawerRef} role="dialog" aria-modal="true" aria-label="Site menu" className="fixed inset-0 z-modal">
            <SiteMenu signedIn={signedIn} onClose={() => closeDrawer(true)} onNavigate={() => closeDrawer()} />
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
