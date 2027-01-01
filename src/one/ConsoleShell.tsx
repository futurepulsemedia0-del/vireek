import { Suspense, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Menu, X, LogOut } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useAccessibility } from '@/contexts/AccessibilityContext';
import { ThemeToggle } from '@/components/ThemeToggle';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { LANGUAGES, type LanguageCode } from '@/lib/i18n';
import { ToolList } from './ToolList';
import { titleFor } from './nav';
import { ConsoleSupport } from './ConsoleSupport';

export function ConsoleShell() {
  const { t } = useTranslation('one');
  const { user, signOut } = useAuth();
  const { language, setLanguage } = useAccessibility();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setOpen(false);
    document.title = pathname === '/' ? 'VIREEK ONE' : `${titleFor(pathname)} · VIREEK ONE`;
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      menuButton.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <div className="min-h-screen bg-bg-primary text-text-primary">
      <a href="#one-main" className="focus-ring sr-only focus:not-sr-only focus:fixed focus:start-2 focus:top-2 focus:z-skip focus:rounded-control focus:bg-bg-secondary focus:px-3 focus:py-2">
        {t('skip')}
      </a>
      <header className="sticky top-0 z-sticky flex h-14 items-center gap-3 border-b border-border bg-bg-primary px-4">
        <button
          ref={menuButton}
          type="button"
          className="focus-ring inline-flex h-touch w-touch items-center justify-center rounded-control lg:hidden"
          aria-expanded={open}
          aria-controls="one-nav"
          aria-label={open ? t('close') : t('menu')}
          onClick={() => setOpen((v) => !v)}
        >
          {open ? <X size={20} aria-hidden /> : <Menu size={20} aria-hidden />}
        </button>
        <Link to="/" className="focus-ring flex shrink-0 items-center gap-2 whitespace-nowrap rounded-control font-semibold" dir="ltr">
          <img src="/brand/one-icon.svg" alt="" width={28} height={28} />
          VIREEK ONE
        </Link>
        <span className="ms-auto hidden max-w-xs truncate text-xs text-text-secondary md:block" dir="ltr">{user?.email}</span>
        <label className="ms-auto md:ms-0">
          <span className="sr-only">{t('language')}</span>
          <select
            className="focus-ring h-9 rounded-control border border-border bg-bg-primary px-2 text-xs"
            value={language}
            onChange={(e) => setLanguage(e.target.value as LanguageCode)}
          >
            {LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>{l.nativeName}</option>
            ))}
          </select>
        </label>
        <ThemeToggle />
        <button type="button" className="focus-ring inline-flex h-touch w-touch items-center justify-center rounded-control" aria-label={t('signOut')} title={t('signOut')} onClick={() => void signOut()}>
          <LogOut size={18} aria-hidden />
        </button>
      </header>
      <div className="lg:flex">
        <aside
          id="one-nav"
          className={`${open ? 'block' : 'hidden'} fixed inset-x-0 bottom-0 top-14 z-dropdown overflow-y-auto border-e border-border bg-bg-primary p-4 lg:sticky lg:block lg:h-[calc(100vh-3.5rem)] lg:w-64 lg:shrink-0`}
        >
          <ToolList
            variant="sidebar"
            renderItem={(path, title) => (
              <NavLink
                to={path}
                className={({ isActive }) =>
                  `focus-ring block rounded-control px-3 py-2 text-sm ${isActive ? 'bg-bg-tertiary font-semibold text-text-primary' : 'text-text-secondary hover:bg-bg-tertiary'}`
                }
              >
                <span dir="ltr">{title}</span>
              </NavLink>
            )}
          />
        </aside>
        {/* Pages bring their own <main>; their top padding assumed the fixed marketing header. */}
        <div id="one-main" tabIndex={-1} className="min-w-0 flex-1 outline-none [&_main.pt-24]:pt-8 [&_main.pt-28]:pt-8">
          <ErrorBoundary key={pathname}>
            <Suspense fallback={<p role="status" className="sr-only">{t('checking')}</p>}>
              <Outlet />
            </Suspense>
          </ErrorBoundary>
        </div>
      </div>
      <ConsoleSupport />
    </div>
  );
}
