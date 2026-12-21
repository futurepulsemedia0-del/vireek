import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Header } from '@/components/Header';
import { Footer } from '@/components/Footer';
import { useSEO } from '@/lib/seo';
import { buildSiteIndex, searchSite } from '@/lib/siteSearch';

export function SearchPage() {
  const [params, setParams] = useSearchParams();
  const query = params.get('q') ?? '';
  const index = useMemo(buildSiteIndex, []);
  const results = searchSite(index, query);
  useSEO({
    title: 'Search | Vireek',
    description: 'Search Vireek docs, help articles, blog posts and integrations.',
    canonical: 'https://vireek.com/search',
  });

  return (
    <>
      <Header />
      <main className="min-h-screen bg-bg-primary px-6 pb-20 pt-32">
        <div className="mx-auto max-w-3xl">
          <h1 className="text-3xl font-extrabold text-text-primary">Search Vireek</h1>
          <input
            type="search"
            aria-label="Search docs, help, blog and integrations"
            value={query}
            maxLength={100}
            onChange={(e) =>
              setParams(e.target.value ? { q: e.target.value } : {}, { replace: true })
            }
            className="focus-ring mt-6 w-full rounded-xl border border-border bg-bg-secondary px-4 py-3 text-text-primary"
          />
          <p role="status" className="mt-4 text-sm text-text-secondary">
            {!query.trim()
              ? 'Type to search docs, help, blog posts and integrations.'
              : results.length
                ? `${results.length} results`
                : 'No matches. Try a shorter or different word.'}
          </p>
          <ul className="mt-4 divide-y divide-border">
            {results.map((r) => (
              <li key={`${r.href}|${r.title}`} className="py-4">
                <Link to={r.href} className="focus-ring rounded font-semibold text-accent">
                  {r.title}
                </Link>
                <span className="ms-3 text-xs text-text-secondary">{r.type}</span>
              </li>
            ))}
          </ul>
        </div>
      </main>
      <Footer />
    </>
  );
}
