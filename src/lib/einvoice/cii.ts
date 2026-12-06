// UN/CEFACT Cross Industry Invoice D16B serializer: XRechnung (CII) and Factur-X / ZUGFeRD profile EN 16931.
// Element ORDER follows the CII schema sequences; the XSD is order-sensitive.
import type { EInvoiceDocument, EInvoiceProfile, EInvoiceAddress } from './types.ts';
import { el, elKeep, money, pct, qty, render, txt, ymd, type Node } from './xml.ts';

export const GUIDELINE_ID: Readonly<Record<'xrechnung-cii' | 'facturx-en16931', string>> = {
  'xrechnung-cii': 'urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0',
  'facturx-en16931': 'urn:cen.eu:en16931:2017',
};

const date = (d: string): Node => ({ tag: 'udt:DateTimeString', attrs: { format: '102' }, text: ymd(d) });

function address(a: EInvoiceAddress): Node {
  return el('ram:PostalTradeAddress', undefined,
    txt('ram:PostcodeCode', a.postalCode), txt('ram:LineOne', a.street),
    a.additionalStreet && txt('ram:LineTwo', a.additionalStreet),
    txt('ram:CityName', a.city), txt('ram:CountryID', a.country),
    a.countrySubdivision && txt('ram:CountrySubDivisionName', a.countrySubdivision));
}

export function toCii(doc: EInvoiceDocument, profile: 'xrechnung-cii' | 'facturx-en16931'): string {
  const cur = { currencyID: doc.currency };
  const seller = doc.seller;
  const buyer = doc.buyer;
  const root = el('rsm:CrossIndustryInvoice', {
    'xmlns:rsm': 'urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100',
    'xmlns:ram': 'urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100',
    'xmlns:udt': 'urn:un:unece:uncefact:data:standard:UnqualifiedDataType:100',
    'xmlns:qdt': 'urn:un:unece:uncefact:data:standard:QualifiedDataType:100',
    'xmlns:xs': 'http://www.w3.org/2001/XMLSchema',
  },
  el('rsm:ExchangedDocumentContext', undefined,
    profile === 'xrechnung-cii' && el('ram:BusinessProcessSpecifiedDocumentContextParameter', undefined, txt('ram:ID', 'urn:fdc:peppol.eu:2017:poacc:billing:01:1.0')),
    el('ram:GuidelineSpecifiedDocumentContextParameter', undefined, txt('ram:ID', GUIDELINE_ID[profile]))),
  el('rsm:ExchangedDocument', undefined,
    txt('ram:ID', doc.number), txt('ram:TypeCode', doc.typeCode),
    el('ram:IssueDateTime', undefined, date(doc.issueDate)),
    doc.note && el('ram:IncludedNote', undefined, txt('ram:Content', doc.note))),
  el('rsm:SupplyChainTradeTransaction', undefined,
    ...doc.lines.map((l) => el('ram:IncludedSupplyChainTradeLineItem', undefined,
      el('ram:AssociatedDocumentLineDocument', undefined, txt('ram:LineID', l.id)),
      el('ram:SpecifiedTradeProduct', undefined, txt('ram:Name', l.name)),
      el('ram:SpecifiedLineTradeAgreement', undefined, el('ram:NetPriceProductTradePrice', undefined, txt('ram:ChargeAmount', money(l.unitPriceMinor)))),
      el('ram:SpecifiedLineTradeDelivery', undefined, txt('ram:BilledQuantity', qty(l.quantity), { unitCode: l.unitCode })),
      el('ram:SpecifiedLineTradeSettlement', undefined,
        el('ram:ApplicableTradeTax', undefined, txt('ram:TypeCode', 'VAT'), txt('ram:CategoryCode', l.vatCategory), txt('ram:RateApplicablePercent', pct(l.vatRatePercent))),
        el('ram:SpecifiedTradeSettlementLineMonetarySummation', undefined, txt('ram:LineTotalAmount', money(l.netMinor))))))
    ,
    el('ram:ApplicableHeaderTradeAgreement', undefined,
      doc.buyerReference && txt('ram:BuyerReference', doc.buyerReference),
      el('ram:SellerTradeParty', undefined,
        txt('ram:Name', seller.name),
        seller.legalRegistrationId && el('ram:SpecifiedLegalOrganization', undefined, txt('ram:ID', seller.legalRegistrationId, seller.legalRegistrationScheme ? { schemeID: seller.legalRegistrationScheme } : undefined)),
        el('ram:DefinedTradeContact', undefined,
          seller.contact.name && txt('ram:PersonName', seller.contact.name),
          seller.contact.phone && el('ram:TelephoneUniversalCommunication', undefined, txt('ram:CompleteNumber', seller.contact.phone)),
          seller.contact.email && el('ram:EmailURIUniversalCommunication', undefined, txt('ram:URIID', seller.contact.email))),
        address(seller.address),
        seller.endpoint && el('ram:URIUniversalCommunication', undefined, txt('ram:URIID', seller.endpoint.id, { schemeID: seller.endpoint.scheme })),
        seller.vatId && el('ram:SpecifiedTaxRegistration', undefined, txt('ram:ID', seller.vatId, { schemeID: 'VA' })),
        seller.taxRegistrationId && el('ram:SpecifiedTaxRegistration', undefined, txt('ram:ID', seller.taxRegistrationId, { schemeID: 'FC' }))),
      el('ram:BuyerTradeParty', undefined,
        txt('ram:Name', buyer.name),
        buyer.legalRegistrationId && el('ram:SpecifiedLegalOrganization', undefined, txt('ram:ID', buyer.legalRegistrationId, buyer.legalRegistrationScheme ? { schemeID: buyer.legalRegistrationScheme } : undefined)),
        buyer.contact && (buyer.contact.name || buyer.contact.phone) ? el('ram:DefinedTradeContact', undefined,
          buyer.contact.name && txt('ram:PersonName', buyer.contact.name),
          buyer.contact.phone && el('ram:TelephoneUniversalCommunication', undefined, txt('ram:CompleteNumber', buyer.contact.phone))) : null,
        address(buyer.address),
        buyer.endpoint && el('ram:URIUniversalCommunication', undefined, txt('ram:URIID', buyer.endpoint.id, { schemeID: buyer.endpoint.scheme })),
        buyer.vatId && el('ram:SpecifiedTaxRegistration', undefined, txt('ram:ID', buyer.vatId, { schemeID: 'VA' }))),
      doc.orderReference && el('ram:BuyerOrderReferencedDocument', undefined, txt('ram:IssuerAssignedID', doc.orderReference))),
    elKeep('ram:ApplicableHeaderTradeDelivery', undefined,
      doc.deliveryDate && el('ram:ActualDeliverySupplyChainEvent', undefined, el('ram:OccurrenceDateTime', undefined, date(doc.deliveryDate)))),
    el('ram:ApplicableHeaderTradeSettlement', undefined,
      doc.payment?.reference && txt('ram:PaymentReference', doc.payment.reference),
      txt('ram:InvoiceCurrencyCode', doc.currency),
      doc.payment && el('ram:SpecifiedTradeSettlementPaymentMeans', undefined,
        txt('ram:TypeCode', doc.payment.meansCode),
        doc.payment.iban && el('ram:PayeePartyCreditorFinancialAccount', undefined,
          txt('ram:IBANID', doc.payment.iban), doc.payment.accountName && txt('ram:AccountName', doc.payment.accountName)),
        doc.payment.bic && el('ram:PayeeSpecifiedCreditorFinancialInstitution', undefined, txt('ram:BICID', doc.payment.bic))),
      ...doc.vatBreakdown.map((v) => el('ram:ApplicableTradeTax', undefined,
        txt('ram:CalculatedAmount', money(v.taxMinor)), txt('ram:TypeCode', 'VAT'),
        v.exemptionReason && txt('ram:ExemptionReason', v.exemptionReason),
        txt('ram:BasisAmount', money(v.basisMinor)), txt('ram:CategoryCode', v.category),
        v.exemptionReasonCode && txt('ram:ExemptionReasonCode', v.exemptionReasonCode),
        txt('ram:RateApplicablePercent', pct(v.ratePercent)))),
      (doc.paymentTerms || doc.dueDate) && el('ram:SpecifiedTradePaymentTerms', undefined,
        doc.paymentTerms && txt('ram:Description', doc.paymentTerms),
        doc.dueDate && el('ram:DueDateDateTime', undefined, date(doc.dueDate))),
      el('ram:SpecifiedTradeSettlementHeaderMonetarySummation', undefined,
        txt('ram:LineTotalAmount', money(doc.totals.lineNetMinor)),
        txt('ram:TaxBasisTotalAmount', money(doc.totals.taxBasisMinor)),
        txt('ram:TaxTotalAmount', money(doc.totals.taxMinor), cur),
        txt('ram:GrandTotalAmount', money(doc.totals.grandMinor)),
        doc.totals.prepaidMinor !== 0 && txt('ram:TotalPrepaidAmount', money(doc.totals.prepaidMinor)),
        txt('ram:DuePayableAmount', money(doc.totals.dueMinor))))));
  return `<?xml version="1.0" encoding="UTF-8"?>\n${render(root)}`;
}

export type { EInvoiceProfile };
