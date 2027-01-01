import { forwardRef, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Link, useLocation } from 'react-router-dom';
import { ArrowRight, ArrowUpRight, LayoutDashboard, LogIn, Phone, Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/contexts/AuthContext';
import { useDirection } from '@/hooks/useDirection';
import { useHeaderSurface } from '@/hooks/useHeaderSurface';
import { SARAH_PHONE } from '@/lib/site';
import { DesktopMegaNav } from '@/components/header/MegaMenu';
import { MobileNav } from '@/components/header/MobileNav';
import { HeaderLoginButton } from '@/components/header/HeaderLoginButton';
import { HeaderLogo } from '@/components/brand/HeaderLogo';
import { HeaderAccount } from '@/components/header/HeaderAccount';
import { HeaderTryMenu } from '@/components/header/HeaderTryMenu';
import { ThemeSegmentedControl } from '@/components/ThemeSegmentedControl';

const EASE = [0.16, 1, 0.3, 1] as const;

/* ------------------------------------------------------------------ */
/*  Logo (mark + wordmark)                                             */
/* ------------------------------------------------------------------ */

// Hysteresis: collapse past 48px of scroll, rebuild only once back under 8px (no flicker near the edge).
const COMPACT_ON = 48;
const COMPACT_OFF = 8;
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

function DrawerActions({ onNavigate }: { onNavigate: () => void }) {
  const { t } = useTranslation();
  const signedIn = useIsSignedIn();
  const base =
    'focus-ring flex h-12 w-full items-center justify-center gap-2 rounded-full text-sm font-semibold transition-[transform,box-shadow,background-color,color] active:scale-[0.98]';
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
  const { isRtl } = useDirection();
  const [scrolled, setScrolled] = useState(false);
  const [compact, setCompact] = useState(readCompact);
  const headerRef = useRef<HTMLElement>(null);
  const surface = useHeaderSurface(headerRef, pathname);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [tryOpen, setTryOpen] = useState(false);
  const drawerRef = useRef<HTMLElement>(null);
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
              <div className="flex min-h-[84px] items-center justify-between border-b border-border px-[32px] pt-[env(safe-area-inset-top)]">
                <Link to="/" className="focus-ring flex items-center gap-2.5 rounded-lg" onClick={() => closeDrawer()} aria-label="Vireek home">
                  <HeaderLogo compact />
                </Link>
                <button
                  type="button"
                  onClick={() => closeDrawer(true)}
                  aria-label={t('menu.close')}
                  className={ICON_BUTTON}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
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
