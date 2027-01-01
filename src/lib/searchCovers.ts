// src/lib/searchCovers.ts
// Cover pictures for /search. Pure: shared by the page, the Worker and the tests.
// Uploads live in the public R2 bucket under COVER_PREFIX:
//   search-covers/blog/<slug>.webp      -> exactly that page
//   search-covers/call-van-driver.webp  -> pages about "call" / "van" / "driver"
//   search-covers/general-1.webp        -> pages with no better match

export const COVER_PREFIX = 'search-covers/';
export const COVER_MANIFEST_PATH = '/search-covers.json';

const IMAGE = /^search-covers\/[a-z0-9][a-z0-9_\-./]*\.(?:webp|avif|jpe?g|png)$/i;
export const isCoverKey = (key: unknown): key is string =>
  typeof key === 'string' && key.length <= 200 && !key.includes('..') && IMAGE.test(key);

export function parseManifest(data: unknown): string[] {
  const keys = (data as { keys?: unknown } | null)?.keys;
  return Array.isArray(keys) ? keys.filter(isCoverKey) : [];
}

export function hashText(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Photos that already ship with the site: used until uploads exist, or when none fits. */
const BUNDLED: readonly [string, string][] = [
  ['home-stack/answering', 'call answer receptionist phone'],
  ['home-stack/booking', 'booking calendar appointment'],
  ['home-stack/emergency', 'hvac repair job technician'],
  ['home-stack/follow-up', 'follow reminder review customer'],
  ['home-stack/insights', 'report analytics invoice payment revenue accounting'],
  ['home-stack/integrations', 'integration setup import zapier'],
  ['spotlight/approve', 'approval estimate quote consent'],
  ['spotlight/book', 'schedule availability'],
  ['spotlight/call', 'voice recording transcript'],
  ['spotlight/disp', 'dispatch route travel'],
  ['spotlight/int', 'api webhook connect'],
  ['spotlight/night', 'night hours missed'],
  ['spotlight/photo', 'photo field mobile'],
  ['spotlight/secure', 'security privacy password login compliance'],
  ['spotlight/sms', 'sms text message chat email'],
  ['spotlight/urgent', 'urgent emergency plumbing escalation'],
];

const words = (text: string) => text.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2);
const stem = (w: string) => (w.length > 3 ? w.replace(/s$/, '') : w);

export interface CoverSubject {
  title: string;
  keywords: string;
  href: string;
}

export function pickCover(entry: CoverSubject, uploads: readonly string[]): { src: string; fallback: string } {
  const seed = hashText(`${entry.href}|${entry.title}`);
  const title = new Set(words(entry.title).map(stem));
  const body = new Set(words(entry.keywords).map(stem));
  const score = (tags: string) =>
    words(tags).map(stem).reduce((n, w) => n + (title.has(w) ? 3 : body.has(w) ? 1 : 0), 0);
  const best = <T,>(list: readonly T[], tags: (item: T) => string): T[] => {
    let top = 0;
    let out: T[] = [];
    for (const item of list) {
      const s = score(tags(item));
      if (s > top) [top, out] = [s, [item]];
      else if (s === top && s > 0) out.push(item);
    }
    return out;
  };
  const name = (key: string) => key.slice(COVER_PREFIX.length).replace(/\.[^.]+$/, '');

  const local = best(BUNDLED, (b) => b[1]);
  const pool = local.length ? local : BUNDLED;
  const fallback = `/images/${pool[seed % pool.length]![0]}.webp`;

  const page = entry.href.replace(/^\/+|\/+$/g, '').toLowerCase();
  const exact = uploads.find((k) => name(k).toLowerCase() === page);
  const flat = uploads.filter((k) => !name(k).includes('/'));
  let matches = exact ? [exact] : best(flat, name);
  if (!matches.length) matches = flat.filter((k) => name(k).toLowerCase().startsWith('general'));
  return { src: matches.length ? matches[seed % matches.length]! : fallback, fallback };
}
