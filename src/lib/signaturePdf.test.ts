import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase', () => ({ supabase: { from: vi.fn() } }));

import { SIGNATURE_BLOCK_HEIGHT, appendQuoteSignaturePage, drawSignatureBlock, type PdfSignature, type PdfSignatureDoc } from '@/lib/signaturePdf';

const PNG = 'data:image/png;base64,iVBORw0KGgo=';

function fakeDoc(opts: { failImage?: boolean } = {}) {
  const calls: { fn: string; args: unknown[] }[] = [];
  const rec = (fn: string) => (...args: unknown[]) => { calls.push({ fn, args }); return undefined; };
  const doc = {
    internal: { pageSize: { getWidth: () => 595, getHeight: () => 842 } },
    addPage: rec('addPage'), setFont: rec('setFont'), setFontSize: rec('setFontSize'), setTextColor: rec('setTextColor'), text: rec('text'),
    addImage: (...args: unknown[]) => { if (opts.failImage) throw new Error('bad image'); calls.push({ fn: 'addImage', args }); },
    splitTextToSize: (t: string) => [t],
  } as unknown as PdfSignatureDoc;
  return { doc, calls };
}

const sig = (over: Partial<PdfSignature> = {}): PdfSignature => ({
  name: 'Jane Doe', role: 'Customer', signedAt: '2030-01-02T03:04:05Z', method: 'drawn', image: PNG, typedText: null, hash: 'a'.repeat(64), ...over,
});

describe('drawSignatureBlock', () => {
  it('embeds a drawn PNG and prints name, UTC time and verification code', () => {
    const { doc, calls } = fakeDoc();
    expect(drawSignatureBlock(doc, sig(), 48, 100)).toBe(SIGNATURE_BLOCK_HEIGHT);
    expect(calls.some((c) => c.fn === 'addImage')).toBe(true);
    const texts = calls.filter((c) => c.fn === 'text').map((c) => String(c.args[0]));
    expect(texts).toContain('Jane Doe');
    expect(texts.some((t) => t.includes('2030-01-02 03:04 UTC') && t.includes(`code ${'a'.repeat(12)}`))).toBe(true);
  });

  it('renders typed signatures as text, not an image', () => {
    const { doc, calls } = fakeDoc();
    drawSignatureBlock(doc, sig({ method: 'typed', image: null, typedText: 'Jane D.' }), 48, 100);
    expect(calls.some((c) => c.fn === 'addImage')).toBe(false);
    expect(calls.filter((c) => c.fn === 'text').map((c) => c.args[0])).toContain('Jane D.');
  });

  it('falls back to text when the image cannot be embedded, and rejects non-PNG images', () => {
    const a = fakeDoc({ failImage: true });
    expect(() => drawSignatureBlock(a.doc, sig(), 48, 100)).not.toThrow();
    expect(a.calls.filter((c) => c.fn === 'text').map((c) => c.args[0])).toContain('Jane Doe');
    const b = fakeDoc();
    drawSignatureBlock(b.doc, sig({ image: 'data:image/svg+xml;base64,PHN2Zz4=' }), 48, 100);
    expect(b.calls.some((c) => c.fn === 'addImage')).toBe(false);
  });
});

describe('appendQuoteSignaturePage', () => {
  it('does nothing without signatures', () => {
    const { doc, calls } = fakeDoc();
    expect(appendQuoteSignaturePage(doc, [])).toBe(false);
    expect(calls).toHaveLength(0);
  });
  it('adds a page, and a new page when signers overflow', () => {
    const { doc, calls } = fakeDoc();
    expect(appendQuoteSignaturePage(doc, Array.from({ length: 6 }, () => sig()))).toBe(true);
    expect(calls.filter((c) => c.fn === 'addPage').length).toBeGreaterThan(1);
  });
});
