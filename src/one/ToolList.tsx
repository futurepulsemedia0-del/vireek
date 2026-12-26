import { useId, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { STAFF_ROUTES } from 'virtual:staff-routes';
import { GROUPS, groupOf, titleFor, type GroupId } from './nav';

const TOOLS = STAFF_ROUTES.filter((r) => !r.unavailable).map((r) => ({ path: r.path, title: titleFor(r.path), group: groupOf(r.path) }));
const ORDER: readonly GroupId[] = [...GROUPS, 'other'];

export function ToolList({ variant, renderItem }: { variant: 'sidebar' | 'grid'; renderItem: (path: string, title: string) => ReactNode }) {
  const { t } = useTranslation('one');
  const [query, setQuery] = useState('');
  const id = useId();
  const needle = query.trim().toLowerCase();
  const matches = TOOLS.filter((tool) => !needle || tool.title.toLowerCase().includes(needle));

  return (
    <nav aria-label={variant === 'sidebar' ? t('menu') : t('home')}>
      <label htmlFor={id} className="sr-only">{t('search')}</label>
      <input
        id={id}
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={t('search')}
        className="focus-ring mb-4 h-10 w-full max-w-sm rounded-control border border-border bg-bg-primary px-3 text-sm"
      />
      {matches.length === 0 && <p role="status" className="text-sm text-text-secondary">{t('noMatch')}</p>}
      <div className={variant === 'grid' ? 'grid gap-6 sm:grid-cols-2 xl:grid-cols-3' : 'space-y-4'}>
        {ORDER.map((group) => {
          const items = matches.filter((tool) => tool.group === group).sort((a, b) => a.title.localeCompare(b.title, 'en'));
          if (items.length === 0) return null;
          return (
            <section key={group} className={variant === 'grid' ? 'rounded-surface border border-border p-4' : undefined}>
              <h2 className="mb-1 px-3 text-xs font-semibold text-text-secondary">{t(`g.${group}`)}</h2>
              <ul>
                {items.map((tool) => (
                  <li key={tool.path}>{renderItem(tool.path, tool.title)}</li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </nav>
  );
}
