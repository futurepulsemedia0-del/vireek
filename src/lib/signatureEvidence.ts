/**
 * Job-completion signature helpers (pure, no network).
 *
 * The server (trigger jobs_signature_evidence, migration 20290313000000) is the authority: it stamps the
 * time and computes both hashes. Nothing here is trusted for evidence. These helpers only
 *   1. collect the browser-reported device facts (self-reported context),
 *   2. turn a typed-name signature into a PNG so every signature is stored and embedded in PDFs the same way,
 *   3. check a signature before it is sent, so users get a clear message instead of a database error.
 */

import type { SignaturePadValue } from '@/components/signatures/SignaturePad';

export type SignatureMethod = 'drawn' | 'typed';
export type PointerKind = 'mouse' | 'touch' | 'pen' | 'keyboard';

export interface SignatureDeviceInfo {
  user_agent?: string;
  platform?: string;
  language?: string;
  screen?: string;
  timezone?: string;
  pointer?: PointerKind;
}

export const MAX_SIGNATURE_DATA_URL_LENGTH = 600_000; // keep in sync with the trigger
export const PNG_DATA_URL_PREFIX = 'data:image/png;base64,';
export const MAX_SIGNER_NAME_LENGTH = 120;

export function collectDeviceInfo(pointer?: PointerKind): SignatureDeviceInfo {
  const nav = typeof navigator !== 'undefined' ? navigator : undefined;
  const scr = typeof screen !== 'undefined' ? screen : undefined;
  let timezone: string | undefined;
  try {
    timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
  } catch {
    timezone = undefined;
  }
  const info: SignatureDeviceInfo = {
    user_agent: nav?.userAgent?.slice(0, 300),
    platform: nav?.platform?.slice(0, 80) || undefined,
    language: nav?.language?.slice(0, 35),
    screen: scr ? `${scr.width}x${scr.height}` : undefined,
    timezone,
    pointer,
  };
  return Object.fromEntries(Object.entries(info).filter(([, v]) => v !== undefined && v !== '')) as SignatureDeviceInfo;
}

export type SignatureValidation = { ok: true; name: string } | { ok: false; reason: 'name_required' | 'name_too_long' | 'signature_required' | 'too_large' | 'not_png' };

export function validateSignature(dataUrl: string | null | undefined, signerName: string | null | undefined): SignatureValidation {
  const name = (signerName ?? '').trim();
  if (!name) return { ok: false, reason: 'name_required' };
  if (name.length > MAX_SIGNER_NAME_LENGTH) return { ok: false, reason: 'name_too_long' };
  if (!dataUrl) return { ok: false, reason: 'signature_required' };
  if (!dataUrl.startsWith(PNG_DATA_URL_PREFIX)) return { ok: false, reason: 'not_png' };
  if (dataUrl.length > MAX_SIGNATURE_DATA_URL_LENGTH) return { ok: false, reason: 'too_large' };
  return { ok: true, name };
}

export const SIGNATURE_ERROR_MESSAGES: Record<Exclude<SignatureValidation, { ok: true }>['reason'], string> = {
  name_required: 'Enter the name of the person signing.',
  name_too_long: 'The signer name is too long (120 characters maximum).',
  signature_required: 'Add a signature first: draw it or type the name.',
  too_large: 'The signature image is too large. Clear it and sign again.',
  not_png: 'The signature could not be read. Clear it and sign again.',
};

/**
 * Renders a typed name to a transparent PNG data URL, so a typed signature is embedded in PDFs exactly like a
 * drawn one (jsPDF cannot use web fonts). Returns null when canvas is unavailable.
 */
export function typedSignatureToPng(name: string, fontFamily: string, doc: Document = document): string | null {
  const text = name.trim();
  if (!text) return null;
  const canvas = doc.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const fontPx = 64;
  const font = `${fontPx}px ${fontFamily}`;
  ctx.font = font;
  const width = Math.min(1400, Math.ceil(ctx.measureText(text).width) + 48);
  canvas.width = Math.max(width, 120);
  canvas.height = 120;
  const c2 = canvas.getContext('2d');
  if (!c2) return null;
  c2.font = font; // resizing a canvas resets its state
  c2.fillStyle = '#141413';
  c2.textBaseline = 'middle';
  c2.fillText(text, 24, canvas.height / 2, canvas.width - 48);
  return canvas.toDataURL('image/png');
}

/** Normalises a pad value into what the job-signature save needs. Typed values are rendered to PNG here. */
export function padValueToSignatureImage(
  value: SignaturePadValue,
  fontFamilyFor: (fontId: string | undefined) => string,
  doc: Document = document,
): { dataUrl: string; method: SignatureMethod } | null {
  if (value.type === 'drawn') return { dataUrl: value.data, method: 'drawn' };
  const png = typedSignatureToPng(value.data, fontFamilyFor(value.typedFont), doc);
  return png ? { dataUrl: png, method: 'typed' } : null;
}

export function shortHash(hash: string | null | undefined, len = 12): string {
  return hash && /^[0-9a-f]{64}$/.test(hash) ? hash.slice(0, len) : '';
}
