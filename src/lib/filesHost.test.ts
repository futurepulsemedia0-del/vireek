// src/lib/filesHost.test.ts
import { describe, expect, it } from 'vitest';
import { FILES_ORIGIN, filesObjectKind, installFilesLinks, toFilesUrl } from './filesHost';

const SB = 'https://project.supabase.co';
const ctx = { supabaseUrl: SB, enabled: true, hostname: 'vireek.com' };
const signed = `${SB}/storage/v1/object/sign/docs/u1/a%20b.pdf?token=t&download=a.pdf`;

describe('filesObjectKind', () => {
  it('accepts signed and public object paths only', () => {
    expect(filesObjectKind('/storage/v1/object/sign/b/x.png')).toBe('sign');
    expect(filesObjectKind('/storage/v1/object/public/b/u/x.png')).toBe('public');
    for (const path of [
      '/storage/v1/object/b/x.png',
      '/storage/v1/object/upload/sign/b/x',
      '/storage/v1/object/list/b',
      '/storage/v1/bucket',
      '/storage/v1/object/sign/b/..%2Fc',
      '/storage/v1/object/sign/b/a%5Cc',
      '/storage/v1/object/sign/b//c',
    ]) expect(filesObjectKind(path), path).toBeNull();
  });
});

describe('toFilesUrl', () => {
  it('moves a signed link and keeps path and query byte for byte', () => {
    expect(toFilesUrl(signed, ctx)).toBe(signed.replace(SB, FILES_ORIGIN));
  });

  it.each([
    ['switched off', signed, { ...ctx, enabled: false }],
    ['preview', signed, { ...ctx, hostname: 'x.pages.dev' }],
    ['localhost and native shells', signed, { ...ctx, hostname: 'localhost' }],
    ['another origin', 'https://cdn.test/storage/v1/object/sign/b/x?token=t', ctx],
    ['public URL (stored in the database)', `${SB}/storage/v1/object/public/avatars/u/a.webp`, ctx],
    ['not a URL', 'nonsense', ctx],
  ])('leaves the link alone: %s', (_name, url, context) => {
    expect(toFilesUrl(url, context)).toBe(url);
  });
});

describe('toFilesUrl for public objects', () => {
  const url = `${SB}/storage/v1/object/public/b/x.png`;
  it('moves them only when asked', () => {
    expect(toFilesUrl(url, ctx, 'public')).toBe(url.replace(SB, FILES_ORIGIN));
    expect(toFilesUrl(url, { ...ctx, hostname: 'portal.customer.test' }, 'public')).toBe(url);
    expect(toFilesUrl(signed, ctx, 'public')).toBe(signed);
  });
});

describe('installFilesLinks', () => {
  const fake = () => ({
    from: (_bucket: string) => ({
      createSignedUrl: async (path: string) =>
        path ? { data: { signedUrl: signed }, error: null } : { data: null, error: new Error('x') },
      createSignedUrls: async () => ({ data: [{ signedUrl: signed }, { signedUrl: null }], error: null }),
      getPublicUrl: () => ({ data: { publicUrl: `${SB}/storage/v1/object/public/b/x` } }),
    }),
  });

  it('rewrites single and batch results, keeps errors and public URLs', async () => {
    const storage = fake();
    installFilesLinks(storage, ctx);
    const api = storage.from('docs');
    expect((await api.createSignedUrl('p')).data?.signedUrl).toBe(signed.replace(SB, FILES_ORIGIN));
    expect((await api.createSignedUrl('')).error).toBeInstanceOf(Error);
    expect((await api.createSignedUrls()).data.map((d) => d.signedUrl)).toEqual([signed.replace(SB, FILES_ORIGIN), null]);
    expect(api.getPublicUrl().data.publicUrl).toContain(SB);
  });

  it('does not touch the client when switched off', () => {
    const storage = fake();
    const original = storage.from;
    installFilesLinks(storage, { ...ctx, enabled: false });
    expect(storage.from).toBe(original);
  });
});
