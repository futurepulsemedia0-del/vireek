/**
 * Company news. Add only announcements that have really happened (partners must have agreed).
 * Product launches are pulled from the product changelog, so they are not repeated here.
 */
import { CHANGELOG_RELEASES, releaseSlug } from '@/lib/changelog';

export interface NewsItem {
  /** e.g. 'September 6, 2026' */
  date: string;
  kind: 'Company' | 'Launch' | 'Partnership';
  title: string;
  body: string;
  href?: string;
}

export const ANNOUNCEMENTS: NewsItem[] = [];

export function allNews(announcements: NewsItem[] = ANNOUNCEMENTS): NewsItem[] {
  const launches = CHANGELOG_RELEASES.flatMap((r) =>
    r.entries
      .filter((e) => e.type === 'new' && !e.roles?.length)
      .map((e) => ({
        date: r.date,
        kind: 'Launch' as const,
        title: e.title,
        body: e.body,
        href: `/changelog#${releaseSlug(r.date)}`,
      })),
  );
  return [...announcements, ...launches].sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
}
