/**
 * Decides whether the signed-in person may open a dashboard URL, using the SAME rules that hide menu rows.
 * This is a UI guard only: the database (RLS) and server functions must still enforce permissions.
 */
export interface GuardedItem {
  href: string;
}

const clean = (path: string) => {
  const p = path.split(/[?#]/)[0].toLowerCase();
  return p.length > 1 ? p.replace(/\/+$/, '') : p;
};

/**
 * Menu entries that own this path: the exact href, otherwise the longest parent href
 * (so /dashboard/accounting/xero follows /dashboard/accounting). "/dashboard" never acts as a parent.
 */
export function ownersOf<T extends GuardedItem>(pathname: string, items: readonly T[]): T[] {
  const path = clean(pathname);
  let best = '';
  for (const { href } of items) {
    const h = clean(href);
    const matches = path === h || (h !== '/dashboard' && path.startsWith(`${h}/`));
    if (matches && h.length > best.length) best = h;
  }
  return best ? items.filter((i) => clean(i.href) === best) : [];
}

/** Paths with no menu entry are left to their page. With several entries, passing any one is enough. */
export function canOpenPath<T extends GuardedItem>(
  pathname: string,
  items: readonly T[],
  isAllowed: (item: T) => boolean,
): boolean {
  const owners = ownersOf(pathname, items);
  return owners.length === 0 || owners.some(isAllowed);
}
