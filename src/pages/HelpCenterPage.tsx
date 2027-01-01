import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { FileText, Search, X } from 'lucide-react';
import { SupportHeader as Header, SupportFooter as Footer } from '@/components/help-center/SupportChrome';
import { CookieConsent } from '@/components/CookieConsent';
import { logHelpSearchMiss } from '@/lib/feedback/api';
import { HELP_ARTICLES, searchHelpArticles } from '@/lib/helpArticles';
import { HELP_CATEGORIES } from '@/lib/helpContent';
import { helpUrl } from '@/lib/helpUrl';
import { highlightParts, loadRecentSearches, pushRecent, saveRecentSearches } from '@/lib/helpCenter';
import { INDUSTRIES } from '@/lib/industries';
import { useSEO } from '@/lib/seo';

const EMAIL = 'ali@vireek.com';
const TOPICS = ['call forwarding', 'billing', 'invite', 'notifications', 'calendar', 'security'];
const BY_CATEGORY = HELP_CATEGORIES.map((c) => ({ ...c, items: HELP_ARTICLES.filter((a) => a.categoryId === c.id) }));
const count = (n: number) => `${n} article${n === 1 ? '' : 's'}`;

function useHubSEO() {
  useSEO({
    title: 'Help Center — Vireek Docs & Support',
    description: 'Guides for Vireek setup, call handling, billing, integrations, security and troubleshooting.',
    canonical: helpUrl('/help'),
  });
  useEffect(() => {
    const schemas = [
      {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: 'Vireek Help Center',
        mainEntity: {
          '@type': 'ItemList',
          numberOfItems: HELP_ARTICLES.length,
          itemListElement: HELP_ARTICLES.map((a, i) => ({
            '@type': 'ListItem', position: i + 1, name: a.title, url: helpUrl(`/help/${a.slug}`),
          })),
        },
      },
      {
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://vireek.com/' },
          { '@type': 'ListItem', position: 2, name: 'Help Center', item: helpUrl('/help') },
        ],
      },
    ];
    const nodes = schemas.map((s) => {
      const el = document.createElement('script');
      el.type = 'application/ld+json';
      el.text = JSON.stringify(s);
      return document.head.appendChild(el);
    });
    return () => nodes.forEach((n) => n.remove());
  }, []);
}

function Mark({ text, query }: { text: string; query: string }) {
  return (
    <>
      {highlightParts(text, query).map((p, i) =>
        p.match ? <mark key={i} className="rounded-sm bg-accent/15 text-inherit">{p.text}</mark> : <span key={i}>{p.text}</span>,
      )}
    </>
  );
}

export function HelpCenterPage() {
  useHubSEO();
  const { hash } = useLocation();
  const [params, setParams] = useSearchParams();
  const query = params.get('q') ?? '';
  const setQuery = (value: string) =>
    setParams(value ? { q: value } : {}, { replace: true, preventScrollReset: true });
  const resultsRef = useRef<HTMLUListElement>(null);
  const [recent, setRecent] = useState(loadRecentSearches);
  const [active, setActive] = useState(HELP_CATEGORIES[0].id);
  const input = useRef<HTMLInputElement>(null);
  const q = query.trim();
  const searching = q.length >= 2;
  const results = useMemo(() => (searching ? searchHelpArticles(q, HELP_ARTICLES.length) : []), [q, searching]);

  const jump = (id: string) => {
    const el = document.getElementById(id);
    if (!el) return;
    setActive(id);
    window.history.replaceState(window.history.state, '', `#${id}`);
    window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 104, behavior: 'smooth' });
  };

  const remember = () => {
    if (!searching) return;
    const next = pushRecent(recent, q);
    setRecent(next);
    saveRecentSearches(next);
  };

  const moveFocus = (e: ReactKeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const links = Array.from(resultsRef.current?.querySelectorAll('a') ?? []);
    if (!links.length) return;
    e.preventDefault();
    const at = links.indexOf(document.activeElement as HTMLAnchorElement);
    const next = e.key === 'ArrowDown' ? Math.min(at + 1, links.length - 1) : at - 1;
    (next < 0 ? input.current : links[next])?.focus();
  };

  useEffect(() => {
    const nav = document.querySelector<HTMLElement>('[aria-label="Help Center categories"]');
    const item = nav?.querySelector<HTMLElement>('[aria-current]');
    if (nav && item) nav.scrollTo?.({ left: item.offsetLeft - 24 });
  }, [active, searching]);

  const clearRecent = () => {
    setRecent([]);
    saveRecentSearches([]);
  };

  useEffect(() => {
    if (searching || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        const hit = entries.find((entry) => entry.isIntersecting);
        if (hit) setActive(hit.target.id);
      },
      { rootMargin: '-120px 0px -65% 0px' },
    );
    HELP_CATEGORIES.forEach((c) => {
      const el = document.getElementById(c.id);
      if (el) observer.observe(el);
    });
    return () => observer.disconnect();
  }, [searching]);

  useEffect(() => {
    const id = hash.slice(1);
    if (HELP_CATEGORIES.some((c) => c.id === id)) jump(id);
  }, [hash]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      const ctrlK = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k';
      if (!ctrlK && (e.key !== '/' || t.matches('input, textarea, select') || t.isContentEditable)) return;
      e.preventDefault();
      input.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (q.length < 3 || results.length > 0) return;
    const t = window.setTimeout(() => void logHelpSearchMiss(q.toLowerCase()).catch(() => undefined), 1500);
    return () => window.clearTimeout(t);
  }, [q, results.length]);

  const chips = recent.length ? recent : TOPICS;

  return (
    <>
      <Header />
      <div className="min-h-screen bg-bg-primary pt-[72px] text-text-primary lg:grid lg:grid-cols-[20rem_minmax(0,1fr)]">
        <aside className="hidden border-e border-border lg:block">
          <nav aria-label="Help Center categories" className="sticky top-[72px] max-h-[calc(100vh-72px)] overflow-y-auto px-5 py-7">
            {BY_CATEGORY.map(({ id, name, icon: Icon }) => (
              <button key={id} type="button" onClick={() => { setQuery(''); jump(id); }} aria-current={active === id || undefined} className="focus-ring flex min-h-11 w-full items-center gap-3.5 rounded-lg px-3 text-start text-[0.94rem] font-medium hover:bg-bg-tertiary aria-[current]:bg-bg-tertiary aria-[current]:font-bold">
                <Icon aria-hidden className="h-5 w-5 shrink-0" strokeWidth={1.5} />{name}
              </button>
            ))}
          </nav>
        </aside>
        <main className="min-w-0 px-5 pb-24 pt-10 sm:px-10 lg:px-20 lg:pt-16">
          <div className="max-w-[60rem]">
            <h1 className="max-w-[14em] text-balance font-display text-[clamp(2.5rem,5vw,4.1rem)] leading-[1.08] tracking-tight">Help with Sarah, your calls and your account</h1>
            <div className="mt-10 flex max-w-xl items-center gap-3 rounded-md border border-border bg-bg-secondary px-5 focus-within:border-text-primary">
              <Search aria-hidden className="h-5 w-5 shrink-0" strokeWidth={1.5} />
              <input ref={input} type="text" value={query} onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') remember();
                  if (e.key === 'Escape') setQuery('');
                  moveFocus(e);
                }}
                aria-label="Search the Help Center" placeholder="Search, e.g. “invoice”"
                className="w-full min-w-0 bg-transparent py-[1.1rem] text-[1.05rem] placeholder:text-text-placeholder focus:outline-none" />
              {query ? (
                <button type="button" aria-label="Clear search" onClick={() => setQuery('')} className="focus-ring rounded-lg p-2"><X aria-hidden className="h-4 w-4" /></button>
              ) : (
                <kbd aria-hidden className="hidden whitespace-nowrap rounded border border-border px-2 py-0.5 text-xs text-text-secondary sm:block">Ctrl K</kbd>
              )}
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
              <span className="text-text-secondary">{recent.length ? 'Recent' : 'Try searching'}</span>
              {chips.map((c) => <button key={c} type="button" onClick={() => setQuery(c)} className="focus-ring min-h-9 rounded underline underline-offset-4">{c}</button>)}
              {recent.length > 0 && <button type="button" onClick={clearRecent} className="focus-ring min-h-9 rounded text-text-secondary">Clear history</button>}
            </div>

            {searching ? (
              <section className="mt-12">
                <p role="status" className="mb-3 text-sm text-text-secondary">{count(results.length)} matching "{q}"</p>
                {results.length ? (
                  <ul ref={resultsRef} onKeyDown={moveFocus} aria-label="Search results" className="border-t border-border">
                    {results.map((a) => (
                      <li key={a.slug} className="border-b border-border">
                        <Link to={`/help/${a.slug}`} onClick={remember} className="focus-ring block py-5 hover:bg-bg-tertiary">
                          <span className="block font-semibold"><Mark text={a.title} query={q} /></span>
                          <span className="mt-1 line-clamp-2 block text-[0.95rem] text-text-secondary"><Mark text={a.excerpt} query={q} /></span>
                          <span className="mt-1 block text-xs text-text-secondary">{a.categoryName}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <div className="border-y border-border py-8">
                    <h2 className="font-display text-2xl">No matching articles</h2>
                    <p className="mt-2 text-text-secondary">
                      Try fewer words, <Link to="/contact" className="font-semibold underline">contact support</Link>, or{' '}
                      <a href={`mailto:${EMAIL}?subject=${encodeURIComponent(`Help: ${q}`)}`} className="font-semibold underline">email us this question</a>.
                    </p>
                  </div>
                )}
              </section>
            ) : (
              <>
                <h2 className="mb-6 mt-16 font-display text-3xl">All topics</h2>
                <div className="border-t border-text-primary">
                  {BY_CATEGORY.map(({ id, name, description, items }) => (
                    <section key={id} id={id} className="grid scroll-mt-24 gap-x-12 gap-y-4 border-b border-border py-8 md:grid-cols-[5fr_7fr]">
                      <div>
                        <h3 className="font-display text-[1.6rem] leading-tight">{name}</h3>
                        <p className="mt-2 max-w-[34ch] text-[0.95rem] leading-6 text-text-secondary">{description}</p>
                        <p className="mt-3 text-sm text-text-secondary">{count(items.length)}</p>
                      </div>
                      <ul aria-label={`${name} articles`}>
                        {items.map((a) => (
                          <li key={a.slug}>
                            <Link to={`/help/${a.slug}`} className="focus-ring flex items-start gap-3 rounded py-2 leading-6 underline-offset-4 hover:underline">
                              <FileText aria-hidden="true" className="mt-1 h-4 w-4 shrink-0 text-text-secondary" strokeWidth={1.5} />{a.title}
                            </Link>
                          </li>
                        ))}
                      </ul>
                    </section>
                  ))}
                </div>
                <h2 className="mt-14 font-display text-2xl">Guides by trade</h2>
                <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-1">
                  {INDUSTRIES.map(({ slug, name }) => <li key={slug}><Link to={`/industries/${slug}`} className="focus-ring inline-block rounded py-1.5 underline underline-offset-4">{name}</Link></li>)}
                </ul>
              </>
            )}
          </div>
        </main>
      </div>
      <Footer />
      <CookieConsent />
    </>
  );
}
