import { useEffect, useId, useMemo, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Pin, PinOff, Search, X, type LucideIcon } from 'lucide-react';
import { Icon } from '@/components/ui/Icon';
import { IconButton } from '@/components/ui/IconButton';
import { useFocusTrap } from '@/lib/a11y/focusTrap';

export interface FeatureEntry {
  href: string;
  name: string;
  /** Lower-case text the search box matches: translated name, original name and synonyms. */
  search: string;
  icon: LucideIcon;
  pinned: boolean;
}

export interface FeatureCategory {
  id: string;
  title: string;
  sections: { id: string; title: string; entries: FeatureEntry[] }[];
}

interface Props {
  open: boolean;
  categories: readonly FeatureCategory[];
  /** The pages this person opens most; shown first under "Everything". */
  frequent: readonly FeatureEntry[];
  onClose: () => void;
  onTogglePin: (href: string) => void;
}

/** Full directory of every page the person can open: search, browse by category, pin to the sidebar. */
export function AllFeaturesDialog(props: Props) {
  return props.open ? <Directory {...props} /> : null;
}

function Directory({ categories, frequent, onClose, onTogglePin }: Props) {
  const { t } = useTranslation('dashboard');
  const trapRef = useFocusTrap(true);
  const titleId = useId();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<string>('all');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [onClose]);

  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const searching = words.length > 0;

  const shown = useMemo(() => {
    const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return categories
      // A search always looks everywhere, so a result is never hidden by the selected category.
      .filter((c) => terms.length > 0 || category === 'all' || c.id === category)
      .map((c) => ({
        ...c,
        sections: c.sections
          .map((s) => ({ ...s, entries: s.entries.filter((e) => terms.every((w) => e.search.includes(w))) }))
          .filter((s) => s.entries.length > 0),
      }))
      .filter((c) => c.sections.length > 0);
  }, [categories, category, query]);

  /** Arrows walk the results, so the keyboard never has to Tab past every pin button. */
  const onKeys = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    const inSearch = target instanceof HTMLInputElement;
    const links = Array.from(e.currentTarget.querySelectorAll<HTMLAnchorElement>('a[data-feature]'));
    if (inSearch && e.key === 'Enter' && searching) {
      e.preventDefault();
      links[0]?.click();
      return;
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const at = links.indexOf(target as HTMLAnchorElement);
    if (!inSearch && at < 0) return;
    e.preventDefault();
    if (e.key === 'ArrowUp' && at === 0) e.currentTarget.querySelector('input')?.focus();
    else links[Math.max(0, Math.min(links.length - 1, at + (e.key === 'ArrowDown' ? 1 : -1)))]?.focus();
  };

  const sizeOf = (c: FeatureCategory) => c.sections.reduce((n, s) => n + s.entries.length, 0);
  const total = categories.reduce((n, c) => n + sizeOf(c), 0);
  const count = shown.reduce((n, c) => n + c.sections.reduce((m, s) => m + s.entries.length, 0), 0);
  const tabs = [
    { id: 'all', title: t('nav.all.every', { defaultValue: 'Everything' }), size: total },
    ...categories.map((c) => ({ id: c.id, title: c.title, size: sizeOf(c) })),
  ];

  return (
    <div className="fixed inset-0 z-[60] flex justify-center bg-overlay/40 sm:p-6 print:hidden" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={trapRef as React.RefObject<HTMLDivElement>}
        role="dialog"
        onKeyDown={onKeys}
        aria-modal="true"
        aria-labelledby={titleId}
        className="flex h-full w-full max-w-6xl flex-col overflow-hidden bg-bg-secondary shadow-elevation-4 sm:rounded-2xl sm:border sm:border-border"
      >
        <div className="flex items-center gap-3 border-b border-border px-4 py-3">
          <h2 id={titleId} className="shrink-0 text-sm font-semibold text-text-primary">
            {t('nav.all.title', { defaultValue: 'All features' })}
          </h2>
          <div className="relative min-w-0 flex-1">
            <Icon icon={Search} size="sm" className="pointer-events-none absolute start-2.5 top-2 text-text-muted" />
            <input
              type="search"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label={t('nav.all.search', { defaultValue: 'Search all features' })}
              placeholder={t('nav.all.search', { defaultValue: 'Search all features' })}
              className="focus-ring w-full rounded-lg border border-border bg-bg-primary py-1.5 pe-2.5 ps-8 text-sm text-text-primary placeholder:text-text-muted"
            />
          </div>
          <IconButton label={t('nav.all.close', { defaultValue: 'Close' })} icon={X} variant="secondary" size="sm" onClick={onClose} />
        </div>

        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          <div
            role="group"
            aria-label={t('nav.all.categories', { defaultValue: 'Categories' })}
            className="flex shrink-0 gap-1 overflow-x-auto border-b border-border p-2 md:w-52 md:flex-col md:overflow-y-auto md:border-b-0 md:border-e"
          >
            {tabs.map((c) => (
              <button
                key={c.id}
                type="button"
                aria-pressed={!searching && category === c.id}
                onClick={() => {
                  setQuery('');
                  setCategory(c.id);
                }}
                className={`focus-ring flex shrink-0 items-center justify-between gap-3 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-start text-[13px] transition-colors ${
                  !searching && category === c.id ? 'bg-bg-tertiary font-medium text-text-primary' : 'text-text-secondary hover:bg-bg-tertiary/70'
                }`}
              >
                <span>{c.title}</span>
                <span className="text-xs font-normal tabular-nums text-text-muted">{c.size}</span>
              </button>
            ))}
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            <p role="status" className="sr-only">
              {t('nav.all.count', { count, defaultValue: '{{count}} pages' })}
            </p>
            {shown.length === 0 && <p className="text-sm text-text-muted">{t('nav.noMatches', { defaultValue: 'No pages match your filter.' })}</p>}
            {!searching && category === 'all' && frequent.length > 0 && (
              <section aria-label={t('nav.frequent', { defaultValue: 'Frequent' })} className="mb-8">
                <h3 className="mb-2 text-xs font-medium text-text-muted">{t('nav.frequent', { defaultValue: 'Frequent' })}</h3>
                <ul className="flex flex-wrap gap-2">
                  {frequent.map((e) => (
                    <li key={e.href}>
                      <Link data-feature to={e.href} onClick={onClose} className="focus-ring flex items-center gap-2 rounded-xl border border-border bg-bg-primary px-3 py-2 text-[13px] text-text-primary hover:bg-bg-tertiary">
                        <Icon icon={e.icon} size="sm" className="text-accent" />
                        {e.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {shown.map((c) => (
              <section key={c.id} className="mb-8">
                <h3 className="mb-3 text-base font-semibold text-text-primary">{c.title}</h3>
                <div className="gap-6 sm:columns-2 xl:columns-3">
                  {c.sections.map((s) => (
                    <div key={s.id} className="mb-5 break-inside-avoid">
                      <h4 className="px-2 pb-1 text-xs font-medium text-text-muted">{s.title}</h4>
                      <ul>
                        {s.entries.map((e) => {
                          const pinLabel = e.pinned
                            ? t('nav.pin.unpin', { name: e.name, defaultValue: 'Unpin {{name}} from shortcuts' })
                            : t('nav.pin.pin', { name: e.name, defaultValue: 'Pin {{name}} to shortcuts' });
                          return (
                            <li key={e.href} className="group/row flex items-center rounded-lg hover:bg-bg-tertiary/70">
                              <Link data-feature to={e.href} onClick={onClose} className="focus-ring flex min-w-0 flex-1 items-center gap-2.5 rounded-lg px-2 py-1.5 text-[13px] text-text-secondary hover:text-text-primary">
                                <Icon icon={e.icon} size="sm" className="shrink-0 text-text-muted" />
                                <span className="truncate" title={e.name}>{e.name}</span>
                              </Link>
                              <button
                                type="button"
                                aria-pressed={e.pinned}
                                aria-label={pinLabel}
                                title={pinLabel}
                                onClick={() => onTogglePin(e.href)}
                                className={`focus-ring me-1 rounded-md p-1 ${
                                  e.pinned ? 'text-accent' : 'text-text-muted opacity-0 focus-visible:opacity-100 group-hover/row:opacity-100 [@media(hover:none)]:opacity-100'
                                }`}
                              >
                                <Icon icon={e.pinned ? PinOff : Pin} size="micro" />
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
