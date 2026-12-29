// src/lib/goRoutes.ts
// Rules of go.vireek.com: short links from a fixed list. Nothing from the request chooses a destination.

export const GO_HOSTNAME = 'go.vireek.com';

const campaign = (path: string, slug: string) =>
  `https://vireek.com${path}?utm_source=go&utm_medium=shortlink&utm_campaign=${slug}`;

/** slug -> full destination. Every path is a public page listed in public/sitemap.xml. */
export const GO_LINKS: Readonly<Record<string, string>> = {
  home: campaign('/', 'home'),
  features: campaign('/features', 'features'),
  pricing: campaign('/pricing', 'pricing'),
  roi: campaign('/roi', 'roi'),
  integrations: campaign('/integrations', 'integrations'),
  enterprise: campaign('/enterprise', 'enterprise'),
  about: campaign('/about', 'about'),
};

const SLUG = /^[a-z0-9-]{1,64}$/;

/** https on vireek.com or one of its subdomains, never back to this host. */
export function isAllowedDestination(value: string): boolean {
  try {
    const u = new URL(value);
    const h = u.hostname;
    return (
      u.protocol === 'https:' && !u.username && !u.password && !u.port &&
      h !== GO_HOSTNAME && (h === 'vireek.com' || h.endsWith('.vireek.com'))
    );
  } catch {
    return false;
  }
}

/** Destination of "/slug", or null. The request query is dropped: campaign tags belong in the list. */
export function goDestination(pathname: string, links: Readonly<Record<string, string>>): string | null {
  const slug = pathname.slice(1);
  if (!SLUG.test(slug) || !Object.prototype.hasOwnProperty.call(links, slug)) return null;
  const to = links[slug];
  return isAllowedDestination(to) ? to : null;
}
