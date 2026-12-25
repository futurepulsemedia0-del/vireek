import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { ArrowRight, BookOpen, CalendarDays, FileText, Mail, MessageCircle, Phone, Search, ShieldCheck, X } from 'lucide-react';
import { Header } from '@/components/Header';
import { Footer } from '@/components/Footer';
import { CookieConsent } from '@/components/CookieConsent';
import { logHelpSearchMiss } from '@/lib/feedback/api';
import { HELP_ARTICLES, searchHelpArticles } from '@/lib/helpArticles';
import { HELP_CATEGORIES } from '@/lib/helpContent';
import { helpUrl } from '@/lib/helpUrl';
import { highlightParts, loadRecentSearches, pushRecent, saveRecentSearches } from '@/lib/helpCenter';
import { INDUSTRIES } from '@/lib/industries';
import { useSEO } from '@/lib/seo';
import { SARAH_PHONE } from '@/lib/site';

const EMAIL = 'ali@vireek.com';
const PHONE = '+1 (650) 910-6703';
const TOPICS = ['call forwarding', 'billing', 'invite', 'notifications', 'calendar', 'security'];
const RESOURCES = [
  { label: 'FAQ', text: 'Short answers before you sign up', href: '/faq', icon: BookOpen },
  { label: 'Security', text: 'How your data is protected', href: '/security', icon: ShieldCheck },
  { label: 'Book a demo', text: 'See Sarah handle a call', href: '/demo', icon: CalendarDays },
  { label: 'Contact', text: 'Send our team a message', href: '/contact', icon: MessageCircle },
];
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
      if (e.key !== '/' || t.matches('input, textarea, select') || t.isContentEditable) return;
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
      <main className="min-h-screen bg-bg-primary pt-24 text-text-primary">
        <section className="border-b border-border px-6 py-14 sm:py-20">
          <div className="mx-auto max-w-3xl text-center">
            <h1 className="text-balance font-display text-5xl tracking-tight sm:text-6xl">How can we help?</h1>
            <p className="mt-4 text-lg text-text-secondary">
              {count(HELP_ARTICLES.length)} on setup, calls, billing and more.
            </p>
            <div className="mt-8 flex items-center gap-3 rounded-2xl border border-border bg-bg-secondary px-5 shadow-card focus-within:border-accent focus-within:shadow-ring-accent-soft dark:shadow-card-dark">
              <Search aria-hidden className="h-5 w-5 shrink-0 text-accent" />
              <input
                ref={input}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') remember();
                  if (e.key === 'Escape') setQuery('');
                  moveFocus(e);
                }}
                aria-label="Search the Help Center"
                placeholder="Describe your issue…"
                className="w-full bg-transparent py-5 text-lg placeholder:text-text-placeholder focus:outline-none"
              />
              {query ? (
                <button type="button" aria-label="Clear search" onClick={() => setQuery('')} className="focus-ring rounded-lg p-2">
                  <X aria-hidden className="h-4 w-4" />
                </button>
              ) : (
                <kbd aria-hidden className="hidden rounded-md border border-border px-2 py-0.5 text-sm text-text-secondary sm:block">/</kbd>
              )}
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2 text-sm">
              <span className="text-text-secondary">{recent.length ? 'Recent' : 'Try searching'}</span>
              {chips.map((t) => (
                <button key={t} type="button" onClick={() => setQuery(t)} className="focus-ring min-h-9 rounded-full border border-border bg-bg-secondary px-3.5 hover:border-accent hover:text-accent">
                  {t}
                </button>
              ))}
              {recent.length > 0 && (
                <button type="button" onClick={clearRecent} className="focus-ring min-h-9 rounded-lg px-2 text-text-secondary underline">
                  Clear history
                </button>
              )}
            </div>
          </div>
        </section>

        {searching ? (
          <section className="mx-auto max-w-3xl px-6 py-12">
            <p role="status" className="mb-4 text-sm text-text-secondary">
              {count(results.length)} matching "{q}"
            </p>
            {results.length ? (
              <ul ref={resultsRef} onKeyDown={moveFocus} aria-label="Search results" className="divide-y divide-border rounded-2xl border border-border bg-bg-secondary">
                {results.map((a) => (
                  <li key={a.slug}>
                    <Link to={`/help/${a.slug}`} onClick={remember} className="focus-ring flex gap-4 p-5 hover:bg-bg-tertiary">
                      <FileText aria-hidden="true" className="mt-1 h-5 w-5 shrink-0 text-accent" />
                      <span>
                        <span className="block font-semibold"><Mark text={a.title} query={q} /></span>
                        <span className="mt-1 line-clamp-2 block text-sm text-text-secondary"><Mark text={a.excerpt} query={q} /></span>
                        <span className="mt-2 block text-xs text-text-secondary">{a.categoryName}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="rounded-2xl border border-border bg-bg-secondary p-10 text-center">
                <h2 className="text-xl font-semibold">No matching articles</h2>
                <p className="mt-2 text-text-secondary">
                  Try fewer words, <Link to="/contact" className="font-semibold text-accent underline">contact support</Link>, or{' '}
                  <a href={`mailto:${EMAIL}?subject=${encodeURIComponent(`Help: ${q}`)}`} className="font-semibold text-accent underline">
                    email us this question
                  </a>.
                </p>
              </div>
            )}
          </section>
        ) : (
          <>
            <section aria-label="Topics" className="mx-auto grid max-w-6xl gap-px px-6 pt-12 sm:grid-cols-2 lg:grid-cols-3">
              {BY_CATEGORY.map(({ id, name, description, icon: Icon, items }) => (
                <button key={id} type="button" onClick={() => jump(id)} className="focus-ring group flex gap-4 rounded-2xl p-5 text-start hover:bg-bg-secondary hover:shadow-card">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent/10 text-accent">
                    <Icon aria-hidden className="h-5 w-5" />
                  </span>
                  <span>
                    <span className="block font-semibold group-hover:text-accent">{name}</span>
                    <span className="mt-1 block text-sm leading-6 text-text-secondary">{description}</span>
                    <span className="mt-1 block text-xs text-text-secondary">{count(items.length)}</span>
                  </span>
                </button>
              ))}
            </section>

            <div className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] gap-10 px-6 py-16 lg:grid-cols-[15rem_minmax(0,1fr)]">
              <nav aria-label="Help Center categories" className="sticky top-20 z-10 -mx-6 flex overflow-x-auto bg-bg-primary px-6 py-2 lg:top-28 lg:mx-0 lg:block lg:self-start lg:overflow-visible lg:p-0">
                {BY_CATEGORY.map((c) => (
                  <button key={c.id} type="button" onClick={() => jump(c.id)} aria-current={active === c.id || undefined} className="focus-ring block min-h-11 shrink-0 whitespace-nowrap border-b-2 border-border px-4 py-2.5 text-start text-sm lg:w-full lg:whitespace-normal lg:border-b-0 lg:border-s-2 text-text-secondary hover:text-text-primary aria-[current]:border-accent aria-[current]:font-semibold aria-[current]:text-accent">
                    {c.name}
                  </button>
                ))}
              </nav>
              <div className="space-y-14">
                {BY_CATEGORY.map((c) => (
                  <section key={c.id} id={c.id} className="scroll-mt-28">
                    <h2 className="font-display text-3xl tracking-tight">{c.name}</h2>
                    <ul aria-label={`${c.name} articles`} className="mt-4 grid gap-x-8 border-t border-border md:grid-cols-2">
                      {c.items.map((a) => (
                        <li key={a.slug} className="border-b border-border">
                          <Link to={`/help/${a.slug}`} className="focus-ring flex min-h-14 items-center gap-3 py-3 text-[0.95rem] hover:text-accent">
                            <FileText aria-hidden="true" className="h-4 w-4 shrink-0 text-accent" />
                            {a.title}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
              </div>
            </div>
          </>
        )}

        <section className="border-t border-border px-6 py-14">
          <div className="mx-auto max-w-6xl">
            <h2 className="font-display text-3xl">Guides by trade</h2>
            <div className="mt-6 flex flex-wrap gap-2">
              {INDUSTRIES.map(({ slug, name, icon: Icon }) => (
                <Link key={slug} to={`/industries/${slug}`} className="focus-ring flex min-h-11 items-center gap-2 rounded-xl border border-border bg-bg-secondary px-4 text-sm hover:border-accent">
                  <Icon aria-hidden className="h-4 w-4 text-accent" /> {name}
                </Link>
              ))}
            </div>
            <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {RESOURCES.map(({ label, text, href, icon: Icon }) => (
                <Link key={href} to={href} className="focus-ring rounded-2xl border border-border bg-bg-secondary p-5 hover:border-accent">
                  <Icon aria-hidden className="h-5 w-5 text-accent" />
                  <span className="mt-4 block font-semibold">{label}</span>
                  <span className="mt-1 block text-sm text-text-secondary">{text}</span>
                </Link>
              ))}
            </div>
          </div>
        </section>

        <section className="px-6 pb-20">
          <div className="mx-auto flex max-w-6xl flex-col gap-6 rounded-3xl bg-text-primary p-8 text-bg-primary sm:p-12 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h2 className="font-display text-3xl">Still stuck? Talk to our team.</h2>
              <p className="mt-2 opacity-80">We typically reply within one business day.</p>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row">
              <Link to="/contact" className="focus-ring flex min-h-12 items-center justify-center gap-2 rounded-xl bg-bg-primary px-6 font-semibold text-text-primary">
                Contact support <ArrowRight aria-hidden className="h-4 w-4" />
              </Link>
              <a href={`mailto:${EMAIL}`} className="focus-ring flex min-h-12 items-center gap-2 px-3"><Mail aria-hidden className="h-4 w-4" />{EMAIL}</a>
              <a href={SARAH_PHONE} className="focus-ring flex min-h-12 items-center gap-2 px-3"><Phone aria-hidden className="h-4 w-4" />{PHONE}</a>
            </div>
          </div>
        </section>
      </main>
      <Footer />
      <CookieConsent />
    </>
  );
}
