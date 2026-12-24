// src/lib/filesLinks.edge.test.ts — the Edge Function twin of toFilesUrl.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { brandFileUrl } from '../../supabase/functions/_shared/filesLinks';
import { FILES_APP_ORIGINS, toFilesUrl } from './filesHost';

const SB = 'https://project.supabase.co';
const signed = `${SB}/storage/v1/object/sign/docs/u/a.pdf?token=t`;
const from = (origin: string) => new Request('https://fn.test', { headers: { origin } });
const stub = (flag?: string) =>
  vi.stubGlobal('Deno', { env: { get: (k: string) => ({ FILES_LINKS: flag, SUPABASE_URL: SB })[k] } });

afterEach(() => vi.unstubAllGlobals());

describe('brandFileUrl', () => {
  it('matches the browser rewrite for every app origin and for email', () => {
    stub('on');
    const expected = toFilesUrl(signed, { supabaseUrl: SB, enabled: true, hostname: 'vireek.com' });
    for (const origin of FILES_APP_ORIGINS) expect(brandFileUrl(signed, from(origin))).toBe(expected);
    expect(brandFileUrl(signed, null)).toBe(expected);
  });

  it('is off by default', () => {
    stub(undefined);
    expect(brandFileUrl(signed, null)).toBe(signed);
  });

  it('keeps custom domains, public URLs, foreign origins and null unchanged', () => {
    stub('on');
    expect(brandFileUrl(signed, from('https://portal.customer.test'))).toBe(signed);
    expect(brandFileUrl(`${SB}/storage/v1/object/public/b/x`, null)).toBe(`${SB}/storage/v1/object/public/b/x`);
    expect(brandFileUrl('https://cdn.test/x', null)).toBe('https://cdn.test/x');
    expect(brandFileUrl(null, null)).toBeNull();
  });
});
