import { describe, expect, it, vi } from 'vitest';
import { SafeFetchError, fetchWithRobots, loadRobots, parseRobots, type FetchedPage, type RobotsRules } from '../sarah-learn/safeFetch';
import { BOT_TOKEN, BOT_USER_AGENT, checkSource, type CheckDeps, type WatchState } from './check';
import { joinLines, htmlToLines, sha256Hex } from './diff';

const PAGE_V1 = '<h1>Pricing</h1><p>Starter $19 per month</p><p>Pro $49 per month</p><p>Enterprise: contact sales</p>';
const PAGE_V2 = '<h1>Pricing</h1><p>Starter $19 per month</p><p>Pro $59 per month</p><p>Enterprise: contact sales</p>';
const page = (text: string, contentType = 'text/html'): FetchedPage => ({ finalUrl: 'https://rival.example/pricing', status: 200, contentType, text });
const allowAll: RobotsRules = { rules: [] };
const deps = (p: FetchedPage | Error, robots: RobotsRules = allowAll): CheckDeps => ({
  getRobots: async () => robots,
  fetchPage: async () => { if (p instanceof Error) throw p; return p; },
});
const baseline = async (html: string): Promise<WatchState> => {
  const text = joinLines(htmlToLines(html));
  return { source_url: 'https://rival.example/pricing', content_text: text, content_hash: await sha256Hex(text) };
};
const empty: WatchState = { source_url: 'https://rival.example/pricing', content_text: null, content_hash: null };

describe('checkSource', () => {
  it('records a first snapshot without a diff', async () => {
    const r = await checkSource(empty, deps(page(PAGE_V1)));
    expect(r.status).toBe('first_snapshot');
    if (r.status === 'first_snapshot') {
      expect(r.hash).toMatch(/^[0-9a-f]{64}$/);
      expect(r.summary).toMatch(/Baseline recorded/);
    }
  });
  it('is unchanged when the visible text is identical, even if markup differs', async () => {
    const state = await baseline(PAGE_V1);
    const r = await checkSource(state, deps(page(PAGE_V1.replace('<p>', '<p class="a1">'))));
    expect(r.status).toBe('unchanged');
  });
  it('detects a price change and describes it', async () => {
    const state = await baseline(PAGE_V1);
    const r = await checkSource(state, deps(page(PAGE_V2)));
    expect(r.status).toBe('changed');
    if (r.status === 'changed') {
      expect(r.previousHash).toBe(state.content_hash);
      expect(r.diff.added).toEqual(['Pro $59 per month']);
      expect(r.diff.removed).toEqual(['Pro $49 per month']);
      expect(r.summary).toContain('Pro $59 per month');
    }
  });
  it('does not fetch pages robots.txt disallows', async () => {
    const fetchPage = vi.fn();
    const robots = parseRobots('User-agent: *\nDisallow: /pricing', BOT_TOKEN);
    const r = await checkSource(empty, { getRobots: async () => robots, fetchPage: (u, rb) => fetchWithRobots(u, rb, { fetchImpl: fetchPage as unknown as typeof fetch }) });
    expect(r).toEqual({ status: 'blocked_robots', code: 'BLOCKED_ROBOTS' });
    expect(fetchPage).not.toHaveBeenCalled();
  });
  it('keeps the baseline when the page comes back empty (client-rendered shell)', async () => {
    const r = await checkSource(await baseline(PAGE_V1), deps(page('<div id="root"></div><script>app()</script>')));
    expect(r).toEqual({ status: 'failed', code: 'EMPTY_CONTENT' });
  });
  it.each([
    ['SSRF block', new SafeFetchError('BLOCKED_HOST', 'x'), 'BLOCKED_HOST'],
    ['timeout', new SafeFetchError('TIMEOUT', 'x'), 'TIMEOUT'],
    ['http error', new SafeFetchError('HTTP_ERROR', 'x'), 'HTTP_ERROR'],
    ['unexpected', new Error('boom'), 'UNKNOWN'],
  ])('maps a %s to a failed outcome', async (_n, err, code) => {
    expect(await checkSource(empty, deps(err))).toEqual({ status: 'failed', code });
  });
  it.each(['http://rival.example/pricing', 'https://127.0.0.1/pricing', 'https://user:pw@rival.example/', 'ftp://rival.example/', 'not a url'])(
    'rejects %s before any fetch',
    async (u) => {
      const fetchPage = vi.fn();
      const r = await checkSource({ ...empty, source_url: u }, { getRobots: async () => allowAll, fetchPage });
      expect(r.status).toBe('failed');
      expect(fetchPage).not.toHaveBeenCalled();
    },
  );
  it('reads JSON changelogs as lines', async () => {
    const json = JSON.stringify({ releases: [{ v: '1.2', note: 'Added webhooks to the public API' }] }, null, 1);
    const r = await checkSource(empty, deps(page(json, 'application/json')));
    expect(r.status).toBe('first_snapshot');
  });
});

describe('bot identity in robots handling', () => {
  it('uses the watcher token, not the Sarah token, when matching robots.txt groups', async () => {
    const robotsTxt = 'User-agent: VireekSarahBot\nDisallow: /\n\nUser-agent: VireekCompetitorWatch\nAllow: /\n';
    const fetchImpl = (async () => new Response(robotsTxt, { status: 200 })) as unknown as typeof fetch;
    const mine = await loadRobots(new URL('https://rival.example/'), { fetchImpl, userAgent: BOT_USER_AGENT, uaToken: BOT_TOKEN });
    const sarah = await loadRobots(new URL('https://rival.example/'), { fetchImpl });
    expect(mine.rules.some((r) => r.pattern === '/' && !r.allow)).toBe(false);
    expect(sarah.rules.some((r) => r.pattern === '/' && !r.allow)).toBe(true);
  });
  it('fails closed when robots.txt cannot be read', async () => {
    const fetchImpl = (async () => new Response('x', { status: 503 })) as unknown as typeof fetch;
    const robots = await loadRobots(new URL('https://rival.example/'), { fetchImpl, uaToken: BOT_TOKEN });
    const r = await checkSource(empty, { getRobots: async () => robots, fetchPage: (u, rb) => fetchWithRobots(u, rb, { fetchImpl }) });
    expect(r.status).toBe('blocked_robots');
  });
});
