// src/lib/searchCovers.test.ts
import { describe, expect, it, vi } from 'vitest';
import { isCoverKey, parseManifest, pickCover } from './searchCovers';
import { handleSearchCovers } from '../../worker/search-covers';

const page = { title: 'Missed call text back', keywords: 'sms follow up', href: '/blog/missed-call' };

describe('cover matching', () => {
  it('prefers the exact page, then filename words, then general, then bundled', () => {
    const exact = 'search-covers/blog/missed-call.webp';
    expect(pickCover(page, ['search-covers/call.webp', exact]).src).toBe(exact);
    expect(pickCover(page, ['search-covers/roof.webp', 'search-covers/call-van.webp']).src).toBe('search-covers/call-van.webp');
    expect(pickCover(page, ['search-covers/general-1.webp']).src).toBe('search-covers/general-1.webp');
    expect(pickCover(page, []).src).toMatch(/^\/images\/.+\.webp$/);
  });

  it('rejects keys outside the public folder', () => {
    for (const bad of ['private/a.webp', 'search-covers/../secret.png', 'search-covers/a.svg', 5]) expect(isCoverKey(bad)).toBe(false);
    expect(parseManifest({ keys: ['search-covers/a.webp', 'x.png'] })).toEqual(['search-covers/a.webp']);
    expect(parseManifest(null)).toEqual([]);
  });
});

describe('/search-covers.json', () => {
  const url = 'https://vireek.com/search-covers.json';

  it('lists only the cover folder and drops oversized or unsafe files', async () => {
    const list = vi.fn().mockResolvedValue({
      truncated: false,
      objects: [
        { key: 'search-covers/a.webp', size: 10 },
        { key: 'search-covers/huge.png', size: 9_000_000 },
        { key: 'search-covers/x.html', size: 10 },
      ],
    });
    const res = await handleSearchCovers(new Request(url), { PUBLIC_ASSETS: { list } });
    expect(await res!.json()).toEqual({ keys: ['search-covers/a.webp'] });
    expect(list).toHaveBeenCalledWith(expect.objectContaining({ prefix: 'search-covers/' }));
  });

  it('ignores other paths, refuses writes and survives R2 errors', async () => {
    expect(await handleSearchCovers(new Request('https://vireek.com/search'), {})).toBeNull();
    expect((await handleSearchCovers(new Request(url, { method: 'POST' }), {}))!.status).toBe(405);
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await handleSearchCovers(new Request(url), { PUBLIC_ASSETS: { list: () => Promise.reject(new Error('down')) } });
    expect(await res!.json()).toEqual({ keys: [] });
    spy.mockRestore();
  });
});
