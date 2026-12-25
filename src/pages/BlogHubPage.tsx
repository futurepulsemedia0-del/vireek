import { useEffect, useMemo, useState } from 'react';
import { Navigate, Link, useParams, useSearchParams } from 'react-router-dom';
import { Header } from '@/components/Header';
import { Footer } from '@/components/Footer';
import { EmptyState } from '@/components/EmptyState';
import { CookieConsent } from '@/components/CookieConsent';
import { ArticleRow, ROW_GRID, StoryCard } from '@/components/blog/BlogHubCards';
import { NewsletterSignup } from '@/components/blog/NewsletterSignup';
import { BLOG_POSTS, SITE_URL, categoryUrl, filterPosts, getCategoryBySlug, paginate, type BlogCategory } from '@/lib/blogContent';
import { BLOG_TOPICS, getTopic, topicOfCategory } from '@/lib/blogTopics';
import { blogIndexJsonLd, breadcrumbJsonLd, categoryJsonLd } from '@/lib/blogSeo';
import { useSEO } from '@/lib/seo';

const PER_PAGE = 24;
const truncate = (s: string, max = 157) => (s.length <= max ? s : `${s.slice(0, max).replace(/\s+\S*$/, '')}…`);
const tab = (active: boolean) =>
  `focus-ring inline-flex min-h-11 items-center rounded-control px-4 text-sm font-medium transition-colors ${active ? 'bg-text-primary text-bg-primary' : 'text-text-secondary hover:bg-bg-secondary hover:text-text-primary'}`;
const field = 'focus-ring min-h-11 rounded-control border border-border bg-bg-primary px-2 text-[11px] text-text-primary md:h-6 md:min-h-0';

function Hub({ category }: { category?: BlogCategory }) {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const tag = params.get('tag') ?? '';
  const oldest = params.get('sort') === 'oldest';
  const topic = category ? topicOfCategory(category.slug) : getTopic(params.get('topic'));
  const [draft, setDraft] = useState(q);

  const update = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    next.delete('page');
    setParams(next, { replace: true });
  };

  useEffect(() => setDraft(q), [q]);
  useEffect(() => {
    if (draft.trim() === q.trim()) return;
    const timer = window.setTimeout(() => update('q', draft.trim()), 250);
    return () => window.clearTimeout(timer);
  });

  const scoped = useMemo(() => {
    if (category) return BLOG_POSTS.filter((p) => p.category === category.slug);
    if (!topic) return BLOG_POSTS;
    return BLOG_POSTS.filter((p) => topicOfCategory(p.category)?.id === topic.id);
  }, [category, topic]);
  const list = useMemo(() => {
    const found = filterPosts({ q, tag }, scoped);
    return oldest ? [...found].reverse() : found;
  }, [q, tag, scoped, oldest]);
  const { page } = paginate(list, Number(params.get('page')) || 1, PER_PAGE);
  const [more, setMore] = useState(0);
  useEffect(() => setMore(0), [q, tag, oldest, topic?.id]);
  const items = list.slice(0, (page + more) * PER_PAGE);

  // The editorial top section only appears on the unfiltered front page.
  const showStories = !category && !topic && !q && !tag && !oldest && page === 1;
  const lead = BLOG_POSTS.find((p) => p.featured) ?? BLOG_POSTS[0];
  const rest = BLOG_POSTS.filter((p) => p.slug !== lead?.slug);
  const sides = [rest.slice(0, 2), rest.slice(2, 4)];
  const latest = rest.slice(4, 10);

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
    canonical: `${SITE_URL}${base}${!q && !tag && !topic?.id && page > 1 ? `?page=${page}` : ''}`,
    jsonLd,
  });

  return (
    <>
      <Header />
      <main className="min-h-screen bg-bg-primary px-6 pb-24 pt-28">
        <div className="mx-auto max-w-6xl">
          <header className="flex flex-col gap-6 border-b border-border pb-8 md:flex-row md:items-end md:justify-between">
            <div>
              <h1 className="font-heading text-4xl font-semibold tracking-tight text-text-primary sm:text-5xl">{category ? category.title : 'Blog'}</h1>
              <p className="mt-3 max-w-xl text-base leading-7 text-text-secondary">{category ? category.intro : 'Practical guides for home service business owners.'}</p>
            </div>
            <nav aria-label="Blog topics" className="flex flex-wrap gap-1">
              <Link to="/blog" aria-current={!topic ? 'page' : undefined} className={tab(!topic)}>All</Link>
              {BLOG_TOPICS.map((t) => (
                <Link key={t.id} to={`/blog?topic=${t.id}`} aria-current={topic?.id === t.id ? 'page' : undefined} className={tab(topic?.id === t.id)}>{t.name}</Link>
              ))}
            </nav>
          </header>

          {showStories && lead && (
            <>
              <section aria-label="Featured articles" className="grid gap-8 pt-10 lg:grid-cols-4">
                <div className="lg:order-2 lg:col-span-2"><StoryCard post={lead} size="lead" /></div>
                {sides.map((column, i) => (
                  <div key={i} className={`flex flex-col gap-8 ${i === 0 ? 'lg:order-1' : 'lg:order-3'}`}>
                    {column.map((p) => <StoryCard key={p.slug} post={p} size="side" />)}
                  </div>
                ))}
              </section>
              {latest.length > 0 && (
                <section aria-labelledby="latest-h" className="pt-24">
                  <h2 id="latest-h" className="font-heading text-3xl font-semibold tracking-tight text-text-primary">Latest articles</h2>
                  <ul className="mt-8 grid gap-x-6 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
                    {latest.map((p) => <li key={p.slug}><StoryCard post={p} size="tile" /></li>)}
                  </ul>
                </section>
              )}
            </>
          )}

          <section aria-labelledby="all-h" className={`mx-[calc(50%_-_min(660px,50vw_-_1.5rem))] ${showStories ? 'pt-24' : 'pt-10'}`}>
            <h2 id="all-h" className="font-heading text-[40px] font-semibold leading-[48px] tracking-tight text-text-primary">{topic && !category ? topic.name : 'All articles'}</h2>
            <p role="status" aria-live="polite" className="mt-6 font-mono text-[10px] uppercase leading-4 tracking-wider text-text-secondary">
              {`${list.length} article${list.length === 1 ? '' : 's'}${tag ? ` tagged “${tag}”` : ''}`}
            </p>
            <form role="search" onSubmit={(e) => e.preventDefault()} className="mt-4 flex flex-wrap justify-end gap-2 border-t border-border pt-5">
              <select aria-label="Sort articles" value={oldest ? 'oldest' : 'newest'} onChange={(e) => update('sort', e.target.value === 'oldest' ? 'oldest' : '')} className={`${field} md:w-[104px]`}>
                <option value="newest">Newest first</option>
                <option value="oldest">Oldest first</option>
              </select>
              <input type="search" aria-label="Search articles" placeholder="Search articles" value={draft} onChange={(e) => setDraft(e.target.value)} className={`${field} w-full sm:w-40`} />
            </form>
            {items.length > 0 ? (
              <>
                <div aria-hidden="true" className={`mt-10 hidden border-b border-border pb-3 font-mono text-[10px] uppercase leading-4 tracking-wider text-text-secondary ${ROW_GRID}`}>
                  <span>Title</span><span>Description</span><span>Category</span><span>Date</span>
                </div>
                <ul className="mt-6 md:mt-0">{items.map((p) => <ArticleRow key={p.slug} post={p} />)}</ul>
              </>
            ) : (
              <EmptyState
                title="No articles found"
                description="Try a different search term or remove a filter."
                variant="no-results"
                onClearFilters={() => { setDraft(''); setParams(new URLSearchParams(), { replace: true }); }}
                className="mt-3"
              />
            )}
            {items.length < list.length && (
              <div className="mt-16 flex justify-center">
                <button type="button" onClick={() => setMore((m) => m + 1)} className={`${field} px-4`}>See more ↓</button>
              </div>
            )}
          </section>

          <div className="mx-auto max-w-3xl pt-24">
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
export function BlogHubPage() {
  const { slug } = useParams<{ slug?: string }>();
  const category = slug ? getCategoryBySlug(slug) : undefined;
  if (slug && !category) return <Navigate to="/blog" replace />;
  return <Hub key={category?.slug ?? 'all'} category={category} />;
}
