// src/lib/filesHost.ts
// files.vireek.com: Supabase Storage links served on the brand domain.
// Pure and dependency-free (browser, Cloudflare Worker and node --test). Routing lives in worker/files.ts.
// The signed-URL token signs the object path, not the hostname, so the path is mirrored 1:1 and
// only the origin changes. Supabase still verifies every token; RLS is never bypassed.

export const FILES_HOST = 'files.vireek.com';
export const FILES_ORIGIN = `https://${FILES_HOST}`;

/** Exact web origins that receive brand file links and may read them with fetch(). No wildcard. */
export const FILES_APP_ORIGINS: readonly string[] = [
  'https://vireek.com',
  'https://www.vireek.com',
  'https://app.vireek.com',
];

const APP_HOSTNAMES: ReadonlySet<string> = new Set(FILES_APP_ORIGINS.map((o) => new URL(o).hostname));
const OBJECT_PATH = /^\/storage\/v1\/object\/(sign|public)\/[A-Za-z0-9._-]+\/.+$/;
// Encoded slash, backslash or NUL could be decoded upstream into a different object or route.
const UNSAFE_PATH = /%2f|%5c|%00|\/\//i;

/** "sign" / "public" for a servable object path, otherwise null. Pass a pathname already normalised by URL. */
export function filesObjectKind(pathname: string): 'sign' | 'public' | null {
  if (UNSAFE_PATH.test(pathname)) return null;
  const match = OBJECT_PATH.exec(pathname);
  return match ? (match[1] as 'sign' | 'public') : null;
}

export interface FilesLinkContext {
  /** VITE_SUPABASE_URL: only links from this origin are moved. */
  readonly supabaseUrl: string | undefined;
  readonly enabled: boolean;
  /** window.location.hostname. Preview, localhost and native shells are never rewritten. */
  readonly hostname: string;
}

/** The same object on files.vireek.com, or the input unchanged. Signed links only unless "public" is asked for. */
export function toFilesUrl(url: string, ctx: FilesLinkContext, kind: 'sign' | 'public' = 'sign'): string {
  if (!ctx.enabled || !ctx.supabaseUrl || !APP_HOSTNAMES.has(ctx.hostname.toLowerCase())) return url;
  try {
    const source = new URL(url);
    if (source.origin !== new URL(ctx.supabaseUrl).origin) return url;
    // "public" is opt-in: some callers store public URLs in the database and those must not change.
    if (filesObjectKind(source.pathname) !== kind) return url;
    return `${FILES_ORIGIN}${source.pathname}${source.search}`;
  } catch {
    return url;
  }
}

type AnyFn = (...args: any[]) => Promise<any>;

/**
 * Wraps storage.from() once so every createSignedUrl(s) call returns brand links.
 * getPublicUrl, uploads, downloads and removes are untouched.
 */
export function installFilesLinks(storage: { from: (bucket: string) => any }, ctx: FilesLinkContext): void {
  if (!ctx.enabled) return;
  const from = storage.from.bind(storage);
  storage.from = (bucket: string) => {
    const api = from(bucket);
    const one: AnyFn = api.createSignedUrl.bind(api);
    const many: AnyFn = api.createSignedUrls.bind(api);
    api.createSignedUrl = async (...args: any[]) => {
      const result = await one(...args);
      if (!result.data?.signedUrl) return result;
      return { ...result, data: { ...result.data, signedUrl: toFilesUrl(result.data.signedUrl, ctx) } };
    };
    api.createSignedUrls = async (...args: any[]) => {
      const result = await many(...args);
      if (!result.data) return result;
      return {
        ...result,
        data: result.data.map((item: { signedUrl: string | null }) =>
          item.signedUrl ? { ...item, signedUrl: toFilesUrl(item.signedUrl, ctx) } : item,
        ),
      };
    };
    return api;
  };
}
