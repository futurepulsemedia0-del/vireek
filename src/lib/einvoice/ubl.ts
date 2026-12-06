// UBL 2.1 Invoice serializer: Peppol BIS Billing 3.0 and XRechnung (UBL). Element order follows the UBL sequence.
import type { EInvoiceAddress, EInvoiceDocument, EInvoiceParty } from './types.ts';
import { el, money, pct, qty, render, txt, type Node } from './xml.ts';

export const CUSTOMIZATION_ID: Readonly<Record<'peppol-bis-3' | 'xrechnung-ubl', string>> = {
  'peppol-bis-3': 'urn:cen.eu:en16931:2017#compliant#urn:fdc:peppol.eu:2017:poacc:billing:3.0',
  'xrechnung-ubl': 'urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0',
};
const PROFILE_ID = 'urn:fdc:peppol.eu:2017:poacc:billing:01:1.0';

function postal(a: EInvoiceAddress): Node {
  return el('cac:PostalAddress', undefined,
    txt('cbc:StreetName', a.street), a.additionalStreet && txt('cbc:AdditionalStreetName', a.additionalStreet),
    txt('cbc:CityName', a.city), txt('cbc:PostalZone', a.postalCode),
    a.countrySubdivision && txt('cbc:CountrySubentity', a.countrySubdivision),
    el('cac:Country', undefined, txt('cbc:IdentificationCode', a.country)));
}

function party(p: EInvoiceParty, kind: 'seller' | 'buyer'): Node {
  const contact = p.contact;
  const hasContact = !!contact && (contact.name || contact.phone || contact.email);
  return el('cac:Party', undefined,
    p.endpoint && txt('cbc:EndpointID', p.endpoint.id, { schemeID: p.endpoint.scheme }),
    el('cac:PartyName', undefined, txt('cbc:Name', p.name)),
    postal(p.address),
    p.vatId && el('cac:PartyTaxScheme', undefined, txt('cbc:CompanyID', p.vatId), el('cac:TaxScheme', undefined, txt('cbc:ID', 'VAT'))),
    kind === 'seller' && !p.vatId && p.taxRegistrationId && el('cac:PartyTaxScheme', undefined, txt('cbc:CompanyID', p.taxRegistrationId), el('cac:TaxScheme', undefined, txt('cbc:ID', 'TAX'))),
    el('cac:PartyLegalEntity', undefined,
      txt('cbc:RegistrationName', p.legalName ?? p.name),
      p.legalRegistrationId && txt('cbc:CompanyID', p.legalRegistrationId, p.legalRegistrationScheme ? { schemeID: p.legalRegistrationScheme } : undefined)),
    hasContact && el('cac:Contact', undefined,
      contact?.name && txt('cbc:Name', contact.name),
      contact?.phone && txt('cbc:Telephone', contact.phone),
      contact?.email && txt('cbc:ElectronicMail', contact.email)));
}

export function toUbl(doc: EInvoiceDocument, profile: 'peppol-bis-3' | 'xrechnung-ubl'): string {
  const cur = { currencyID: doc.currency };
  const root = el('Invoice', {
    xmlns: 'urn:oasis:names:specification:ubl:schema:xsd:Invoice-2',
    'xmlns:cac': 'urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2',
    'xmlns:cbc': 'urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2',
  },
  txt('cbc:CustomizationID', CUSTOMIZATION_ID[profile]),
  txt('cbc:ProfileID', PROFILE_ID),
  txt('cbc:ID', doc.number),
  txt('cbc:IssueDate', doc.issueDate),
  doc.dueDate && txt('cbc:DueDate', doc.dueDate),
  txt('cbc:InvoiceTypeCode', doc.typeCode),
  doc.note && txt('cbc:Note', doc.note),
  txt('cbc:DocumentCurrencyCode', doc.currency),
  doc.buyerReference && txt('cbc:BuyerReference', doc.buyerReference),
  doc.orderReference && el('cac:OrderReference', undefined, txt('cbc:ID', doc.orderReference)),
  el('cac:AccountingSupplierParty', undefined, party(doc.seller, 'seller')),
  el('cac:AccountingCustomerParty', undefined, party(doc.buyer, 'buyer')),
  doc.deliveryDate && el('cac:Delivery', undefined, txt('cbc:ActualDeliveryDate', doc.deliveryDate)),
  doc.payment && el('cac:PaymentMeans', undefined,
    txt('cbc:PaymentMeansCode', doc.payment.meansCode),
    doc.payment.reference && txt('cbc:PaymentID', doc.payment.reference),
    doc.payment.iban && el('cac:PayeeFinancialAccount', undefined,
      txt('cbc:ID', doc.payment.iban), doc.payment.accountName && txt('cbc:Name', doc.payment.accountName),
      doc.payment.bic && el('cac:FinancialInstitutionBranch', undefined, txt('cbc:ID', doc.payment.bic)))),
  doc.paymentTerms && el('cac:PaymentTerms', undefined, txt('cbc:Note', doc.paymentTerms)),
  el('cac:TaxTotal', undefined,
    txt('cbc:TaxAmount', money(doc.totals.taxMinor), cur),
    ...doc.vatBreakdown.map((v) => el('cac:TaxSubtotal', undefined,
      txt('cbc:TaxableAmount', money(v.basisMinor), cur), txt('cbc:TaxAmount', money(v.taxMinor), cur),
      el('cac:TaxCategory', undefined,
        txt('cbc:ID', v.category), txt('cbc:Percent', pct(v.ratePercent)),
        v.exemptionReasonCode && txt('cbc:TaxExemptionReasonCode', v.exemptionReasonCode),
        v.exemptionReason && txt('cbc:TaxExemptionReason', v.exemptionReason),
        el('cac:TaxScheme', undefined, txt('cbc:ID', 'VAT')))))),
  el('cac:LegalMonetaryTotal', undefined,
    txt('cbc:LineExtensionAmount', money(doc.totals.lineNetMinor), cur),
    txt('cbc:TaxExclusiveAmount', money(doc.totals.taxBasisMinor), cur),
    txt('cbc:TaxInclusiveAmount', money(doc.totals.grandMinor), cur),
    doc.totals.prepaidMinor !== 0 && txt('cbc:PrepaidAmount', money(doc.totals.prepaidMinor), cur),
    txt('cbc:PayableAmount', money(doc.totals.dueMinor), cur)),
  ...doc.lines.map((l) => el('cac:InvoiceLine', undefined,
    txt('cbc:ID', l.id),
    txt('cbc:InvoicedQuantity', qty(l.quantity), { unitCode: l.unitCode }),
    txt('cbc:LineExtensionAmount', money(l.netMinor), cur),
    el('cac:Item', undefined,
      txt('cbc:Name', l.name),
      el('cac:ClassifiedTaxCategory', undefined, txt('cbc:ID', l.vatCategory), txt('cbc:Percent', pct(l.vatRatePercent)), el('cac:TaxScheme', undefined, txt('cbc:ID', 'VAT')))),
    el('cac:Price', undefined, txt('cbc:PriceAmount', money(l.unitPriceMinor), cur)))));
  return `<?xml version="1.0" encoding="UTF-8"?>\n${render(root)}`;
}
