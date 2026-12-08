import { describe, expect, it, vi } from 'vitest';
import {
  MAX_SIGNATURE_DATA_URL_LENGTH,
  PNG_DATA_URL_PREFIX,
  collectDeviceInfo,
  padValueToSignatureImage,
  shortHash,
  typedSignatureToPng,
  validateSignature,
} from '@/lib/signatureEvidence';

const PNG = `${PNG_DATA_URL_PREFIX}iVBORw0KGgo=`;

describe('validateSignature', () => {
  it('accepts a PNG data URL with a trimmed name', () => {
    expect(validateSignature(PNG, '  Jane Doe ')).toEqual({ ok: true, name: 'Jane Doe' });
  });
  it('requires a name', () => {
    expect(validateSignature(PNG, '   ')).toEqual({ ok: false, reason: 'name_required' });
    expect(validateSignature(PNG, null)).toEqual({ ok: false, reason: 'name_required' });
  });
  it('rejects names over 120 characters', () => {
    expect(validateSignature(PNG, 'x'.repeat(121))).toEqual({ ok: false, reason: 'name_too_long' });
  });
  it('requires a signature', () => {
    expect(validateSignature('', 'Jane')).toEqual({ ok: false, reason: 'signature_required' });
    expect(validateSignature(null, 'Jane')).toEqual({ ok: false, reason: 'signature_required' });
  });
  it('rejects non-PNG payloads (including SVG and script URLs)', () => {
    expect(validateSignature('data:image/svg+xml;base64,PHN2Zz4=', 'Jane')).toEqual({ ok: false, reason: 'not_png' });
    expect(validateSignature('javascript:alert(1)', 'Jane')).toEqual({ ok: false, reason: 'not_png' });
  });
  it('rejects oversized images', () => {
    const big = PNG_DATA_URL_PREFIX + 'A'.repeat(MAX_SIGNATURE_DATA_URL_LENGTH);
    expect(validateSignature(big, 'Jane')).toEqual({ ok: false, reason: 'too_large' });
  });
});

describe('collectDeviceInfo', () => {
  it('only returns defined, bounded fields and the pointer kind', () => {
    const info = collectDeviceInfo('touch');
    expect(info.pointer).toBe('touch');
    expect((info.user_agent ?? '').length).toBeLessThanOrEqual(300);
    expect(Object.values(info).every((v) => v !== undefined && v !== '')).toBe(true);
  });
  it('omits the pointer when unknown', () => {
    expect('pointer' in collectDeviceInfo()).toBe(false);
  });
});

describe('typedSignatureToPng', () => {
  const fakeDoc = (ctx: unknown) =>
    ({ createElement: () => ({ getContext: () => ctx, width: 0, height: 0, toDataURL: () => PNG }) }) as unknown as Document;

  it('returns null for an empty name', () => {
    expect(typedSignatureToPng('   ', 'cursive', fakeDoc({}))).toBeNull();
  });
  it('returns null when canvas is unavailable', () => {
    expect(typedSignatureToPng('Jane', 'cursive', fakeDoc(null))).toBeNull();
  });
  it('draws the trimmed name and returns a PNG data URL', () => {
    const fillText = vi.fn();
    const ctx = { font: '', measureText: () => ({ width: 200 }), fillText, fillStyle: '', textBaseline: '' };
    const out = typedSignatureToPng('  Jane Doe ', "'Caveat', cursive", fakeDoc(ctx));
    expect(out).toBe(PNG);
    expect(fillText).toHaveBeenCalledWith('Jane Doe', 24, 60, expect.any(Number));
  });
});

describe('padValueToSignatureImage', () => {
  it('passes drawn values through unchanged', () => {
    expect(padValueToSignatureImage({ type: 'drawn', data: PNG }, () => 'cursive')).toEqual({ dataUrl: PNG, method: 'drawn' });
  });
  it('renders typed values to PNG and labels them typed', () => {
    const ctx = { font: '', measureText: () => ({ width: 100 }), fillText: vi.fn(), fillStyle: '', textBaseline: '' };
    const doc = { createElement: () => ({ getContext: () => ctx, toDataURL: () => PNG }) } as unknown as Document;
    expect(padValueToSignatureImage({ type: 'typed', data: 'Jane', typedFont: 'caveat' }, () => 'cursive', doc)).toEqual({ dataUrl: PNG, method: 'typed' });
  });
  it('returns null when a typed value cannot be rendered', () => {
    const doc = { createElement: () => ({ getContext: () => null }) } as unknown as Document;
    expect(padValueToSignatureImage({ type: 'typed', data: 'Jane' }, () => 'cursive', doc)).toBeNull();
  });
});

describe('shortHash', () => {
  it('shortens a valid sha-256 and ignores anything else', () => {
    expect(shortHash('a'.repeat(64))).toBe('a'.repeat(12));
    expect(shortHash('not-a-hash')).toBe('');
    expect(shortHash(null)).toBe('');
  });
});
