// Maps existing Vireek invoice data to the EN 16931 canonical model and reports, field by field, what is
// missing. `assessEInvoiceReadiness` is what the UI shows BEFORE any XML is generated.
import type {
  EInvoiceAddress, EInvoiceDocument, EInvoiceLine, EInvoiceProfile, EInvoiceVatBreakdown, Issue, VatCategory,
} from './types.ts';
import type { BuildInput } from './sources.ts';

const has = (s: string | null | undefined): s is string => typeof s === 'string' && s.trim().length > 0;
const t = (s: string | null | undefined) => (has(s) ? s.trim() : '');

export const EU_COUNTRIES: readonly string[] = [
  'AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE', 'IT', 'LV', 'LT', 'LU', 'MT',
  'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE',
];

/** Round half away from zero for a non-negative-or-negative integer ratio num/den (den > 0). */
function divRound(num: bigint, den: bigint): bigint {
  const neg = num < 0n;
  const n = neg ? -num : num;
  const q = (n * 2n + den) / (den * 2n);
  return neg ? -q : q;
}

export function lineNetMinor(quantity: number, unitPriceMinor: number): number | null {
  const q4 = Math.round(quantity * 10000);
  if (!Number.isFinite(quantity) || Math.abs(q4 / 10000 - quantity) > 1e-9) return null; // more than 4 decimals
  if (!Number.isSafeInteger(unitPriceMinor)) return null;
  return Number(divRound(BigInt(q4) * BigInt(unitPriceMinor), 10000n));
}

function isoDate(value: string | null | undefined): string | null {
  if (!has(value)) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.getUTCFullYear() === Number(m[1]) && d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3])
    ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

export interface BuildResult { document: EInvoiceDocument | null; issues: Issue[] }

export function buildEInvoice(input: BuildInput, profile: EInvoiceProfile): BuildResult {
  const { seller: s, buyer: b, invoice: inv } = input;
  const issues: Issue[] = [];
  const need = (ok: boolean, code: string, ref: string, source: Issue['source'], message: string, blocking = true) => {
    if (!ok) issues.push({ code, ref, source, message, blocking });
    return ok;
  };

  // ---- invoice state -------------------------------------------------------------------------------------------
  need(inv.status !== 'void', 'invoice_void', 'BT-3', 'invoice', 'A void invoice cannot be issued as an e-invoice. Issue a credit note instead (not supported yet).');
  need(inv.status !== 'draft', 'invoice_draft', 'BT-3', 'invoice', 'Send or finalize the invoice before generating an e-invoice.');
  need(has(inv.invoice_number), 'number', 'BT-1', 'invoice', 'The invoice has no number.');
  need(!(inv.promo_discount_cents && inv.promo_discount_cents > 0), 'promo_discount', 'BG-20', 'invoice',
    'Invoices with a promo discount are not supported yet (document-level allowance). Remove the discount or issue it another way.');

  // ---- dates ---------------------------------------------------------------------------------------------------
  const explicitIssue = isoDate(inv.details?.issue_date);
  const sentIssue = isoDate(inv.sent_at);
  const issueDate = explicitIssue ?? sentIssue ?? isoDate(inv.created_at);
  if (!explicitIssue) {
    need(false, 'issue_date_assumed', 'BT-2', 'invoice_einvoice',
      sentIssue ? 'Issue date taken from the date the invoice was sent. Set it explicitly if that is not the legal invoice date.'
        : 'Issue date taken from the creation date. Set it explicitly.', false);
  }
  need(issueDate !== null, 'issue_date', 'BT-2', 'invoice_einvoice', 'Invoice issue date is missing or invalid.');
  const due = isoDate(inv.due_date);
  need(!has(inv.due_date) || due !== null, 'due_date', 'BT-9', 'invoice', 'Due date is invalid.');
  const delivery = isoDate(inv.details?.delivery_date);
  need(!has(inv.details?.delivery_date) || delivery !== null, 'delivery_date', 'BT-72', 'invoice_einvoice', 'Delivery date is invalid.');

  // ---- currency ------------------------------------------------------------------------------------------------
  const currency = (inv.currency ?? inv.defaultCurrency ?? '').trim().toUpperCase();
  need(/^[A-Z]{3}$/.test(currency), 'currency', 'BT-5', 'regional_settings', 'Invoice currency is missing.');
  need(!['JPY', 'KRW', 'BHD', 'KWD', 'OMR', 'TND', 'JOD'].includes(currency), 'currency_exponent', 'BT-5', 'invoice',
    `${currency} does not use 2 decimals; only 2-decimal currencies are supported.`);

  // ---- seller --------------------------------------------------------------------------------------------------
  const sp = s.profile ?? {};
  const sellerCountry = t(sp.country ?? s.regionalCountry).toUpperCase();
  const sellerName = t(sp.legal_name) || t(s.companyName);
  need(has(sellerName), 'seller_name', 'BT-27', 'seller_profile', 'Seller legal name is missing.');
  need(has(sp.street), 'seller_street', 'BT-35', 'seller_profile', 'Seller street address is missing.');
  need(has(sp.city), 'seller_city', 'BT-37', 'seller_profile', 'Seller city is missing.');
  need(has(sp.postal_code), 'seller_postal', 'BT-38', 'seller_profile', 'Seller postal code is missing.');
  need(/^[A-Z]{2}$/.test(sellerCountry), 'seller_country', 'BT-40', 'seller_profile', 'Seller country is missing.');
  const sellerVat = t(sp.vat_id) || t(s.regionalTaxId);
  need(has(sp.contact_name), 'seller_contact_name', 'BT-41', 'seller_profile', 'Seller contact name is required (XRechnung BR-DE-5).', profile.startsWith('xrechnung'));
  need(has(sp.contact_phone), 'seller_contact_phone', 'BT-42', 'seller_profile', 'Seller contact phone is required (XRechnung BR-DE-6).', profile.startsWith('xrechnung'));
  need(has(sp.contact_email), 'seller_contact_email', 'BT-43', 'seller_profile', 'Seller contact e-mail is required (XRechnung BR-DE-7).', profile.startsWith('xrechnung'));
  const sellerEndpoint = has(sp.endpoint_id) && has(sp.endpoint_scheme) ? { scheme: t(sp.endpoint_scheme), id: t(sp.endpoint_id) } : undefined;
  need(!!sellerEndpoint, 'seller_endpoint', 'BT-34', 'seller_profile', 'Seller electronic address (scheme + id) is required.', profile === 'peppol-bis-3' || profile === 'xrechnung-ubl' || profile === 'xrechnung-cii');

  // ---- buyer ---------------------------------------------------------------------------------------------------
  const bd = b.details ?? {};
  const buyerName = t(bd.legal_name) || t(b.name);
  need(has(buyerName), 'buyer_name', 'BT-44', 'invoice', 'Buyer name is missing.');
  need(has(bd.street), 'buyer_street', 'BT-50', 'customer_einvoice', 'Buyer street address is missing (customers.address is free text and cannot be used safely).');
  need(has(bd.city), 'buyer_city', 'BT-52', 'customer_einvoice', 'Buyer city is missing.');
  need(has(bd.postal_code), 'buyer_postal', 'BT-53', 'customer_einvoice', 'Buyer postal code is missing.');
  const buyerCountry = t(bd.country).toUpperCase();
  need(/^[A-Z]{2}$/.test(buyerCountry), 'buyer_country', 'BT-55', 'customer_einvoice', 'Buyer country is missing.');
  const buyerEndpoint = has(bd.endpoint_id) && has(bd.endpoint_scheme)
    ? { scheme: t(bd.endpoint_scheme), id: t(bd.endpoint_id) }
    : has(b.email) ? { scheme: 'EM', id: t(b.email) } : undefined;
  need(!!buyerEndpoint, 'buyer_endpoint', 'BT-49', 'customer_einvoice', 'Buyer electronic address is missing (no Peppol/Leitweg id and no e-mail).');
  const buyerReference = t(inv.details?.buyer_reference) || t(bd.buyer_reference);
  need(has(buyerReference), 'buyer_reference', 'BT-10', 'invoice_einvoice',
    'Buyer reference is required (XRechnung BR-DE-15: Leitweg-ID for German public buyers; Peppol requires BT-10 or BT-13).',
    profile.startsWith('xrechnung') || (profile === 'peppol-bis-3' && !has(inv.details?.order_reference)));

  // ---- lines ---------------------------------------------------------------------------------------------------
  need(inv.line_items.length > 0, 'lines', 'BG-25', 'invoice', 'The invoice has no lines.');
  const rate = Number(inv.tax_percent) || 0;
  const distinctRates = new Set((inv.tax_breakdown ?? []).map((l) => Number(l.rate_percent)).filter((r) => r > 0));
  need(distinctRates.size <= 1, 'multi_rate', 'BG-23', 'invoice', 'More than one VAT rate on one invoice is not supported yet.');
  const taxed = rate > 0 && !inv.tax_exempt;
  let category: VatCategory = 'S';
  if (!taxed) {
    const c = inv.details?.vat_category ?? null;
    need(!!c && c !== 'S', 'vat_category', 'BT-151', 'invoice_einvoice',
      'This invoice has no VAT. Choose why: zero-rated (Z), exempt (E), reverse charge (AE), intra-community supply (K), export (G) or outside scope (O).');
    category = c && c !== 'S' ? c : 'Z';
  }
  const ratePercent = taxed ? rate : 0;
  const lines: EInvoiceLine[] = [];
  inv.line_items.forEach((li, i) => {
    const n = i + 1;
    need(has(li.description), `line_${n}_name`, 'BT-153', 'invoice', `Line ${n} has no description.`);
    const net = lineNetMinor(Number(li.quantity), Number(li.unit_price_cents));
    if (net === null) need(false, `line_${n}_amount`, 'BT-131', 'invoice', `Line ${n}: quantity has more than 4 decimals or the price is not a whole number of cents.`);
    need(Number(li.unit_price_cents) >= 0, `line_${n}_price`, 'BT-146', 'invoice', `Line ${n}: a negative unit price is not allowed (BR-27). Use a negative quantity.`);
    lines.push({
      id: String(n), name: t(li.description), quantity: Number(li.quantity), unitCode: 'C62',
      unitPriceMinor: Number(li.unit_price_cents), netMinor: net ?? 0, vatCategory: category, vatRatePercent: ratePercent,
    });
  });
  if (lines.length > 0) {
    need(false, 'unit_code_assumed', 'BT-130', 'invoice', 'Invoices carry no unit of measure; every line is sent as unit "C62" (one).', false);
  }

  // ---- totals --------------------------------------------------------------------------------------------------
  const lineNet = lines.reduce((sum, l) => sum + l.netMinor, 0);
  need(lineNet === inv.totals.subtotalCents, 'rounding_mismatch', 'BR-CO-10', 'invoice',
    `Rounding each line gives ${lineNet} but the invoice subtotal is ${inv.totals.subtotalCents} (minor units). EN 16931 requires per-line rounding; adjust the quantities or prices.`);
  const taxMinor = taxed ? Number(divRound(BigInt(lineNet) * BigInt(Math.round(ratePercent * 10000)), 1000000n)) : 0;
  need(taxMinor === inv.totals.taxCents, 'tax_mismatch', 'BR-CO-17', 'invoice',
    `Computed VAT ${taxMinor} differs from the invoice tax ${inv.totals.taxCents} (minor units).`);

  const reason = t(inv.details?.exemption_reason);
  const reasonCode = t(inv.details?.exemption_reason_code);
  if (!taxed && ['E', 'AE', 'K', 'G', 'O'].includes(category)) {
    need(has(reason) || has(reasonCode), 'exemption_reason', 'BT-120', 'invoice_einvoice', 'An exemption/reverse-charge reason (text or VATEX code) is required.');
  }
  if (['AE', 'K'].includes(category)) need(has(bd.vat_id), 'buyer_vat', 'BT-48', 'customer_einvoice', 'The buyer VAT id is required for reverse charge / intra-community supply.');
  if (category === 'K') need(delivery !== null, 'delivery_date_k', 'BT-72', 'invoice_einvoice', 'A delivery date is required for intra-community supply.');
  if (['S', 'Z', 'E', 'AE', 'K', 'G'].includes(category)) {
    need(has(sellerVat) || has(sp.tax_registration_id), 'seller_vat', 'BT-31', 'seller_profile', 'Seller VAT id (or national tax number) is required.');
  }

  const breakdown: EInvoiceVatBreakdown[] = lines.length === 0 ? [] : [{
    category, ratePercent, basisMinor: lineNet, taxMinor,
    exemptionReason: reason || undefined, exemptionReasonCode: reasonCode || undefined,
  }];

  // ---- payment -------------------------------------------------------------------------------------------------
  const meansCode = t(sp.payment_means_code) || '58';
  const iban = t(sp.iban).replace(/\s+/g, '').toUpperCase();
  need(has(iban), 'iban', 'BT-84', 'seller_profile', 'Seller IBAN is required for credit-transfer payment (XRechnung BR-DE-1 / BR-61).', profile.startsWith('xrechnung') || ['30', '58'].includes(meansCode));

  const blocking = issues.some((i) => i.blocking);
  if (blocking || issueDate === null) return { document: null, issues };

  const addr = (street: string, extra: string, city: string, postal: string, sub: string, country: string): EInvoiceAddress => ({
    street, additionalStreet: extra || undefined, city, postalCode: postal, countrySubdivision: sub || undefined, country,
  });
  const document: EInvoiceDocument = {
    number: t(inv.invoice_number), typeCode: '380', issueDate, dueDate: due ?? undefined, deliveryDate: delivery ?? undefined,
    currency, buyerReference: buyerReference || undefined, orderReference: t(inv.details?.order_reference) || undefined,
    note: t(inv.notes) || undefined, paymentTerms: t(inv.details?.payment_terms) || undefined,
    seller: {
      name: sellerName, legalName: sellerName,
      address: addr(t(sp.street), t(sp.additional_street), t(sp.city), t(sp.postal_code), t(sp.country_subdivision), sellerCountry),
      vatId: sellerVat || undefined, taxRegistrationId: t(sp.tax_registration_id) || undefined,
      legalRegistrationId: t(sp.legal_registration_id) || undefined, legalRegistrationScheme: t(sp.legal_registration_scheme) || undefined,
      endpoint: sellerEndpoint,
      contact: { name: t(sp.contact_name) || undefined, phone: t(sp.contact_phone) || undefined, email: t(sp.contact_email) || undefined },
    },
    buyer: {
      name: buyerName,
      address: addr(t(bd.street), t(bd.additional_street), t(bd.city), t(bd.postal_code), t(bd.country_subdivision), buyerCountry),
      vatId: t(bd.vat_id) || undefined, legalRegistrationId: t(bd.legal_registration_id) || undefined,
      legalRegistrationScheme: t(bd.legal_registration_scheme) || undefined, endpoint: buyerEndpoint,
      contact: { name: t(bd.contact_name) || undefined, phone: t(bd.contact_phone) || undefined },
    },
    lines, vatBreakdown: breakdown,
    payment: has(iban) ? { meansCode, iban, bic: t(sp.bic) || undefined, accountName: t(sp.account_name) || undefined, reference: t(inv.invoice_number) } : undefined,
    totals: {
      lineNetMinor: lineNet, taxBasisMinor: lineNet, taxMinor, grandMinor: lineNet + taxMinor, prepaidMinor: 0, dueMinor: lineNet + taxMinor,
    },
  };
  return { document, issues };
}

/** What the UI shows first: every missing/suspect field, blocking ones first. Pure and side-effect free. */
export function assessEInvoiceReadiness(input: BuildInput, profile: EInvoiceProfile): {
  ready: boolean; blocking: Issue[]; warnings: Issue[]; euBuyer: boolean;
} {
  const { issues } = buildEInvoice(input, profile);
  const blocking = issues.filter((i) => i.blocking);
  const warnings = issues.filter((i) => !i.blocking);
  const bc = (input.buyer.details?.country ?? '').trim().toUpperCase();
  return { ready: blocking.length === 0, blocking, warnings, euBuyer: EU_COUNTRIES.includes(bc) };
}
