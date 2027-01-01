// src/components/search/SearchExperience.tsx
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { assetUrl } from '@/lib/assetUrl';
import { COVER_MANIFEST_PATH, parseManifest, pickCover } from '@/lib/searchCovers';
import { buildSiteIndex, searchSite, type SiteEntry } from '@/lib/siteSearch';
import { SearchMap, entryKey } from './SearchMap';

const TYPES: readonly SiteEntry['type'][] = ['Docs', 'Help', 'Blog', 'Integrations'];

const TOPICS: Record<string, string> = {
  Calls: 'How Vireek answers, routes and follows up on every incoming call.',
  Booking: 'Turn a conversation into an appointment on your calendar.',
  Invoices: 'Bill completed work and see what is still unpaid.',
  Payments: 'Collect deposits and payments, and see where the money stands.',
  SMS: 'Confirmations, reminders and follow-ups by text message.',
  Calendar: 'Availability, scheduling and calendar connections.',
};

export function SearchExperience() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const query = params.get('q') ?? '';
  const index = useMemo(buildSiteIndex, []);
  const results = useMemo(() => searchSite(index, query), [index, query]);
  const [type, setType] = useState<SiteEntry['type'] | null>(null);
  // No query: browse everything. A type filter narrows either list.
  const shown = useMemo(() => {
    const base = query.trim() ? results : index;
    return type ? base.filter((e) => e.type === type) : base;
  }, [query, results, index, type]);
  const active = useMemo(() => (query.trim() || type ? new Set(shown.map(entryKey)) : null), [query, type, shown]);
  const [uploads, setUploads] = useState<string[]>([]);
  const [highlight, setHighlight] = useState<string | null>(null);
  const topic = Object.keys(TOPICS).find((t) => t.toLowerCase() === query.trim().toLowerCase());
  const setQuery = (q: string) => setParams(q ? { q } : {}, { replace: true });

  useEffect(() => {
    const controller = new AbortController();
    fetch(COVER_MANIFEST_PATH, { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => setUploads(parseManifest(data)))
      .catch(() => {
        // Local dev or offline: the bundled photos stay in place.
      });
    return () => controller.abort();
  }, []);

  return (
    <main className="min-h-screen bg-bg-primary px-5 pb-24 pt-24 lg:px-8">
      <div className="mx-auto grid max-w-[1440px] gap-8 lg:grid-cols-[minmax(0,1.65fr)_minmax(320px,1fr)] lg:gap-12">
        <div className="h-[46vh] lg:sticky lg:top-24 lg:h-[calc(100dvh-8rem)] lg:self-start">
          <SearchMap entries={index} uploads={uploads} active={active} highlight={highlight} onPick={(e) => navigate(e.href)} />
        </div>
        <section aria-label="Search">
          <h1 className="text-4xl text-text-primary">{topic ?? (query.trim() ? 'Results' : 'Search Vireek')}</h1>
          <p className="mt-2 text-text-secondary">
            {topic ? TOPICS[topic] : query.trim() ? '' : 'Guides, answers, articles and integrations in one place.'}
          </p>
          <div className="mt-5 flex rounded-xl border border-border bg-bg-secondary focus-within:ring-2 focus-within:ring-accent">
            <input
              type="search"
              aria-label="Search docs, help, blog and integrations"
              placeholder="Search docs, help, blog…"
              value={query}
              maxLength={100}
              onChange={(e) => setQuery(e.target.value)}
              className="min-w-0 flex-1 bg-transparent px-4 py-3.5 text-text-primary outline-none"
            />
            {query && (
              <button type="button" onClick={() => setQuery('')} className="focus-ring m-1.5 rounded-lg bg-bg-tertiary px-3 text-text-primary">
                Clear
              </button>
            )}
          </div>
          {!query.trim() && (
            <>
              <h2 className="mt-8 text-base text-text-primary">Top searches</h2>
              <ul className="mt-3 flex flex-col items-start gap-2">
                {Object.keys(TOPICS).map((t) => (
                  <li key={t}>
                    <button type="button" onClick={() => setQuery(t)} className="focus-ring rounded-lg bg-bg-tertiary px-3 py-1.5 text-text-primary hover:text-accent">
                      {t}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          <div role="group" aria-label="Filter by type" className="mt-6 flex flex-wrap gap-2">
            {TYPES.map((t) => (
              <button key={t} type="button" aria-pressed={type === t} onClick={() => setType(type === t ? null : t)} className={`focus-ring rounded-lg border px-3 py-1.5 text-sm text-text-primary ${type === t ? 'border-text-primary bg-bg-tertiary' : 'border-border'}`}>
                {t}
              </button>
            ))}
          </div>
          <p role="status" className="mt-6 text-sm text-text-secondary">
            {!query.trim() && !type ? 'Browse everything' : shown.length ? `${shown.length} ${shown.length === 1 ? 'result' : 'results'}` : 'No matches. Try a shorter word or remove the filter.'}
          </p>
          <ul className="mt-2 divide-y divide-border">
            {shown.map((r) => {
              const cover = pickCover(r, uploads);
              return (
                <li key={entryKey(r)} onMouseEnter={() => setHighlight(entryKey(r))} onMouseLeave={() => setHighlight(null)}>
                  <Link to={r.href} onFocus={() => setHighlight(entryKey(r))} onBlur={() => setHighlight(null)} className="focus-ring flex items-center gap-4 rounded-lg px-2 py-3 hover:bg-bg-tertiary">
                    <img
                      alt=""
                      loading="lazy"
                      src={cover.src === cover.fallback ? cover.fallback : assetUrl(cover.src)}
                      onError={(e) => {
                        e.currentTarget.onerror = null;
                        e.currentTarget.src = cover.fallback;
                      }}
                      className="h-16 w-20 shrink-0 rounded object-cover"
                    />
                    <span>
                      <span className="block text-sm text-text-secondary">{r.type}</span>
                      <span className="block text-lg text-text-primary">{r.title}</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </main>
  );
}
