import { toCii } from './cii.ts';
import { toUbl } from './ubl.ts';
import { buildEInvoice, assessEInvoiceReadiness } from './build.ts';
import { validateDocument } from './validate.ts';
import type { BuildInput } from './sources.ts';
import type { EInvoiceProfile, Issue } from './types.ts';

export * from './types.ts';
export * from './sources.ts';
export * from './provider.ts';
export { assessEInvoiceReadiness, buildEInvoice, validateDocument };

export interface GenerateResult { xml: string | null; issues: Issue[]; fileName: string | null }

/** Build -> validate -> serialize. Returns xml=null (never partial output) when anything blocks. */
export function generateEInvoice(input: BuildInput, profile: EInvoiceProfile): GenerateResult {
  const { document, issues } = buildEInvoice(input, profile);
  if (!document) return { xml: null, issues, fileName: null };
  const rule = validateDocument(document, profile);
  const all = [...issues, ...rule];
  if (rule.length > 0) return { xml: null, issues: all, fileName: null };
  const xml = profile === 'xrechnung-cii' || profile === 'facturx-en16931' ? toCii(document, profile) : toUbl(document, profile);
  const safe = document.number.replace(/[^A-Za-z0-9._-]+/g, '_');
  const name = profile === 'facturx-en16931' ? 'factur-x.xml' : `${safe}.${profile}.xml`;
  return { xml, issues: all, fileName: name };
}

export async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
