import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom';
import { LayoutGrid, List } from 'lucide-react';
import { Header } from '@/components/Header';
import { Footer } from '@/components/Footer';
import { EmptyState } from '@/components/EmptyState';
import { CookieConsent } from '@/components/CookieConsent';
import { Cover, MagazineCard, MagazineRow, Meta } from '@/components/blog/magazine/MagazineCards';
import { NewsletterSignup } from '@/components/blog/NewsletterSignup';
import { BLOG_POSTS, SITE_URL, categoryUrl, filterPosts, getCategoryBySlug, type BlogCategory } from '@/lib/blogContent';
import { BLOG_TOPICS, getTopic, topicOfCategory } from '@/lib/blogTopics';
import { blogIndexJsonLd, breadcrumbJsonLd, categoryJsonLd } from '@/lib/blogSeo';
import { useSEO } from '@/lib/seo';

const GRID_FIRST = 8;
const GRID_STEP = 4;
const LIST_STEP = 8;
const truncate = (s: string, max = 157) => (s.length <= max ? s : `${s.slice(0, max).replace(/\s+\S*$/, '')}…`);
const pill = (active: boolean) =>
  `focus-ring inline-flex min-h-11 items-center gap-1 rounded-full px-4 text-sm font-medium transition-colors ${active ? 'bg-text-primary text-bg-primary' : 'text-text-secondary hover:text-text-primary'}`;
const field = 'focus-ring min-h-11 rounded-full border border-border bg-bg-secondary px-4 text-sm text-text-primary';
const loadMore = `${field} px-8 font-semibold hover:bg-text-primary hover:text-bg-primary`;
const cardGrid = 'grid grid-cols-2 gap-x-5 gap-y-10 lg:grid-cols-4';

function Magazine({ category }: { category?: BlogCategory }) {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const tag = params.get('tag') ?? '';
  const oldest = params.get('sort') === 'oldest';
  const topic = category ? undefined : getTopic(params.get('topic'));
  const topicId = topic?.id;
  const page = Math.max(1, Math.floor(Number(params.get('page'))) || 1);
  const [gridCount, setGridCount] = useState(GRID_FIRST);
  const [view, setView] = useState<'list' | 'grid'>('list');

  const update = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== 'page') next.delete('page');
    setParams(next, { replace: true });
  };
  const scrollToList = () => document.getElementById('all')?.scrollIntoView?.();

  // Shared filter links land on the list, not on the stories above it.
  useEffect(() => {
    if (q || tag || topicId) scrollToList();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const scoped = BLOG_POSTS.filter((p) => (category ? p.category === category.slug : !topic || topicOfCategory(p.category)?.id === topic.id));
  const found = filterPosts({ q: q.trim(), tag }, scoped);
  const list = oldest ? [...found].reverse() : found;
  const items = list.slice(0, page * LIST_STEP);

  const lead = BLOG_POSTS.find((p) => p.featured) ?? BLOG_POSTS[0];
  const rest = BLOG_POSTS.filter((p) => p.slug !== lead?.slug);
  const side = rest.slice(0, 6);
  const latest = rest.slice(6);
  const activeTopic = category ? topicOfCategory(category.slug)?.id : topicId;

  const base = category ? `/blog/category/${category.slug}` : '/blog';
  const jsonLd = useMemo(
    () => [
      category ? categoryJsonLd({ ...category, icon: '' }, scoped) : blogIndexJsonLd(BLOG_POSTS),
      breadcrumbJsonLd([
        { name: 'Home', url: `${SITE_URL}/` },
        { name: 'Blog', url: `${SITE_URL}/blog` },
        ...(category ? [{ name: category.name, url: categoryUrl(category.slug) }] : []),
      ]),
    ],
    [category, scoped],
  );
  useSEO({
    title: category ? `${category.title} | Vireek Blog` : 'Blog & Resources — Vireek',
    description: category ? truncate(category.intro) : 'Practical guides on missed-call revenue, AI receptionists, call scripts, trade playbooks, dispatch and compliance for home service business owners.',
    canonical: `${SITE_URL}${base}${page > 1 && !q && !tag && !topicId ? `?page=${page}` : ''}`,
    jsonLd,
  });

  const tabs = (jump: boolean) => (
    <div role="group" aria-label={jump ? 'Blog topics' : 'Filter articles by topic'} className="flex flex-wrap gap-1">
      {[{ id: '', name: 'All' }, ...BLOG_TOPICS].map((t) => {
        const active = (activeTopic ?? '') === t.id;
        if (category) {
          return <Link key={t.id} to={t.id ? `/blog?topic=${t.id}` : '/blog'} className={pill(active)}>{t.name}</Link>;
        }
        return (
          <button key={t.id} type="button" aria-pressed={active} className={pill(active)} onClick={() => { update('topic', t.id); if (jump) scrollToList(); }}>
            {t.name}
          </button>
        );
      })}
    </div>
  );

  return (
    <>
      <Header />
      <main className="min-h-screen bg-bg-primary px-4 pb-24 pt-28 sm:px-8">
        <div className="mx-auto max-w-screen-2xl">
          <header>
            <h1 className="font-heading text-5xl font-semibold tracking-tight text-text-primary sm:text-7xl">{category ? category.title : 'Blog'}</h1>
            <p className="mt-3 max-w-xl font-serif text-lg leading-7 text-text-secondary">{category ? category.intro : 'Practical guides for home service business owners.'}</p>
            <div className="mb-6 mt-8">{tabs(true)}</div>
          </header>

          {!category && lead && (
            <>
              <section aria-label="Featured articles" className="grid gap-5 sm:grid-cols-[minmax(0,3.15fr)_minmax(0,1fr)]">
                <Link to={`/blog/${lead.slug}`} className="focus-ring group flex flex-col rounded-inset">
                  {/* The image stays pinned until the side column ends; the title follows it. */}
                  <div className="flex-1">
                    <Cover post={lead} priority className="aspect-[4/3] sm:sticky sm:top-24 sm:aspect-auto sm:h-[calc(100vh-7rem)]" />
                  </div>
                  <h2 className="mt-6 max-w-2xl font-heading text-3xl font-semibold leading-tight tracking-tight text-text-primary group-hover:underline lg:text-5xl">{lead.title}</h2>
                  <Meta post={lead} />
                </Link>
                <div className="grid grid-cols-2 gap-x-4 gap-y-10 sm:flex sm:flex-col">
                  {side.map((p) => <MagazineCard key={p.slug} post={p} />)}
                </div>
              </section>

              <section aria-labelledby="latest-h" className="pt-28">
                <h2 id="latest-h" className="mb-8 font-heading text-4xl font-semibold tracking-tight text-text-primary">Latest articles</h2>
                <div className={cardGrid}>{latest.slice(0, gridCount).map((p) => <MagazineCard key={p.slug} post={p} />)}</div>
                {gridCount < latest.length && (
                  <div className="mt-14 flex justify-center">
                    <button type="button" className={loadMore} onClick={() => setGridCount((n) => n + GRID_STEP)}>Load more</button>
                  </div>
                )}
              </section>
            </>
          )}

          <section id="all" aria-labelledby="all-h" className={`scroll-mt-24 ${category ? 'pt-6' : 'pt-36'}`}>
            <div className="flex flex-wrap items-baseline justify-between gap-4">
              <h2 id="all-h" className="font-heading text-4xl font-semibold tracking-tight text-text-primary sm:text-6xl">All articles</h2>
              <p role="status" className="text-sm text-text-secondary">{`Showing ${items.length} of ${list.length}${tag ? ` tagged “${tag}”` : ''}`}</p>
            </div>
            <div className="z-10 mt-5 flex flex-wrap items-center justify-between gap-3 border-b border-text-primary bg-bg-primary py-4 sm:sticky sm:top-20">
              {tabs(false)}
              <form role="search" onSubmit={(e) => e.preventDefault()} className="flex flex-wrap gap-2">
                <input type="search" aria-label="Search articles" placeholder="Search articles" value={q} onChange={(e) => update('q', e.target.value)} className={field} />
                <select aria-label="Sort articles" value={oldest ? 'oldest' : 'newest'} onChange={(e) => update('sort', e.target.value === 'oldest' ? 'oldest' : '')} className={field}>
                  <option value="newest">Newest first</option>
                  <option value="oldest">Oldest first</option>
                </select>
                <button type="button" aria-label="List view" aria-pressed={view === 'list'} className={pill(view === 'list')} onClick={() => setView('list')}><List className="h-4 w-4" aria-hidden="true" /></button>
                <button type="button" aria-label="Grid view" aria-pressed={view === 'grid'} className={pill(view === 'grid')} onClick={() => setView('grid')}><LayoutGrid className="h-4 w-4" aria-hidden="true" /></button>
              </form>
            </div>

            {items.length === 0 ? (
              <EmptyState title="No articles found" description="Try a different search term or remove a filter." variant="no-results" onClearFilters={() => setParams(new URLSearchParams(), { replace: true })} className="mt-6" />
            ) : view === 'grid' ? (
              <div className={`mt-8 ${cardGrid}`}>{items.map((p) => <MagazineCard key={p.slug} post={p} />)}</div>
            ) : (
              <ul>{items.map((p) => <MagazineRow key={p.slug} post={p} />)}</ul>
            )}
            {items.length < list.length && (
              <div className="mt-14 flex justify-center">
                <button type="button" className={loadMore} onClick={() => update('page', String(page + 1))}>Load more</button>
              </div>
            )}
          </section>

          <div className="mx-auto max-w-3xl pt-28">
            <NewsletterSignup source={category ? `hub:${category.slug}` : 'index'} />
          </div>
          <p className="mt-8 flex justify-center gap-4 text-sm text-text-secondary">
            <a href="/blog-rss.xml" className="focus-ring rounded-sm hover:text-accent">RSS</a>
            <a href="/blog-atom.xml" className="focus-ring rounded-sm hover:text-accent">Atom</a>
          </p>
        </div>
      </main>
      <Footer />
      <CookieConsent />
    </>
  );
}

/** /blog and /blog/category/:slug share one page; unknown categories fall back to /blog. */
export function BlogMagazinePage() {
  const { slug } = useParams<{ slug?: string }>();
  const category = slug ? getCategoryBySlug(slug) : undefined;
  if (slug && !category) return <Navigate to="/blog" replace />;
  return <Magazine key={category?.slug ?? 'all'} category={category} />;
}
