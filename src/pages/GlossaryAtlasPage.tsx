import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Search, X } from 'lucide-react';
import { Header } from '@/components/Header';
import { Footer } from '@/components/Footer';
import { CookieConsent } from '@/components/CookieConsent';
import { BackButton } from '@/components/ui/BackButton';
import { DeepContent } from '@/components/marketing/DeepContent';
import { TermActions, TermDetail } from '@/components/glossary/TermDetail';
import { useSEO } from '@/lib/seo';
import { GLOSSARY_DEEP } from '@/lib/deepContent/glossaryDeep';
import { GLOSSARY_CATEGORIES, GLOSSARY_TERMS, getCategoryBySlug, getSortedTerms, type GlossaryTerm } from '@/lib/glossary';
import { LETTERS, displayOrder, filterTerms, groupByLetter, letterAnchor, relatedByCategory } from '@/lib/glossaryView';

const URL_BASE = 'https://vireek.com/glossary';
const SORTED = getSortedTerms();
const JSON_LD = {
  '@context': 'https://schema.org',
  '@type': 'DefinedTermSet',
  name: 'Vireek Glossary',
  url: URL_BASE,
  hasDefinedTerm: GLOSSARY_TERMS.map((t) => ({
    '@type': 'DefinedTerm',
    name: t.term,
    description: t.definition,
    url: `${URL_BASE}#${t.slug}`,
  })),
};

const slugFromHash = (hash: string): string | null => {
  const slug = hash.slice(1);
  return SORTED.some((t) => t.slug === slug) ? slug : null;
};

export function GlossaryAtlasPage() {
  useSEO({
    title: 'Glossary — AI Voice Receptionist & Home Service Terms | Vireek',
    description:
      'A glossary of AI, call handling, home service, CRM and security terms, explained in plain language by the Vireek team.',
    canonical: URL_BASE,
    jsonLd: JSON_LD,
  });

  const { hash, key } = useLocation();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(() => slugFromHash(hash));
  const searchRef = useRef<HTMLInputElement>(null);

  // Deep links: the page is lazy-loaded, so the target may not exist when the router first scrolls.
  useEffect(() => {
    if (!hash) return;
    const slug = slugFromHash(hash);
    if (slug) {
      setSelected(slug);
      setQuery('');
      setCategory(null);
    }
    const frame = window.requestAnimationFrame(() => {
      document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start' });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [hash, key]);

  // "/" jumps to search. ⌘K stays with the global command palette.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
      e.preventDefault();
      searchRef.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const searching = query.trim() !== '';
  const visible = useMemo(
    () => displayOrder(filterTerms(SORTED, query, category), searching),
    [query, category, searching],
  );
  const groups = useMemo<Array<[string, GlossaryTerm[]]>>(
    () => (searching ? [['', visible]] : groupByLetter(visible)),
    [visible, searching],
  );
  const available = new Set(searching ? [] : groups.map(([letter]) => letter));
  const current = visible.find((t) => t.slug === selected) ?? visible[0];
  const index = current ? visible.indexOf(current) : -1;

  // replaceState keeps the shareable URL without triggering the router's scroll-to-hash.
  const select = (slug: string) => {
    setSelected(slug);
    window.history.replaceState(window.history.state, '', `#${slug}`);
  };

  const onRowClick = (e: MouseEvent, slug: string) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    select(slug);
  };

  const selectFromPanel = (slug: string) => {
    if (!visible.some((t) => t.slug === slug)) {
      setQuery('');
      setCategory(null);
    }
    select(slug);
    window.requestAnimationFrame(() => document.getElementById(slug)?.scrollIntoView({ block: 'nearest' }));
  };

  const reset = () => {
    setQuery('');
    setCategory(null);
    searchRef.current?.focus();
  };

  const categories = [
    { slug: null, name: 'All terms', count: SORTED.length },
    ...GLOSSARY_CATEGORIES.map((c) => ({
      slug: c.slug as string | null,
      name: c.name,
      count: SORTED.filter((t) => t.category === c.slug).length,
    })),
  ];

  return (
    <>
      <Header />
      {/* No overflow-hidden here: it would disable the sticky letter bar and panel. */}
      <main className="min-h-screen bg-bg-primary">
        {/* Scoped dark palette; the header samples it and switches to light text. */}
        <section className="dark border-b border-border bg-bg-primary px-5 pb-12 pt-28 text-text-primary sm:px-8 sm:pb-16 sm:pt-32">
          <div className="mx-auto max-w-7xl">
            <BackButton />
            <h1 className="mt-8 text-balance text-display-2xl text-text-primary">
              Every term. Plainly.
            </h1>
            <p className="mt-4 max-w-2xl text-copy-lg text-text-secondary">
              {SORTED.length} words from AI, phones, the trades, software and security, written for the people who run the
              business.
            </p>
            <div className="mt-8 flex max-w-3xl items-center gap-3 rounded-control border border-border bg-bg-secondary px-4 focus-within:border-accent focus-within:ring-2 focus-within:ring-accent">
              <Search aria-hidden="true" className="h-5 w-5 shrink-0 text-text-muted" />
              <input
                ref={searchRef}
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => e.key === 'Escape' && setQuery('')}
                aria-label="Search the glossary"
                placeholder="Search terms or definitions"
                className="min-h-14 w-full min-w-0 bg-transparent text-base text-text-primary placeholder:text-text-placeholder focus:outline-none [&::-webkit-search-cancel-button]:hidden"
              />
              {query ? (
                <button type="button" onClick={reset} aria-label="Clear search" className="focus-ring flex h-11 w-11 shrink-0 items-center justify-center rounded-full">
                  <X aria-hidden="true" className="h-4 w-4" />
                </button>
              ) : (
                <kbd aria-hidden="true" className="hidden rounded-chip border border-border px-2 py-0.5 font-mono text-xs text-text-muted sm:block">
                  /
                </kbd>
              )}
            </div>
          </div>
        </section>

        <nav aria-label="Jump to letter" className="sticky top-[var(--header-height,5.25rem)] z-sticky border-b border-border bg-bg-primary px-5 sm:px-8">
          <ul className="mx-auto flex max-w-7xl gap-1 overflow-x-auto py-2 xl:justify-between">
            {LETTERS.map((letter) => (
              <li key={letter} className="shrink-0">
                {available.has(letter) ? (
                  <a
                    href={`#${letterAnchor(letter)}`}
                    aria-label={letter === '#' ? 'Numbers' : undefined}
                    className="focus-ring flex h-10 w-10 items-center justify-center rounded-control text-base font-semibold text-text-primary hover:bg-accent-subtle hover:text-accent"
                  >
                    {letter}
                  </a>
                ) : (
                  <span aria-hidden="true" className="flex h-10 w-10 items-center justify-center text-base text-text-muted">
                    {letter}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </nav>

        <div className="mx-auto max-w-7xl px-5 py-8 sm:px-8 lg:py-12">
          <p role="status" className="sr-only">
            {visible.length} {visible.length === 1 ? 'term' : 'terms'} shown
          </p>
          <div className="grid gap-8 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] xl:grid-cols-[15rem_minmax(0,22rem)_minmax(0,1fr)]">
            <div className="min-w-0 lg:col-span-2 xl:col-span-1">
              <div role="group" aria-label="Categories" className="flex gap-2 overflow-x-auto p-1 xl:sticky xl:top-40 xl:flex-col xl:gap-1">
                {categories.map((c) => (
                  <button
                    key={c.name}
                    type="button"
                    aria-pressed={category === c.slug}
                    onClick={() => setCategory(c.slug)}
                    className="focus-ring flex min-h-touch shrink-0 items-center justify-between gap-3 whitespace-nowrap rounded-full border border-border px-4 text-sm text-text-primary aria-pressed:border-accent aria-pressed:bg-accent-subtle aria-pressed:text-accent xl:whitespace-normal xl:rounded-control xl:border-transparent xl:px-3 xl:text-start"
                  >
                    {c.name}
                    <span className="text-text-muted">{c.count}</span>
                  </button>
                ))}
              </div>
            </div>

            {current ? (
              <>
                <div className="min-w-0">
                  {groups.map(([letter, terms]) => (
                    <div key={letter || 'results'} id={letter ? letterAnchor(letter) : undefined} className="scroll-mt-40">
                      {letter && <p aria-hidden="true" className="pt-4 font-display text-3xl text-text-primary">{letter === '#' ? '0–9' : letter}</p>}
                      <ul>
                        {terms.map((term) => {
                          const active = term.slug === current.slug;
                          return (
                            <li
                              key={term.slug}
                              id={term.slug}
                              className={`scroll-mt-40 border-b border-border ${active ? 'lg:rounded-control lg:border lg:border-accent lg:bg-bg-secondary' : ''}`}
                            >
                              <h2 className="text-base">
                                <a
                                  href={`#${term.slug}`}
                                  onClick={(e) => onRowClick(e, term.slug)}
                                  aria-current={active ? 'true' : undefined}
                                  className="focus-ring flex min-h-16 flex-col justify-center rounded-control px-3 py-2"
                                >
                                  <span className="break-words text-lg text-text-primary">{term.term}</span>
                                  <span className="font-sans text-xs text-text-muted">{getCategoryBySlug(term.category)?.name}</span>
                                </a>
                              </h2>
                              {/* Every definition stays in the DOM for search engines and screen readers. */}
                              <p className={active ? 'px-3 pb-3 text-base text-text-secondary lg:sr-only' : 'sr-only'}>{term.definition}</p>
                              {active && (
                                <div className="px-3 pb-4 lg:hidden">
                                  <TermActions term={term} />
                                </div>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  ))}
                </div>
                <div className="hidden min-w-0 lg:block">
                  <div className="sticky top-40 max-h-[calc(100vh-11rem)] overflow-y-auto">
                    <TermDetail
                      term={current}
                      related={relatedByCategory(SORTED, current)}
                      previous={visible[index - 1]}
                      next={visible[index + 1]}
                      onSelect={selectFromPanel}
                    />
                  </div>
                </div>
              </>
            ) : (
              <div className="rounded-surface border border-border bg-bg-secondary p-10 text-center lg:col-span-2">
                <p className="text-lg font-semibold text-text-primary">Nothing matches that search</p>
                <p className="mt-2 text-text-secondary">Try a shorter word, or look through every category.</p>
                <button type="button" onClick={reset} className="focus-ring mt-5 min-h-touch rounded-full border border-border px-5 text-sm text-text-primary hover:border-accent">
                  Show all terms
                </button>
              </div>
            )}
          </div>
        </div>

        <section className="px-5 py-16 sm:px-8">
          <div className="mx-auto max-w-5xl rounded-overlay border border-border bg-bg-secondary p-8 text-center sm:p-12">
            <h2 className="text-display-lg text-text-primary">Hear these terms at work</h2>
            <p className="mx-auto mt-4 max-w-2xl text-copy-lg text-text-secondary">
              Put Vireek on your phone line and see how calls are answered, qualified and followed up.
            </p>
            <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Link to="/login" className="focus-ring inline-flex min-h-12 items-center rounded-full bg-accent px-7 font-medium text-on-accent hover:bg-accent-hover">
                Start free trial
              </Link>
              <Link to="/blog" className="focus-ring inline-flex min-h-12 items-center rounded-full px-5 text-text-primary hover:text-accent">
                Read the blog
              </Link>
            </div>
          </div>
        </section>
        <DeepContent data={GLOSSARY_DEEP} idPrefix="glossary" />
      </main>
      <Footer />
      <CookieConsent />
    </>
  );
}
