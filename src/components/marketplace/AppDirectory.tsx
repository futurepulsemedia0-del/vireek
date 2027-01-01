import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Check, Plus, Search } from 'lucide-react';
import { INTEGRATIONS } from '@/lib/integrations';
import { MARKETPLACE_LISTINGS } from '@/lib/marketplace';
import { countByCategory, selectListings, type SortOrder } from '@/lib/marketplaceCatalog';
import { BrandMark } from './BrandMark';
import { ListingDrawer } from './ListingDrawer';

const CATEGORIES = countByCategory(MARKETPLACE_LISTINGS);

interface Props {
  category: string;
  onCategory: (category: string) => void;
  siteOrigin: string;
}

export function AppDirectory({ category, onCategory, siteOrigin }: Props) {
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<SortOrder>('recommended');
  const [openSlug, setOpenSlug] = useState<string | null>(null);
  const [stack, setStack] = useState<string[]>([]);

  const listings = selectListings(MARKETPLACE_LISTINGS, { category, query, sort });
  const openApp = INTEGRATIONS.find((i) => i.slug === openSlug);
  const chosen = MARKETPLACE_LISTINGS.filter((l) => stack.includes(l.slug));
  const toggle = (slug: string) =>
    setStack((s) => (s.includes(slug) ? s.filter((x) => x !== slug) : [...s, slug]));

  return (
    <section id="apps" aria-label="Apps" className="scroll-mt-28 pb-20">
      <div className="flex flex-col gap-10 lg:flex-row">
        <aside className="lg:w-56 lg:shrink-0">
          <h2 className="border-b border-border pb-3 font-sans text-sm font-semibold">Category</h2>
          <div className="mt-2 flex flex-wrap gap-x-5 lg:block">
            {CATEGORIES.map(([name, count]) => (
              <button
                key={name}
                type="button"
                aria-pressed={category === name}
                onClick={() => onCategory(name)}
                className={`focus-ring flex min-h-10 items-center justify-between gap-3 text-left text-sm lg:w-full ${category === name ? 'font-semibold text-accent' : 'text-text-primary'}`}
              >
                <span>{name}</span>
                <span className="text-text-secondary">{count}</span>
              </button>
            ))}
          </div>
        </aside>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap justify-between gap-3">
            <label className="relative w-full max-w-sm">
              <span className="sr-only">Search apps</span>
              <Search className="absolute left-4 top-1/2 icon-sm -translate-y-1/2 text-text-secondary" aria-hidden="true" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search apps"
                className="focus-ring w-full rounded-xl border border-border bg-bg-secondary py-3 pl-11 pr-4 text-sm"
              />
            </label>
            <label className="flex items-center gap-2 text-sm">
              Sort
              <select
                value={sort}
                onChange={(e) => setSort(e.target.value as SortOrder)}
                className="focus-ring rounded-xl border border-border bg-bg-secondary px-3 py-3"
              >
                <option value="recommended">Recommended</option>
                <option value="az">A to Z</option>
              </select>
            </label>
          </div>
          <p role="status" className="mt-6 text-sm text-text-secondary">
            {listings.length === 0
              ? 'No app matches. Clear the search or pick another category.'
              : `${listings.length} ${listings.length === 1 ? 'app' : 'apps'}`}
          </p>

          <ul className="mt-4 grid gap-4 md:grid-cols-2">
            {listings.map((l) => {
              const app = INTEGRATIONS.find((i) => i.slug === l.slug);
              const added = stack.includes(l.slug);
              return (
                <li key={l.slug} className="flex items-start gap-4 rounded-2xl border border-border bg-bg-secondary p-5 transition-colors hover:border-accent">
                  <BrandMark slug={l.slug} name={l.name} />
                  <div className="min-w-0 flex-1">
                    <h3 className="font-semibold">{l.name}</h3>
                    <p className="text-xs text-text-secondary">{l.category}, by {l.developer}</p>
                    <p className="mt-2 text-sm leading-6 text-text-secondary">{l.tagline}</p>
                    <div className="mt-3 flex flex-wrap items-center gap-4 text-sm">
                      {app?.status === 'live' && (
                        <span className="rounded-full border border-accent px-2.5 py-0.5 text-xs text-accent">Available</span>
                      )}
                      {app && (
                        <button type="button" onClick={() => setOpenSlug(l.slug)} aria-label={`View details for ${l.name}`} className="focus-ring text-accent underline">
                          View details
                        </button>
                      )}
                      {l.href && (
                        <Link to={l.href} aria-label={`Full page for ${l.name}`} className="focus-ring text-accent">Full page</Link>
                      )}
                      {l.externalUrl && (
                        <a href={l.externalUrl} target="_blank" rel="noopener noreferrer" className="focus-ring inline-flex items-center gap-1 text-accent">
                          Visit <ArrowUpRight className="icon-micro" aria-hidden="true" />
                        </a>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggle(l.slug)}
                    aria-pressed={added}
                    aria-label={`${added ? 'Remove' : 'Add'} ${l.name} ${added ? 'from' : 'to'} your stack`}
                    className={`focus-ring flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${added ? 'border-text-primary bg-text-primary text-bg-primary' : 'border-border bg-bg-primary'}`}
                  >
                    {added ? <Check className="icon-md" aria-hidden="true" /> : <Plus className="icon-md" aria-hidden="true" />}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </div>

      {chosen.length > 0 && (
        <div className="sticky bottom-3 z-10 mt-6 flex flex-wrap items-center justify-center gap-4 rounded-2xl bg-text-primary px-5 py-4 text-sm text-bg-primary">
          <strong>Your stack ({chosen.length})</strong>
          <span>{chosen.map((l) => l.name).join(', ')}</span>
          <a href={`${siteOrigin}/dashboard/integrations`} className="focus-ring rounded-lg bg-bg-primary px-4 py-2 font-semibold text-text-primary">
            Set up in dashboard
          </a>
        </div>
      )}
      {openApp && <ListingDrawer app={openApp} onClose={() => setOpenSlug(null)} />}
    </section>
  );
}
