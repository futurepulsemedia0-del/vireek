// Business-rule validation of the canonical document. This is a SUBSET of EN 16931 / XRechnung / Peppol rules
// (the arithmetic and cardinality rules that can be checked without the official Schematron). It does NOT replace
// validation against the official XSD + Schematron artefacts; see docs/compliance/einvoicing.md and
// scripts/einvoice/validate-official.mjs.
import type { EInvoiceDocument, EInvoiceProfile, Issue } from './types.ts';

export function ibanValid(iban: string): boolean {
  const s = iban.replace(/\s+/g, '').toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(s)) return false;
  const r = s.slice(4) + s.slice(0, 4);
  let rem = 0;
  for (const ch of r) {
    const v = ch >= 'A' ? ch.charCodeAt(0) - 55 : Number(ch);
    rem = Number(`${rem}${v}`) % 97;
  }
  return rem === 1;
}

const vatPrefix = /^[A-Z]{2}[A-Za-z0-9+*.]{2,12}$/;

export function validateDocument(doc: EInvoiceDocument, profile: EInvoiceProfile): Issue[] {
  const out: Issue[] = [];
  const bad = (code: string, ref: string, message: string) => out.push({ code, ref, source: 'invoice', message, blocking: true });

  if (!/^[A-Z]{2}$/.test(doc.seller.address.country)) bad('BR-9', 'BT-40', 'Seller country code is not ISO 3166-1 alpha-2.');
  if (!/^[A-Z]{2}$/.test(doc.buyer.address.country)) bad('BR-11', 'BT-55', 'Buyer country code is not ISO 3166-1 alpha-2.');
  if (doc.seller.vatId && !vatPrefix.test(doc.seller.vatId)) bad('BR-CO-9', 'BT-31', 'Seller VAT id must start with the ISO country code.');
  if (doc.buyer.vatId && !vatPrefix.test(doc.buyer.vatId)) bad('BR-CO-9', 'BT-48', 'Buyer VAT id must start with the ISO country code.');
  if (doc.payment?.iban && !ibanValid(doc.payment.iban)) bad('IBAN', 'BT-84', 'Seller IBAN fails the checksum.');
  if (doc.lines.length === 0) bad('BR-16', 'BG-25', 'At least one invoice line is required.');

  const lineSum = doc.lines.reduce((s, l) => s + l.netMinor, 0);
  if (lineSum !== doc.totals.lineNetMinor) bad('BR-CO-10', 'BT-106', 'Sum of line net amounts differs from BT-106.');
  const basisSum = doc.vatBreakdown.reduce((s, v) => s + v.basisMinor, 0);
  if (basisSum !== doc.totals.taxBasisMinor) bad('BR-CO-13', 'BT-109', 'Sum of VAT category bases differs from BT-109.');
  const taxSum = doc.vatBreakdown.reduce((s, v) => s + v.taxMinor, 0);
  if (taxSum !== doc.totals.taxMinor) bad('BR-CO-14', 'BT-110', 'Sum of VAT category amounts differs from BT-110.');
  if (doc.totals.taxBasisMinor + doc.totals.taxMinor !== doc.totals.grandMinor) bad('BR-CO-15', 'BT-112', 'Grand total is not basis + VAT.');
  if (doc.totals.grandMinor - doc.totals.prepaidMinor !== doc.totals.dueMinor) bad('BR-CO-16', 'BT-115', 'Amount due is not grand total - prepaid.');

  for (const v of doc.vatBreakdown) {
    const lines = doc.lines.filter((l) => l.vatCategory === v.category && l.vatRatePercent === v.ratePercent);
    if (lines.reduce((s, l) => s + l.netMinor, 0) !== v.basisMinor) bad('BR-S-08', 'BT-116', `VAT basis for category ${v.category} does not equal its line total.`);
    if (v.category !== 'S' && v.taxMinor !== 0) bad('BR-Z/E/AE-09', 'BT-117', `Category ${v.category} must have a VAT amount of 0.`);
    if (['E', 'AE', 'K', 'G', 'O'].includes(v.category) && !v.exemptionReason && !v.exemptionReasonCode) bad('BR-E-10', 'BT-120', `Category ${v.category} needs an exemption reason.`);
  }
  for (const l of doc.lines) {
    if (!doc.vatBreakdown.some((v) => v.category === l.vatCategory && v.ratePercent === l.vatRatePercent)) bad('BR-CO-18', 'BG-23', `Line ${l.id} has no matching VAT breakdown.`);
    if (l.unitPriceMinor < 0) bad('BR-27', 'BT-146', `Line ${l.id}: unit price must not be negative.`);
  }

  if (profile.startsWith('xrechnung')) {
    if (!doc.buyerReference) bad('BR-DE-15', 'BT-10', 'XRechnung requires a buyer reference.');
    if (!doc.payment) bad('BR-DE-1', 'BG-16', 'XRechnung requires payment instructions.');
    const c = doc.seller.contact;
    if (!c.name || !c.phone || !c.email) bad('BR-DE-2', 'BG-6', 'XRechnung requires seller contact name, phone and e-mail.');
  }
  if (profile === 'peppol-bis-3' || profile === 'xrechnung-ubl' || profile === 'xrechnung-cii') {
    if (!doc.seller.endpoint) bad('PEPPOL-EN16931-R020', 'BT-34', 'Seller electronic address is required.');
    if (!doc.buyer.endpoint) bad('PEPPOL-EN16931-R010', 'BT-49', 'Buyer electronic address is required.');
  }
  if (profile === 'peppol-bis-3' && !doc.buyerReference && !doc.orderReference) bad('PEPPOL-EN16931-R003', 'BT-10', 'Peppol requires a buyer reference or an order reference.');
  return out;
}
