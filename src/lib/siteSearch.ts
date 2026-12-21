/** Public site search: docs, help, blog and integrations in one ranked list. */
import { BLOG_POSTS } from '@/lib/blogContent';
import { HELP_ARTICLES } from '@/lib/helpArticles';
import { INTEGRATIONS } from '@/lib/integrations';
import { buildDocsIndex, searchDocs } from '@/lib/docsIndex';

export interface SiteEntry {
  title: string;
  keywords: string;
  href: string;
  type: 'Docs' | 'Help' | 'Blog' | 'Integrations';
}

export function buildSiteIndex(): SiteEntry[] {
  return [
    ...buildDocsIndex()
      .filter((d) => !d.href.startsWith('/dashboard'))
      .map((d) => ({ title: d.title, keywords: d.keywords, href: d.href, type: 'Docs' as const })),
    ...HELP_ARTICLES.map((a) => ({
      title: a.title,
      keywords: `${a.excerpt} ${a.categoryName}`,
      href: `/help/${a.slug}`,
      type: 'Help' as const,
    })),
    ...BLOG_POSTS.map((p) => ({
      title: p.title,
      keywords: `${p.excerpt} ${p.tags.join(' ')}`,
      href: `/blog/${p.slug}`,
      type: 'Blog' as const,
    })),
    ...INTEGRATIONS.map((i) => ({
      title: i.name,
      keywords: `${i.category} ${i.tagline}`,
      href: `/integrations/${i.slug}`,
      type: 'Integrations' as const,
    })),
  ];
}

export const searchSite = (index: readonly SiteEntry[], query: string) =>
  searchDocs(index, query.slice(0, 100), 30);
