// supabase/functions/_shared/competitor-watch/check.ts
//
// Decide what happened when one watched page was checked. Pure orchestration: the network pieces are injected
// (the edge function passes the real SSRF-safe, robots-aware fetchers from sarah-learn/safeFetch.ts), so every
// outcome can be tested without a network.
//
// Rules: public https pages only; robots.txt is honoured (fails closed); a page that comes back (almost) empty keeps
// the previous baseline instead of recording "everything was removed".

import {
  SafeFetchError,
  assertPublicHttpUrl,
  type FetchedPage,
  type RobotsRules,
} from '../sarah-learn/safeFetch.ts';
import {
  MIN_TEXT_CHARS,
  contentToLines,
  diffLines,
  joinLines,
  sha256Hex,
  splitStored,
  summarizeDiff,
  type LineDiff,
} from './diff.ts';

export const BOT_TOKEN = 'VireekCompetitorWatch';
// TODO(owner): the URL below must describe this bot (what it reads, how to opt out) before the first real run.
export const BOT_USER_AGENT = `${BOT_TOKEN}/1.0 (+https://vireek.com/bot; public pricing and changelog pages only)`;

export interface WatchState {
  source_url: string;
  content_hash: string | null;
  content_text: string | null;
}

export interface CheckDeps {
  /** Rules for the page's origin. Cache per origin in the caller. */
  getRobots(origin: URL): Promise<RobotsRules>;
  /** SSRF-safe fetch that re-checks robots for the final path. */
  fetchPage(url: string, robots: RobotsRules): Promise<FetchedPage>;
}

export type CheckOutcome =
  | { status: 'first_snapshot'; hash: string; text: string; summary: string; lineCount: number }
  | { status: 'changed'; hash: string; previousHash: string; text: string; diff: LineDiff; summary: string }
  | { status: 'unchanged'; hash: string }
  | { status: 'blocked_robots'; code: 'BLOCKED_ROBOTS' }
  | { status: 'failed'; code: string };

export async function checkSource(state: WatchState, deps: CheckDeps): Promise<CheckOutcome> {
  let url: URL;
  try {
    url = assertPublicHttpUrl(state.source_url);
    if (url.protocol !== 'https:') return { status: 'failed', code: 'INVALID_URL' };
  } catch (e) {
    return { status: 'failed', code: e instanceof SafeFetchError ? e.code : 'INVALID_URL' };
  }

  let page: FetchedPage;
  try {
    const robots = await deps.getRobots(url);
    page = await deps.fetchPage(url.toString(), robots);
  } catch (e) {
    if (e instanceof SafeFetchError) {
      return e.code === 'BLOCKED_ROBOTS' ? { status: 'blocked_robots', code: 'BLOCKED_ROBOTS' } : { status: 'failed', code: e.code };
    }
    return { status: 'failed', code: 'UNKNOWN' };
  }

  const lines = contentToLines(page.text, page.contentType);
  const text = joinLines(lines);
  if (text.length < MIN_TEXT_CHARS) return { status: 'failed', code: 'EMPTY_CONTENT' };

  const hash = await sha256Hex(text);
  if (!state.content_hash || state.content_text === null) {
    return { status: 'first_snapshot', hash, text, lineCount: lines.length, summary: `Baseline recorded: ${lines.length} lines of text.` };
  }
  if (state.content_hash === hash) return { status: 'unchanged', hash };

  const diff = diffLines(splitStored(state.content_text), text.split('\n'));
  // Hashes differ but no line differs (only the order or the capped tail moved): record it, honestly.
  const summary = diff.addedCount + diff.removedCount === 0 ? 'Content changed in order or layout only; no line was added or removed.' : summarizeDiff(diff);
  return { status: 'changed', hash, previousHash: state.content_hash, text, diff, summary };
}
