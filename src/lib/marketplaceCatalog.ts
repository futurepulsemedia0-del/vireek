import type { MarketplaceListing } from '@/lib/marketplace';

export type SortOrder = 'recommended' | 'az';
export const ALL = 'All';

const FEATURED = ['jobber', 'servicetitan', 'netsuite', 'google-calendar', 'quickbooks', 'hubspot'];
const rank = (slug: string) => {
  const i = FEATURED.indexOf(slug);
  return i === -1 ? FEATURED.length : i;
};

export function selectListings(
  listings: readonly MarketplaceListing[],
  { category, query, sort }: { category: string; query: string; sort: SortOrder },
): MarketplaceListing[] {
  const q = query.trim().toLowerCase();
  return listings
    .filter((l) => category === ALL || l.category === category)
    .filter((l) => !q || `${l.name} ${l.category} ${l.tagline}`.toLowerCase().includes(q))
    .sort((a, b) =>
      sort === 'az' ? a.name.localeCompare(b.name) : rank(a.slug) - rank(b.slug),
    );
}

export function countByCategory(listings: readonly MarketplaceListing[]): [string, number][] {
  const counts = new Map<string, number>();
  for (const l of listings) counts.set(l.category, (counts.get(l.category) ?? 0) + 1);
  return [[ALL, listings.length], ...counts];
}
