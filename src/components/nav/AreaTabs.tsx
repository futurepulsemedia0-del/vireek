import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ChevronDown, Search, X } from 'lucide-react';
import { Icon } from '@/components/ui/Icon';
import { IconButton } from '@/components/ui/IconButton';
import { useFocusTrap } from '@/lib/a11y/focusTrap';
import type { FeatureEntry } from '@/components/nav/AllFeaturesDialog';

export interface TabSection {
  id: string;
  title: string;
  entries: FeatureEntry[];
}

interface Props {
  title: string;
  tabs: readonly FeatureEntry[];
  more: readonly TabSection[];
  /** href of the page that owns the current URL. */
  currentHref: string;
  /** Optional unread-style badge drawn after a tab's name. */
  renderBadge?: (href: string) => ReactNode;
}

/** Horizontal second level: the area's main pages as tabs, everything else under "More". */
export function AreaTabs({ title, tabs, more, currentHref, renderBadge }: Props) {
  const { t } = useTranslation('dashboard');
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const activeRef = useRef<HTMLAnchorElement>(null);
  const moreButton = useRef<HTMLButtonElement>(null);
  const moreCount = more.reduce((n, s) => n + s.entries.length, 0);

  // The current page is always visible in the row, even when it normally lives under "More".
  const extra = tabs.some((e) => e.href === currentHref) ? [] : more.flatMap((s) => s.entries).filter((e) => e.href === currentHref);

  useEffect(() => {
    setOpen(false);
    activeRef.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [pathname]);

  const close = () => {
    setOpen(false);
    moreButton.current?.focus();
  };

  return (
    <div className="no-print relative mb-6 border-b border-border">
      <p className="mb-1 text-xs font-medium text-text-muted">{title}</p>
      <div className="flex items-stretch gap-1">
        <nav aria-label={title} className="no-scrollbar flex min-w-0 gap-1 overflow-x-auto [mask-image:linear-gradient(to_right,transparent,#000_8px,#000_calc(100%-16px),transparent)] [-webkit-mask-image:linear-gradient(to_right,transparent,#000_8px,#000_calc(100%-16px),transparent)] rtl:[mask-image:linear-gradient(to_left,transparent,#000_8px,#000_calc(100%-16px),transparent)]">
          {[...tabs, ...extra].map((e) => {
            const active = e.href === currentHref;
            return (
              <Link
                key={e.href}
                ref={active ? activeRef : undefined}
                to={e.href}
                aria-current={active ? 'page' : undefined}
                className={`focus-ring flex min-h-11 shrink-0 items-center whitespace-nowrap border-b-2 px-3 text-sm transition-colors ${
                  active ? 'border-accent font-medium text-text-primary' : 'border-transparent text-text-secondary hover:text-text-primary'
                }`}
              >
                {e.name}
                {renderBadge?.(e.href)}
              </Link>
            );
          })}
        </nav>
        {moreCount > 0 && (
          <button
            ref={moreButton}
            type="button"
            aria-haspopup="dialog"
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
            className="focus-ring flex min-h-11 shrink-0 items-center gap-1 border-b-2 border-transparent px-3 text-sm text-text-secondary hover:text-text-primary"
          >
            {t('nav.areaMore', { defaultValue: 'More' })}
            <Icon icon={ChevronDown} size="micro" />
          </button>
        )}
      </div>
      {open && <MorePanel title={title} sections={more} onClose={close} />}
    </div>
  );
}

/** Bottom sheet on phones, dropdown panel from the tab row on larger screens. */
function MorePanel({ title, sections, onClose }: { title: string; sections: readonly TabSection[]; onClose: () => void }) {
  const { t } = useTranslation('dashboard');
  const trapRef = useFocusTrap(true);
  const headingId = useId();
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const shown = sections
    .map((s) => ({ ...s, entries: s.entries.filter((e) => e.search.includes(q)) }))
    .filter((s) => s.entries.length > 0);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    // Phones show a bottom sheet: keep the page behind it from scrolling.
    const phone = window.matchMedia('(max-width: 639.98px)').matches;
    const previous = document.body.style.overflow;
    if (phone) document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [onClose]);

  return (
    <>
      <div aria-hidden="true" className="fixed inset-0 z-50 bg-overlay/30 sm:bg-transparent" onClick={onClose} />
      <div
        ref={trapRef as React.RefObject<HTMLDivElement>}
        role="dialog"
        aria-labelledby={headingId}
        className="fixed inset-x-0 bottom-0 z-[55] flex max-h-[80vh] flex-col rounded-t-2xl border border-border bg-bg-secondary shadow-elevation-4 sm:absolute sm:inset-x-auto sm:bottom-auto sm:end-0 sm:top-full sm:mt-2 sm:max-h-[65vh] sm:w-[40rem] sm:max-w-full sm:rounded-xl"
      >
        <div className="flex items-center gap-2 border-b border-border p-3">
          <h2 id={headingId} className="sr-only">{title}</h2>
          <div className="relative min-w-0 flex-1">
            <Icon icon={Search} size="sm" className="pointer-events-none absolute start-2.5 top-2 text-text-muted" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label={t('nav.filter', { defaultValue: 'Filter pages' })}
              placeholder={t('nav.filter', { defaultValue: 'Filter pages' })}
              className="focus-ring w-full rounded-lg border border-border bg-bg-primary py-1.5 pe-2.5 ps-8 text-sm text-text-primary placeholder:text-text-muted"
            />
          </div>
          <IconButton label={t('nav.all.close', { defaultValue: 'Close' })} icon={X} variant="secondary" size="sm" onClick={onClose} />
        </div>
        <div className="min-h-0 overflow-y-auto overscroll-contain p-3 pb-[calc(env(safe-area-inset-bottom,0px)+1rem)] sm:columns-2 sm:gap-6">
          {shown.length === 0 && <p role="status" className="text-sm text-text-muted">{t('nav.noMatches', { defaultValue: 'No pages match your filter.' })}</p>}
          {shown.map((s) => (
            <section key={s.id} className="mb-4 break-inside-avoid">
              <h3 className="px-2 pb-1 text-xs font-medium text-text-muted">{s.title}</h3>
              <ul>
                {s.entries.map((e) => (
                  <li key={e.href}>
                    <Link to={e.href} onClick={onClose} className="focus-ring flex min-h-9 items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm text-text-secondary hover:bg-bg-tertiary/70 hover:text-text-primary">
                      <Icon icon={e.icon} size="sm" className="shrink-0 text-text-muted" />
                      <span className="truncate">{e.name}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </>
  );
}
