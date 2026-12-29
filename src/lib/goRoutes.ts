// src/lib/goRoutes.ts
// Rules of go.vireek.com: short links from a fixed list. Nothing from the request chooses a destination.

export const GO_HOSTNAME = 'go.vireek.com';

/** slug -> full destination. TODO(owner): real links. While empty, every link answers 404. */
export const GO_LINKS: Readonly<Record<string, string>> = {};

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
