/**
 * Feature registry for the Cmd+K palette.
 *
 * Why this exists: the palette used to rank a hand-written list of ~22 pages (`PAGES` in globalSearch.ts), while the
 * menu holds ~450 routes. Everything else was reachable only by clicking through the sidebar. This module turns the
 * menu itself into the searchable catalogue, so a page can never exist in the menu and be missing from search.
 *
 * Design rules:
 *  - Pure functions only (no React, no Supabase, no storage) so every rule is unit-testable.
 *  - It never decides who may see a page. The caller passes items that were ALREADY filtered by permissions,
 *    entitlements, feature flags and audience (see `useNavModel` in DashboardNav). Route access is still enforced by
 *    RouteAccessGuard / RLS; this is only discovery.
 *  - Search text is folded (case, accents, Arabic/Persian letter variants, digits, ZWNJ), so Persian users can type
 *    with an Arabic keyboard layout and still match.
 */

import { scoreCommand, type PagePermission, type PaletteCommand, type PermissionMap } from './globalSearch';
import { AREAS, areaFor } from './surface/navAreas';
import { isLab, normalizePath, pillarFor, plainLabel, searchTerms } from './surface/surface';

export interface RegistryNavItem {
  href: string;
  label: string;
}

/** A page ready to be ranked. `label` and `keywords` are already folded; `cmd` is what the palette renders. */
export interface PageIndexEntry {
  cmd: PaletteCommand;
  label: string;
  keywords: string;
  lab: boolean;
  key: string;
}

const COMBINING_MARKS = /[\u0300-\u036f]/g;
// Arabic harakat, dagger alef, tatweel and Quranic marks: never typed on purpose when searching.
const ARABIC_MARKS = /[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed\u0640]/g;

/**
 * Normalises text for matching only (never for display).
 * "Ca\u0301ll", "\u0643\u0627\u0631" and "\u06A9\u0627\u0631" fold to the same form as their plain counterparts.
 */
export function foldText(raw: string): string {
  return raw
    .normalize('NFKD')
    .toLowerCase()
    .replace(COMBINING_MARKS, '')
    .replace(ARABIC_MARKS, '')
    .replace(/[\u064a\u0649]/g, '\u06cc') // Arabic yeh / alef maqsura -> Persian yeh
    .replace(/\u0643/g, '\u06a9') // Arabic kaf -> Persian keheh
    .replace(/\u0629/g, '\u0647') // teh marbuta -> heh
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660)) // Arabic-Indic digits
    .replace(/[\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) - 0x06f0)) // Persian digits
    .replace(/[\u200c\u200d\u200e\u200f]/g, '') // ZWNJ / ZWJ / direction marks
    .replace(/\s+/g, ' ')
    .trim();
}

/** "/dashboard/call-queue" -> "call queue": lets a search for "queue" hit pages whose label was renamed. */
function hrefWords(href: string): string {
  return normalizePath(href)
    .replace(/^\/dashboard\/?/, '')
    .replace(/[/_-]+/g, ' ')
    .trim();
}

const AREA_LABEL = new Map(AREAS.map((a) => [a.id as string, a.label]));

function indexOne(cmd: PaletteCommand, extraKeywords: string): PageIndexEntry {
  const key = normalizePath(cmd.href);
  // Only language-independent facts are derived here (route words, pillar). Area names come from the ENGLISH nav
  // label in buildPageCommands, because `cmd.label` may already be translated and would be mis-grouped.
  const keywords = [cmd.keywords ?? '', extraKeywords, pillarFor(cmd.href) ?? '', hrefWords(cmd.href)].join(' ');
  return { cmd, label: foldText(cmd.label), keywords: foldText(keywords), lab: isLab(cmd.href), key };
}

/**
 * Turns menu items into palette page commands. Skips Overview and duplicate routes.
 * `displayName` should return the already-translated label; it defaults to the plain-language English label.
 */
export function buildPageCommands(
  items: readonly RegistryNavItem[],
  displayName: (item: RegistryNavItem) => string = (i) => plainLabel(i.href, i.label),
): PaletteCommand[] {
  const seen = new Set<string>();
  const out: PaletteCommand[] = [];
  for (const item of items) {
    const key = normalizePath(item.href);
    if (key === '/dashboard' || seen.has(key)) continue;
    seen.add(key);
    out.push({
      id: `page:nav:${key}`,
      kind: 'page',
      label: displayName(item),
      href: item.href,
      // Original label + plain-language label + synonyms from surface.manifest.json keep renamed pages findable;
      // the area name ("money", "schedule", ...) lets "money" surface Invoicing, Payments and friends.
      keywords: `${item.label} ${plainLabel(item.href, item.label)} ${searchTerms(item.href)} ${AREA_LABEL.get(areaFor(item.href, item.label)) ?? ''}`,
    });
  }
  return out;
}

/**
 * Merges the curated pages (they carry shortcut hints and a deliberate order) with the menu-derived ones.
 * The curated entry wins for label, shortcut, permission and position; the keywords of both are combined.
 */
export function buildPageIndex(curated: readonly PaletteCommand[], fromMenu: readonly PaletteCommand[]): PageIndexEntry[] {
  const menuByKey = new Map(fromMenu.map((c) => [normalizePath(c.href), c] as const));
  const entries: PageIndexEntry[] = [];
  const used = new Set<string>();
  for (const c of curated) {
    const key = normalizePath(c.href);
    if (used.has(key)) continue;
    used.add(key);
    entries.push(indexOne(c, menuByKey.get(key)?.keywords ?? ''));
  }
  for (const c of fromMenu) {
    const key = normalizePath(c.href);
    if (used.has(key)) continue;
    used.add(key);
    entries.push(indexOne(c, ''));
  }
  return entries;
}

export interface RankOptions {
  limit?: number;
  /** Normalised hrefs, most-used first (see navFrequent.topFrequent). Only ever used to break ties. */
  frequent?: readonly string[];
}

/**
 * Ranks pages for a query. Scoring is `scoreCommand` (exact > prefix > word > substring > keyword > typo > subsequence),
 * so behaviour matches the rest of the palette. Ties go to: pages you open often, then regular pages before Labs,
 * then the order of the index. An empty query returns the head of the index (the curated pages).
 */
export function rankPages(
  query: string,
  index: readonly PageIndexEntry[],
  permissions: PermissionMap,
  { limit = 6, frequent = [] }: RankOptions = {},
): PaletteCommand[] {
  const q = foldText(query);
  const rank = new Map(frequent.map((h, i) => [normalizePath(h), i] as const));
  const allowed = (p?: PagePermission) => !p || permissions[p] === true;
  return index
    .map((e, order) => ({ e, order, s: allowed(e.cmd.permission) ? scoreCommand(q, { label: e.label, keywords: e.keywords }) : 0 }))
    .filter((x) => x.s > 0)
    .sort(
      (a, b) =>
        b.s - a.s ||
        (rank.get(a.e.key) ?? 99) - (rank.get(b.e.key) ?? 99) ||
        Number(a.e.lab) - Number(b.e.lab) ||
        a.order - b.order,
    )
    .slice(0, Math.max(0, limit))
    .map((x) => x.e.cmd);
}
