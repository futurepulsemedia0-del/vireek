// Pure helpers for the privacy consent evidence ledger (public.privacy_consent_events).
// DRAFT - NOT LEGAL ADVICE. TODO(counsel): which facts each regime needs as proof is a legal decision.
// assessEvidence() only reports whether the stored FACTS are present; it never says a consent is valid.

export type EvidenceRegime = 'QC_LAW25' | 'UK_PECR' | 'CASL' | 'GDPR' | 'OTHER';
export type EvidenceEventType = 'granted' | 'withdrawn' | 'notice_shown';
export type EvidenceBasis = 'express' | 'soft_opt_in' | 'withdrawn' | 'not_applicable';
export type EvidenceChannel = 'email' | 'sms' | 'voice' | 'web' | 'other';
export type CollectedVia = 'web_form' | 'sms_reply' | 'phone_verbal' | 'in_person' | 'import' | 'staff_entry' | 'system';

export interface ConsentEvidenceInput {
  regime: EvidenceRegime;
  eventType: EvidenceEventType;
  basis: EvidenceBasis;
  channel: EvidenceChannel;
  purpose: string;
  collectedVia: CollectedVia;
  customerId?: string | null;
  email?: string | null;
  phone?: string | null;
  noticeVersion?: string | null;
  noticeHash?: string | null;
  language?: string | null;
  separateRequest?: boolean | null;
  optOutOffered?: boolean | null;
  idempotencyKey?: string | null;
}

export interface EvidenceIssue { field: string; message: string }

const HASH = /^[0-9a-f]{64}$/;

/** Mirrors the DB checks so the UI can show a message before the RPC rejects the call. */
export function validateEvidenceInput(i: ConsentEvidenceInput): EvidenceIssue[] {
  const out: EvidenceIssue[] = [];
  const purpose = i.purpose.trim();
  if (purpose.length < 3 || purpose.length > 200) out.push({ field: 'purpose', message: 'Describe the specific purpose (3 to 200 characters).' });
  if (!i.customerId && !i.email?.trim() && !i.phone?.trim() && i.eventType !== 'notice_shown') out.push({ field: 'contact', message: 'A customer, email or phone is required.' });
  if ((i.eventType === 'withdrawn') !== (i.basis === 'withdrawn')) out.push({ field: 'basis', message: 'A withdrawal must use the basis "withdrawn", and only a withdrawal may.' });
  if (i.basis === 'soft_opt_in' && i.regime !== 'UK_PECR') out.push({ field: 'basis', message: 'Soft opt-in is recorded for UK PECR only.' });
  if (i.noticeHash && !HASH.test(i.noticeHash)) out.push({ field: 'noticeHash', message: 'The wording hash must be 64 lowercase hex characters.' });
  if (i.idempotencyKey && (i.idempotencyKey.length < 8 || i.idempotencyKey.length > 128)) out.push({ field: 'idempotencyKey', message: 'The idempotency key must be 8 to 128 characters.' });
  return out;
}

export interface StoredEvidence {
  regime: EvidenceRegime; eventType: EvidenceEventType; basis: EvidenceBasis;
  purpose: string; noticeVersion: string | null; noticeHash: string | null; language: string | null;
  separateRequest: boolean | null; optOutOffered: boolean | null;
}

/** Lists the facts a reviewer would look for and that are absent. Empty list = nothing missing from this checklist. */
export function missingEvidence(e: StoredEvidence): string[] {
  if (e.eventType !== 'granted') return [];
  const m: string[] = [];
  if (e.regime === 'QC_LAW25') {
    if (!e.noticeVersion) m.push('notice version shown');
    if (!e.noticeHash) m.push('hash of the exact wording shown');
    if (e.separateRequest !== true) m.push('consent requested separately from other information');
    if (!e.language) m.push('language of the request');
  }
  if (e.regime === 'UK_PECR' && e.basis === 'soft_opt_in' && e.optOutOffered !== true) m.push('opt-out offered when details were collected');
  if (e.regime !== 'OTHER' && !e.noticeVersion && !m.includes('notice version shown')) m.push('notice version shown');
  return m;
}

/** SHA-256 hex of the exact wording, using Web Crypto (browser, Deno and Node 20+). */
export async function hashNoticeText(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text.normalize('NFC')));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
