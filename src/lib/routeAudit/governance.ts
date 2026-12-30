export interface LabsEntry { slug: string; path: string; owner: string; added: string; expires: string }
export interface Deprecation { from: string; to: string }

/** Add entries only for real decisions; the tests enforce the policy on them. */
export const LABS: LabsEntry[] = [];
export const DEPRECATIONS: Deprecation[] = [];

/** 90 days plus a single 30-day extension. */
export function labsProblem(e: LabsEntry, now = new Date()): string | null {
  const added = Date.parse(e.added), expires = Date.parse(e.expires);
  if (!e.owner.trim()) return 'no owner';
  if (Number.isNaN(added) || Number.isNaN(expires)) return 'bad date';
  if (expires - added > 120 * 86_400_000) return 'window over 120 days';
  return expires < now.getTime() ? 'expired' : null;
}

/** Target URL for a deprecated path, keeping query and hash. */
export function redirectFor(pathname: string, search: string, hash: string, list = DEPRECATIONS): string | null {
  const hit = list.find((d) => d.from === pathname);
  return hit && hit.to !== pathname ? `${hit.to}${search}${hash}` : null;
}

/** Strips identifiers so no record ids or tokens are stored. */
export const normalizePath = (pathname: string) =>
  pathname.replace(/\/+$/, '').split('/').map((s) => (/^\d+$|^[0-9a-f-]{32,}$|[^A-Za-z0-9_-]|^(?=.*\d).{16,}$/i.test(s) ? ':id' : s)).join('/');
