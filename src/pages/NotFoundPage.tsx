import { useEffect, useRef } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowLeft, ArrowRight, Home } from 'lucide-react';
import { Header } from '@/components/Header';
import { Footer } from '@/components/Footer';
import { CookieConsent } from '@/components/CookieConsent';
import { VireekMark } from '@/components/brand/VireekMark';
import { Button } from '@/components/ui/Button';
import { EASE, eyebrowClass } from '@/lib/motion';

function SEO() {
  useEffect(() => {
    const previousTitle = document.title;
    document.title = 'Page Not Found | Vireek';

    // Tell search engines this URL isn't a real page, so it never gets
    // indexed as duplicate/soft-404 content.
    let robots = document.querySelector<HTMLMetaElement>('meta[name="robots"]');
    const previousRobots = robots?.getAttribute('content') ?? null;
    if (!robots) {
      robots = document.createElement('meta');
      robots.setAttribute('name', 'robots');
      document.head.appendChild(robots);
    }
    robots.setAttribute('content', 'noindex, follow');

    return () => {
      document.title = previousTitle;
      if (previousRobots === null) robots?.remove();
      else robots?.setAttribute('content', previousRobots);
    };
  }, []);
  return null;
}

const QUICK_LINKS = [
  { to: '/features', label: 'Features' },
  { to: '/pricing', label: 'Pricing' },
  { to: '/help', label: 'Help center' },
  { to: '/contact', label: 'Contact us' },
] as const;

export function NotFoundPage() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const headingRef = useRef<HTMLHeadingElement>(null);

  // After a client-side navigation, move focus to the heading so screen-reader and
  // keyboard users learn that the page changed (and that it's an error page).
  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
  }, []);

  // react-router stores the position in the history stack; > 0 means there is somewhere to go back to.
  const canGoBack = typeof window !== 'undefined' && (window.history.state?.idx ?? 0) > 0;

  return (
    <>
      <SEO />
      <Header />
      <main className="flex min-h-screen flex-col items-center justify-center overflow-hidden bg-bg-primary px-6 pb-16 pt-24">
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: EASE }}
          className="flex w-full max-w-lg flex-col items-center text-center"
        >
          {/* Brand mark: intentionally unchanged. */}
          <VireekMark size={220} className="h-auto w-[clamp(150px,50vw,230px)]" intro="always" interactive decorative />

          <p className={`mt-6 ${eyebrowClass()}`}>404 · Page not found</p>
          <h1
            ref={headingRef}
            tabIndex={-1}
            className="mt-2 font-display text-3xl font-medium tracking-[-0.022em] text-text-primary outline-none sm:text-4xl"
          >
            This page isn&apos;t on the map.
          </h1>
          <p className="mt-4 text-base leading-7 text-text-secondary">
            The link may be old or mistyped. Let&apos;s get you back to something that&apos;s connected.
          </p>

          <p
            className="mt-5 max-w-full truncate rounded-lg border border-border bg-bg-secondary px-3 py-1.5 font-mono text-sm text-text-secondary"
            title={pathname}
          >
            {pathname}
          </p>

          <div className="mt-8 flex flex-col items-center gap-3 sm:flex-row">
            <Link to="/">
              <Button variant="primary" size="lg">
                <Home className="h-4 w-4" />
                Back to Home
              </Button>
            </Link>
            {canGoBack && (
              <button
                type="button"
                onClick={() => navigate(-1)}
                className="focus-ring inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold text-text-primary transition-colors hover:text-accent"
              >
                <ArrowLeft className="h-4 w-4" />
                Go back
              </button>
            )}
            <Link
              to="/faq"
              className="focus-ring inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold text-text-primary transition-colors hover:text-accent"
            >
              Visit our FAQ <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <nav aria-label="Popular pages" className="mt-8 flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
            {QUICK_LINKS.map((l) => (
              <Link
                key={l.to}
                to={l.to}
                className="focus-ring rounded-md text-sm font-medium text-text-secondary transition-colors hover:text-accent"
              >
                {l.label}
              </Link>
            ))}
          </nav>
        </motion.div>
      </main>
      <Footer />
      <CookieConsent />
    </>
  );
}
