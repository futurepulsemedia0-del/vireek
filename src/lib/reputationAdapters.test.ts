import { describe, expect, it } from 'vitest';

import {
  BIRDEYE,
  PODIUM,
  cleanOriginSite,
  fetchBirdeyeReviews,
  fetchPodiumReviews,
  guarded,
  listPodiumLocations,
  lookupBirdeyeBusiness,
  normalizeBirdeyeApiKey,
  normalizeBirdeyeBusinessId,
  normalizeBirdeyeReview,
  normalizePodiumReview,
  podiumAuthUrl,
  podiumTokenBody,
  toIso,
  toStars,
} from '../../supabase/functions/_shared/reputation/adapters';
import { PLATFORMS, PLATFORM_LABEL, PROVIDER_CAPS, computeTrends } from '../../supabase/functions/_shared/reputation/engine';

// All provider payloads below are HAND-WRITTEN FIXTURES shaped like the documented responses.
// They prove our parsing/pagination/redaction logic. They do NOT prove Podium or Birdeye behave this way.

const KEY = 'bd_secret_KEY-123456';
type Call = { url: string; init?: RequestInit };

function fakeHttp(pages: unknown[]) {
  const calls: Call[] = [];
  const http = async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    return pages[Math.min(calls.length - 1, pages.length - 1)];
  };
  return { http, calls };
}

describe('platform registry', () => {
  it('knows podium and birdeye everywhere a Record<Platform, …> exists', () => {
    for (const p of ['podium', 'birdeye'] as const) {
      expect(PLATFORMS).toContain(p);
      expect(PLATFORM_LABEL[p].length).toBeGreaterThan(0);
      expect(PROVIDER_CAPS[p].sync).toBe(true);
      expect(PROVIDER_CAPS[p].reply).toBe(false); // import-only: never claim a reply was posted
    }
    expect(PROVIDER_CAPS.podium.oauth).toBe(true);
    expect(PROVIDER_CAPS.birdeye.oauth).toBe(false);
  });

  it('computeTrends counts the new platforms instead of dropping them', () => {
    const now = new Date('2027-04-15T12:00:00Z');
    const t = computeTrends(
      [
        { platform: 'podium', rating: 5, reviewed_at: '2027-04-10T00:00:00Z', status: 'new' },
        { platform: 'birdeye', rating: 3, reviewed_at: '2027-04-11T00:00:00Z', status: 'new' },
      ],
      now,
    );
    expect(t.byPlatform.podium.count).toBe(1);
    expect(t.byPlatform.birdeye.average).toBe(3);
  });
});

describe('helpers', () => {
  it('toIso handles ISO, RFC text, epoch seconds and ms, and rejects junk', () => {
    expect(toIso('2027-03-01T10:00:00Z')).toBe('2027-03-01T10:00:00.000Z');
    expect(toIso(1_800_000_000)).toBe(new Date(1_800_000_000_000).toISOString());
    expect(toIso(1_800_000_000_000)).toBe(new Date(1_800_000_000_000).toISOString());
    expect(toIso('not a date')).toBeNull();
    expect(toIso(null)).toBeNull();
    expect(toIso('1970-01-02')).toBeNull(); // implausible year => treated as malformed
  });

  it('toStars only accepts 1-5', () => {
    expect(toStars(5)).toBe(5);
    expect(toStars('4')).toBe(4);
    expect(toStars(4.4)).toBe(4);
    expect(toStars(0)).toBeNull();
    expect(toStars(6)).toBeNull();
    expect(toStars('x')).toBeNull();
  });

  it('cleanOriginSite strips anything unexpected', () => {
    expect(cleanOriginSite('Google')).toBe('google');
    expect(cleanOriginSite('<script>x</script>')).toBe('scriptxscript');
    expect(cleanOriginSite('')).toBeNull();
    expect(cleanOriginSite(12)).toBeNull();
  });
});

describe('normalizePodiumReview', () => {
  const good = {
    uid: 'rev-1',
    rating: 5,
    body: 'Fast and clean.',
    reviewer: { name: 'Dana' },
    publishedAt: '2027-03-01T10:00:00Z',
    siteName: 'Google',
    url: 'https://www.google.com/maps/reviews/abc',
  };

  it('maps a well-formed review', () => {
    const n = normalizePodiumReview(good)!;
    expect(n.platform).toBe('podium');
    expect(n.external_id).toBe('rev-1');
    expect(n.rating).toBe(5);
    expect(n.reviewer_name).toBe('Dana');
    expect(n.origin_site).toBe('google');
    expect(n.review_url).toBe('https://www.google.com/maps/reviews/abc');
    expect(n.existing_reply).toBeNull();
  });

  it('captures an existing owner reply so we never ask to reply twice', () => {
    const n = normalizePodiumReview({ ...good, response: { body: 'Thanks Dana!', publishedAt: '2027-03-02T09:00:00Z' } })!;
    expect(n.existing_reply).toEqual({ text: 'Thanks Dana!', at: '2027-03-02T09:00:00.000Z' });
  });

  it('drops malformed rows instead of guessing', () => {
    expect(normalizePodiumReview({ ...good, uid: '' })).toBeNull();
    expect(normalizePodiumReview({ ...good, rating: 0 })).toBeNull();
    expect(normalizePodiumReview({ ...good, publishedAt: 'soon' })).toBeNull();
    expect(normalizePodiumReview(null)).toBeNull();
    expect(normalizePodiumReview('x')).toBeNull();
  });

  it('refuses unsafe review links and strips control characters', () => {
    const n = normalizePodiumReview({ ...good, url: 'javascript:alert(1)', body: 'ok\u0000\u0007 fine', reviewer: { name: '\u0001Eve' } })!;
    expect(n.review_url).toBeNull();
    expect(n.body).toBe('ok fine');
    expect(n.reviewer_name).toBe('Eve');
  });

  it('defaults a missing reviewer to Anonymous', () => {
    expect(normalizePodiumReview({ ...good, reviewer: undefined })!.reviewer_name).toBe('Anonymous');
  });
});

describe('Podium fetching', () => {
  it('follows the cursor, sends a bearer token, and skips bad rows', async () => {
    const row = (id: string) => ({ uid: id, rating: 4, publishedAt: '2027-03-01T10:00:00Z' });
    const { http, calls } = fakeHttp([
      { data: [row('a'), { uid: 'bad', rating: 9 }], metadata: { nextCursor: 'c 2' } },
      { data: [row('b')], metadata: {} },
    ]);
    const out = await fetchPodiumReviews(http, 'tok', 'loc/1');
    expect(out.map((r) => r.external_id)).toEqual(['a', 'b']);
    expect(calls).toHaveLength(2);
    expect(calls[0].url).toContain(`${PODIUM.apiBase}/reviews?locationUid=loc%2F1`);
    expect(calls[1].url).toContain('cursor=c%202');
    expect((calls[0].init?.headers as Record<string, string>).Authorization).toBe('Bearer tok');
  });

  it('caps pagination so a misbehaving provider cannot loop forever', async () => {
    const { http, calls } = fakeHttp([{ data: [], metadata: { nextCursor: 'again' } }]);
    await fetchPodiumReviews(http, 'tok', 'loc', 3);
    expect(calls).toHaveLength(3);
  });

  it('lists locations and ignores rows without an id', async () => {
    const { http } = fakeHttp([{ data: [{ uid: 'L1', name: 'Austin' }, { name: 'no id' }, { id: 'L2' }] }]);
    expect(await listPodiumLocations(http, 'tok')).toEqual([{ id: 'L1', name: 'Austin' }, { id: 'L2', name: 'L2' }]);
  });

  it('builds the OAuth URL and token bodies', () => {
    const u = new URL(podiumAuthUrl({ clientId: 'cid', redirectUri: 'https://x.test/cb', state: 's~1', scopes: 'a b' }));
    expect(u.searchParams.get('client_id')).toBe('cid');
    expect(u.searchParams.get('state')).toBe('s~1');
    expect(u.searchParams.get('scope')).toBe('a b');
    expect(podiumTokenBody('cid', 'sec', { code: 'c', redirectUri: 'r' }).get('grant_type')).toBe('authorization_code');
    const refresh = podiumTokenBody('cid', 'sec', { refreshToken: 'rt' });
    expect(refresh.get('grant_type')).toBe('refresh_token');
    expect(refresh.get('refresh_token')).toBe('rt');
  });
});

describe('Birdeye', () => {
  const good = {
    reviewId: 77,
    rating: 4,
    comments: 'Great tech',
    reviewer: { firstName: 'Sam', lastName: 'Lee' },
    reviewDate: '2027-03-05T08:00:00Z',
    sourceType: 'Facebook',
    uniqueReviewUrl: 'https://birdeye.com/r/xyz',
  };

  it('maps a well-formed review (numeric id, split name)', () => {
    const n = normalizeBirdeyeReview(good)!;
    expect(n.platform).toBe('birdeye');
    expect(n.external_id).toBe('77');
    expect(n.reviewer_name).toBe('Sam Lee');
    expect(n.origin_site).toBe('facebook');
    expect(n.body).toBe('Great tech');
    expect(n.review_url).toBe('https://birdeye.com/r/xyz');
  });

  it('drops malformed rows', () => {
    expect(normalizeBirdeyeReview({ ...good, reviewId: undefined })).toBeNull();
    expect(normalizeBirdeyeReview({ ...good, rating: 'n/a' })).toBeNull();
    expect(normalizeBirdeyeReview({ ...good, reviewDate: '' })).toBeNull();
  });

  it('validates ids and keys by shape only', () => {
    expect(normalizeBirdeyeBusinessId(' 123456789 ')).toBe('123456789');
    expect(normalizeBirdeyeBusinessId('12; DROP')).toBeNull();
    expect(normalizeBirdeyeBusinessId('../1234')).toBeNull();
    expect(normalizeBirdeyeApiKey(KEY)).toBe(KEY);
    expect(normalizeBirdeyeApiKey('short')).toBeNull();
    expect(normalizeBirdeyeApiKey('has space in key')).toBeNull();
  });

  it('POSTs with the key and paginates until a short page', async () => {
    const full = Array.from({ length: BIRDEYE.pageSize }, (_, i) => ({ ...good, reviewId: i + 1 }));
    const { http, calls } = fakeHttp([{ reviews: full }, { reviews: [{ ...good, reviewId: 999 }] }]);
    const out = await fetchBirdeyeReviews(http, KEY, '123456789');
    expect(out).toHaveLength(BIRDEYE.pageSize + 1);
    expect(calls).toHaveLength(2);
    expect(calls[0].init?.method).toBe('POST');
    expect(calls[1].url).toContain(`sindex=${BIRDEYE.pageSize}`);
    expect(calls[0].url).toContain('/review/businessId/123456789');
  });

  it('accepts a bare-array response', async () => {
    const { http } = fakeHttp([[good]]);
    expect(await fetchBirdeyeReviews(http, KEY, '123456789')).toHaveLength(1);
  });

  it('lookup rejects an unrecognised response', async () => {
    const { http } = fakeHttp([{}]);
    await expect(lookupBirdeyeBusiness(http, KEY, '123456789')).rejects.toThrow('not found');
    const ok = fakeHttp([{ businessId: 1, name: 'Acme HVAC' }]);
    expect(await lookupBirdeyeBusiness(ok.http, KEY, '123456789')).toEqual({ id: '123456789', name: 'Acme HVAC' });
  });
});

describe('credential redaction (security)', () => {
  it('never lets the API key reach an error message, raw or URL-encoded', async () => {
    const failing = async (url: string) => {
      throw new Error(`error sending request for url (${url})`);
    };
    for (const run of [
      () => fetchBirdeyeReviews(failing, KEY, '123456789'),
      () => lookupBirdeyeBusiness(failing, KEY, '123456789'),
    ]) {
      let message = '';
      try {
        await run();
      } catch (e) {
        message = (e as Error).message;
      }
      expect(message.length).toBeGreaterThan(0);
      expect(message).not.toContain(KEY);
      expect(message).not.toContain(encodeURIComponent(KEY));
      expect(message).toContain('***');
    }
  });

  it('keeps the HTTP status so 401/403 still maps to needs_reauth', async () => {
    const denied = Object.assign(new Error('Unauthorized'), { status: 401 });
    try {
      await guarded('secretsecret', async () => {
        throw denied;
      });
    } catch (e) {
      expect((e as { status?: number }).status).toBe(401);
    }
  });
});
