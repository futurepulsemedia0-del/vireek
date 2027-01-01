import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check, Search } from 'lucide-react';
import { INTEGRATIONS } from '@/lib/integrations';
import { MARKETPLACE_CATEGORIES, MARKETPLACE_LISTINGS, type MarketplaceListing } from '@/lib/marketplace';
import { BRAND_LOGOS } from './brandLogos';

const bySlug = new Map(INTEGRATIONS.map((item) => [item.slug, item]));
const isLive = (slug: string) => bySlug.get(slug)?.status === 'live';
// Available apps come first, so visitors see what they can connect today.
const ORDERED = [...MARKETPLACE_LISTINGS].sort((a, b) => Number(isLive(b.slug)) - Number(isLive(a.slug)));
const LIVE = INTEGRATIONS.filter((item) => item.status === 'live');

function Logo({ listing, size = 'h-11 w-11' }: { listing: Pick<MarketplaceListing, 'slug' | 'icon'>; size?: string }) {
  const src = BRAND_LOGOS[listing.slug];
  const Icon = listing.icon;
  return src ? (
    <img src={src} alt="" className={`${size} shrink-0 object-contain`} />
  ) : (
    <Icon aria-hidden className={`${size} shrink-0 text-accent`} />
  );
}

function Status({ listing }: { listing: MarketplaceListing }) {
  if (listing.kind === 'partner') return <span className="text-xs text-text-muted">By {listing.developer}</span>;
  return isLive(listing.slug) ? (
    <span className="text-xs font-semibold text-accent">Available now</span>
  ) : (
    <span className="text-xs text-text-muted">Coming soon</span>
  );
}

export function MarketplaceExplorer() {
  const [category, setCategory] = useState('All');
  const [query, setQuery] = useState('');
  const results = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return ORDERED.filter(
      (item) =>
        (category === 'All' || item.category === category) &&
        `${item.name} ${item.category} ${item.tagline}`.toLowerCase().includes(needle),
    );
  }, [category, query]);

  return (
    <div className="mx-auto max-w-7xl px-5 sm:px-6">
      <section className="py-16 text-center lg:py-24">
        <h1 className="mx-auto max-w-4xl text-balance font-display text-4xl tracking-tight text-text-primary sm:text-5xl lg:text-7xl">
          Connect the tools your business runs on
        </h1>
        <p className="mx-auto mt-6 max-w-2xl text-lg text-text-secondary">
          Browse integrations for Vireek, see which ones you can use today, and read how each one works.
        </p>
        <label className="relative mx-auto mt-10 block max-w-xl">
          <span className="sr-only">Search apps</span>
          <Search aria-hidden className="absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-text-muted" />
          <input
            type="search"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setCategory('All');
            }}
            placeholder="Search apps or categories"
            className="focus-ring w-full rounded-xl border border-border bg-bg-secondary py-4 pl-12 pr-4 text-text-primary"
          />
        </label>
        <ul className="mt-12 flex flex-wrap items-center justify-center gap-8">
          {ORDERED.map((item) => (
            <li key={item.slug}>
              <Link to={item.href ?? '/integrations'} aria-label={item.name} title={item.name} className="focus-ring block rounded-md">
                <Logo listing={item} size="h-9 w-9" />
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section aria-label="All apps" className="border-t border-border py-16 lg:grid lg:grid-cols-[13rem_1fr] lg:gap-12">
        <div className="mb-8 flex flex-wrap gap-2 lg:sticky lg:top-28 lg:flex-col lg:self-start">
          {MARKETPLACE_CATEGORIES.map((name) => (
            <button
              key={name}
              type="button"
              aria-pressed={category === name}
              onClick={() => setCategory(name)}
              className="focus-ring rounded-lg px-3 py-2 text-left text-sm text-text-secondary aria-pressed:bg-bg-tertiary aria-pressed:font-semibold aria-pressed:text-text-primary"
            >
              {name}
            </button>
          ))}
        </div>
        <div>
          <p role="status" className="mb-4 text-sm text-text-muted">
            {results.length === 0 ? 'No apps match. Try another word or choose All.' : `Apps shown: ${results.length}`}
          </p>
          <ul className="grid gap-4 md:grid-cols-2">
            {results.map((item) => {
              const body = (
                <>
                  <Logo listing={item} />
                  <span className="min-w-0">
                    <span className="block text-lg font-semibold text-text-primary">{item.name}</span>
                    <span className="mt-1 block text-sm text-text-secondary">{item.tagline}</span>
                    <span className="mt-3 block">
                      <Status listing={item} />
                    </span>
                  </span>
                </>
              );
              const style = 'focus-ring flex h-full gap-4 rounded-2xl border border-border bg-bg-secondary p-6 transition-colors hover:border-accent';
              return (
                <li key={item.slug}>
                  {item.href ? (
                    <Link to={item.href} className={style}>{body}</Link>
                  ) : (
                    <a href={item.externalUrl} target="_blank" rel="noopener noreferrer" className={style}>{body}</a>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      <section className="border-t border-border py-16">
        <h2 className="max-w-2xl font-display text-3xl text-text-primary sm:text-5xl">What you can connect today</h2>
        {LIVE.map((item) => (
          <article key={item.slug} className="grid gap-10 border-b border-border py-16 lg:grid-cols-2">
            <div>
              <Logo listing={item} size="h-14 w-14" />
              <h3 className="mt-5 font-display text-3xl text-text-primary">{item.name}</h3>
              <p className="mt-4 leading-7 text-text-secondary">{item.summary}</p>
              <Link to={`/integrations/${item.slug}`} className="focus-ring mt-6 inline-flex items-center gap-2 font-semibold text-accent">
                Read about {item.name} <ArrowRight aria-hidden className="h-4 w-4" />
              </Link>
            </div>
            <ul className="self-center rounded-2xl bg-bg-secondary p-6 sm:p-8">
              {item.capabilities.map((capability) => (
                <li key={capability} className="flex gap-3 border-b border-border py-4 text-text-secondary last:border-0">
                  <Check aria-hidden className="mt-1 h-4 w-4 shrink-0 text-accent" />
                  {capability}
                </li>
              ))}
            </ul>
          </article>
        ))}
      </section>
    </div>
  );
}
