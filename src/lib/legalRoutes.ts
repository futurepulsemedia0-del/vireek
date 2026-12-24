// src/lib/legalRoutes.ts
// Public legal documents served by legal.vireek.com. Pure and dependency-free (browser, Worker, Node build).
// Public input forms (/data-request, /speak-up) and the signed-in /legal/accept screen are deliberately NOT here.

export const LEGAL_HOST = 'legal.vireek.com';
export const LEGAL_ORIGIN = `https://${LEGAL_HOST}`;
/** Apex path of the hub. On the legal host the hub lives at "/". */
export const LEGAL_HUB_PATH = '/legal';

export const LEGAL_PATHS: readonly string[] = [
  '/terms', '/privacy', '/cookies', '/dpa', '/gdpr-dpa', '/subprocessors', '/sla', '/refund-policy',
  '/acceptable-use-policy', '/billing-terms', '/trademark-policy', '/legal/company', '/msa', '/sms-terms',
  '/ccpa', '/dmca', '/impressum', '/ai-disclosure', '/call-recording-consent', '/data-retention',
  '/disclaimer', '/limitation-of-liability', '/intellectual-property', '/incident-response',
  '/export-control', '/accessibility-statement',
];

export const stripTrailingSlash = (p: string): string => (p.length > 1 ? p.replace(/\/+$/, '') || '/' : p);

/** A legal document or the hub, addressed by its apex path. */
export function isLegalPath(pathname: string): boolean {
  const p = stripTrailingSlash(pathname);
  return p === LEGAL_HUB_PATH || LEGAL_PATHS.includes(p);
}

/** URL of a legal page on the legal host (the hub is the root). */
export function legalUrl(pathname: string): string {
  const p = stripTrailingSlash(pathname);
  return p === LEGAL_HUB_PATH || p === '/' ? `${LEGAL_ORIGIN}/` : `${LEGAL_ORIGIN}${p}`;
}
