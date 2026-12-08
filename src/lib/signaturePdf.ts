/**
 * Signature blocks for generated PDFs.
 *
 * - drawSignatureBlock: one signer (image or typed text) with name, time, method and a short verification code.
 * - fetchCompletedQuoteSignatures: signed e-signature rows for a quote (RLS-scoped; owners only see their own).
 * - appendQuoteSignaturePage: adds an "Customer approval" page to a quote PDF when signatures exist.
 *
 * Works against a structural doc type so it can be tested without jsPDF.
 */

import { supabase } from '@/lib/supabase';
import { shortHash } from '@/lib/signatureEvidence';

export interface PdfSignatureDoc {
  internal: { pageSize: { getWidth(): number; getHeight(): number } };
  addPage(): unknown;
  setFont(name: string, style?: string): unknown;
  setFontSize(size: number): unknown;
  setTextColor(r: number, g: number, b: number): unknown;
  text(text: string | string[], x: number, y: number): unknown;
  addImage(data: string, format: string, x: number, y: number, w: number, h: number): unknown;
  splitTextToSize(text: string, maxWidth: number): string[];
}

export interface PdfSignature {
  name: string;
  role?: string | null;
  signedAt: string | null;
  method: 'drawn' | 'typed' | null;
  /** PNG data URL for drawn signatures, or the typed name for typed ones (typed rendered as italic text). */
  image: string | null;
  typedText: string | null;
  hash: string | null;
}

const INK: [number, number, number] = [20, 20, 19];
const MUTED: [number, number, number] = [110, 110, 105];
export const SIGNATURE_BLOCK_HEIGHT = 120;

const isPngDataUrl = (v: string | null | undefined): v is string => typeof v === 'string' && v.startsWith('data:image/png;base64,');

function fmt(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : `${d.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

/** Draws one signature block at (x, y). Returns the height used. Never throws: a bad image becomes a text note. */
export function drawSignatureBlock(doc: PdfSignatureDoc, sig: PdfSignature, x: number, y: number): number {
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(...MUTED);
  doc.text(sig.role ? `Signature: ${sig.role}` : 'Signature', x, y);

  let drewImage = false;
  if (isPngDataUrl(sig.image)) {
    try {
      doc.addImage(sig.image, 'PNG', x, y + 6, 180, 64);
      drewImage = true;
    } catch {
      drewImage = false;
    }
  }
  if (!drewImage) {
    doc.setFont('times', 'italic');
    doc.setFontSize(22);
    doc.setTextColor(...INK);
    doc.text(sig.typedText?.trim() || sig.name, x, y + 44);
    doc.setFont('helvetica', 'normal');
  }

  doc.setFontSize(9);
  doc.setTextColor(...INK);
  doc.text(sig.name, x, y + 84);
  doc.setFontSize(8);
  doc.setTextColor(...MUTED);
  const detail = [fmt(sig.signedAt), sig.method === 'typed' ? 'typed name' : sig.method === 'drawn' ? 'drawn' : '', shortHash(sig.hash) && `code ${shortHash(sig.hash)}`]
    .filter(Boolean)
    .join('  ·  ');
  if (detail) doc.text(detail, x, y + 98);
  return SIGNATURE_BLOCK_HEIGHT;
}

interface SignerRow {
  name: string;
  role: string;
  signature_type: 'drawn' | 'typed' | null;
  signature_data: string | null;
  signed_name: string | null;
  signed_at: string | null;
  signing_order: number;
}

/** Signed signers of the newest COMPLETED quote signature request. Empty on any error: the PDF still builds. */
export async function fetchCompletedQuoteSignatures(quoteId: string): Promise<PdfSignature[]> {
  try {
    const { data: req } = await supabase
      .from('signature_requests')
      .select('id, document_sha256')
      .eq('document_type', 'quote')
      .eq('document_id', quoteId)
      .eq('status', 'completed')
      .order('completed_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!req) return [];
    const { data: signers } = await supabase
      .from('signature_signers')
      .select('name, role, signature_type, signature_data, signed_name, signed_at, signing_order')
      .eq('request_id', (req as { id: string }).id)
      .eq('status', 'signed')
      .order('signing_order', { ascending: true });
    const docHash = (req as { document_sha256: string | null }).document_sha256;
    return ((signers ?? []) as SignerRow[]).map((s) => ({
      name: s.signed_name || s.name,
      role: s.role === 'company_rep' ? 'Company representative' : s.role === 'witness' ? 'Witness' : 'Customer',
      signedAt: s.signed_at,
      method: s.signature_type,
      image: s.signature_type === 'drawn' ? s.signature_data : null,
      typedText: s.signature_type === 'typed' ? s.signature_data : null,
      hash: docHash,
    }));
  } catch {
    return [];
  }
}

/** Adds a final approval page listing every signer. No-op when there are no signatures. */
export function appendQuoteSignaturePage(doc: PdfSignatureDoc, signatures: PdfSignature[]): boolean {
  if (signatures.length === 0) return false;
  doc.addPage();
  const margin = 48;
  const height = doc.internal.pageSize.getHeight();
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(...INK);
  doc.text('Customer approval', margin, margin + 8);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(...MUTED);
  doc.text('The code is the first characters of the SHA-256 fingerprint of the document as it was sent for signature.', margin, margin + 24);
  let y = margin + 56;
  for (const sig of signatures) {
    if (y + SIGNATURE_BLOCK_HEIGHT > height - margin) {
      doc.addPage();
      y = margin;
    }
    y += drawSignatureBlock(doc, sig, margin, y) + 16;
  }
  return true;
}
