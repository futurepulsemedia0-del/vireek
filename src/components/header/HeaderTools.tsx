import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { AlignLeft, Phone, Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ThemeSegmentedControl } from '@/components/ThemeSegmentedControl';
import { NAV_ITEMS, isInternalHref } from '@/lib/headerNav';
import { SARAH_PHONE } from '@/lib/site';

type Panel = 'search' | 'menu' | null;

const BTN =
  'focus-ring flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-border/50 bg-bg-tertiary/70 text-text-primary transition-colors duration-150 hover:bg-bg-tertiary';
const ROW = 'focus-ring block rounded-lg px-3 py-2 text-sm text-text-primary hover:bg-bg-tertiary';

/** Public pages listed in the header menus, one entry per URL. */
const PAGES = Array.from(
  new Map(
    NAV_ITEMS.flatMap((i) => (i.panel ? i.panel.groups.flatMap((g) => g.links) : []))
      .filter((l) => isInternalHref(l.href))
      .map((l) => [l.href, l]),
  ).values(),
);

/** Short links for the "more" menu (pages that have no top-level pill). */
const MORE: ReadonlyArray<readonly [label: string, href: string]> = [
  ['Compare', '/compare'],
  ['Calculator', '/calculator'],
  ['Demo', '/demo'],
  ['Customers', '/customers'],
  ['About', '/about'],
  ['Security', '/trust'],
  ['Help', '/help'],
  ['Contact', '/contact'],
];

/** Desktop search and "more" buttons, each with a small dropdown. */
export function HeaderTools() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const [panel, setPanel] = useState<Panel>(null);
  const [query, setQuery] = useState('');
  const wrapRef = useRef<HTMLDivElement>(null);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return PAGES.filter((p) => `${p.label} ${p.description ?? ''}`.toLowerCase().includes(q)).slice(0, 7);
  }, [query]);

  useEffect(() => {
    setPanel(null);
  }, [pathname]);

  useEffect(() => {
    if (!panel) return;
    const onDown = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setPanel(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      wrapRef.current?.querySelector<HTMLElement>('[aria-expanded="true"]')?.focus();
      setPanel(null);
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [panel]);

  const toggle = (next: Exclude<Panel, null>) => {
    setQuery('');
    setPanel((prev) => (prev === next ? null : next));
  };
  const searchLabel = t('nav.search', { defaultValue: 'Search' });
  const menuLabel = t('menu.open');

  return (
    <div
      ref={wrapRef}
      className="relative flex items-center gap-2"
      onBlur={(e) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget as Node)) setPanel(null);
      }}
    >
      <button type="button" className={BTN} aria-label={searchLabel} aria-expanded={panel === 'search'} onClick={() => toggle('search')}>
        <Search size={15} strokeWidth={1.5} aria-hidden="true" />
      </button>
      <button type="button" className={BTN} aria-label={menuLabel} aria-expanded={panel === 'menu'} onClick={() => toggle('menu')}>
        <AlignLeft size={15} strokeWidth={1.5} aria-hidden="true" />
      </button>

      {panel && (
        <div className="absolute end-0 top-full z-dropdown mt-3 w-72 rounded-2xl border border-border bg-bg-secondary p-2 shadow-elevation-4">
          {panel === 'search' ? (
            <>
              <input
                autoFocus
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={searchLabel}
                aria-label={searchLabel}
                className="focus-ring h-9 w-full rounded-lg border border-border bg-bg-primary px-3 text-sm text-text-primary"
              />
              <ul className="mt-1">
                {results.map((r) => (
                  <li key={r.href}>
                    <Link to={r.href} className={ROW} onClick={() => setPanel(null)}>
                      {r.label}
                    </Link>
                  </li>
                ))}
              </ul>
              {query.trim() && results.length === 0 && (
                <p role="status" className="px-3 py-2 text-sm text-text-secondary">
                  {t('nav.noResults', { defaultValue: 'No results' })}
                </p>
              )}
            </>
          ) : (
            <>
              <ul className="grid grid-cols-2">
                {MORE.map(([label, href]) => (
                  <li key={href}>
                    <Link to={href} className={ROW} onClick={() => setPanel(null)}>
                      {label}
                    </Link>
                  </li>
                ))}
              </ul>
              <a href={SARAH_PHONE} className={`${ROW} flex items-center gap-2`} onClick={() => setPanel(null)}>
                <Phone size={14} aria-hidden="true" />
                {t('cta.talkToSarah')}
              </a>
              <div className="mt-1 border-t border-border pt-2">
                <p id="header-theme-label" className="px-3 pb-1 text-xs font-medium text-text-secondary">
                  {t('nav.appearance', { defaultValue: 'Appearance' })}
                </p>
                <ThemeSegmentedControl labelledBy="header-theme-label" layout="inline" />
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
