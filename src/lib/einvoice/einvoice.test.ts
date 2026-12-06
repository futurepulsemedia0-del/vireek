import { describe, expect, it } from 'vitest';
import { assessEInvoiceReadiness, buildEInvoice, generateEInvoice, validateDocument, type BuildInput } from './index.ts';
import { ibanValid } from './validate.ts';
import { lineNetMinor } from './build.ts';
import { esc, money, qty } from './xml.ts';
import { deliveryIdempotencyKey, stubProvider } from './provider.ts';

function fixture(over: Partial<BuildInput['invoice']> = {}): BuildInput {
  return {
    seller: {
      companyName: 'Muster Haustechnik GmbH', regionalTaxId: 'DE123456789',
      profile: {
        street: 'Hauptstrasse 1', postal_code: '90402', city: 'Nuernberg', country: 'DE',
        contact_name: 'Erika Muster', contact_phone: '+49 911 1234567', contact_email: 'rechnung@muster.example',
        endpoint_scheme: 'EM', endpoint_id: 'rechnung@muster.example', iban: 'DE89 3704 0044 0532 0130 00',
      },
    },
    buyer: {
      name: 'Beispiel AG', email: 'ap@beispiel.example',
      details: { street: 'Marktplatz 5', postal_code: '10115', city: 'Berlin', country: 'DE', buyer_reference: '04011000-12345-34', vat_id: 'DE987654321' },
    },
    invoice: {
      invoice_number: 'INV-0001', status: 'sent', currency: 'EUR', due_date: '2029-04-15', sent_at: '2029-03-15T10:00:00Z',
      created_at: '2029-03-14T10:00:00Z', tax_percent: 19,
      line_items: [{ description: 'Wartung Heizung', quantity: 2, unit_price_cents: 5000 }, { description: 'Material', quantity: 1.5, unit_price_cents: 1001 }],
      totals: { subtotalCents: 11502, taxCents: 2185, totalCents: 13687 },
      ...over,
    },
  };
}

describe('helpers', () => {
  it('formats money exactly', () => {
    expect(money(5)).toBe('0.05');
    expect(money(123450)).toBe('1234.50');
    expect(money(-250)).toBe('-2.50');
  });
  it('formats quantities without trailing zeros', () => {
    expect(qty(2)).toBe('2');
    expect(qty(1.25)).toBe('1.25');
  });
  it('escapes XML and strips illegal control characters', () => {
    expect(esc('a & b < c "d"\u0000\u0008')).toBe('a &amp; b &lt; c &quot;d&quot;');
  });
  it('rounds line amounts half away from zero', () => {
    expect(lineNetMinor(1.5, 1001)).toBe(1502); // 1501.5
    expect(lineNetMinor(-1.5, 1001)).toBe(-1502);
    expect(lineNetMinor(1.00001, 100)).toBeNull();
  });
  it('checks IBAN checksums', () => {
    expect(ibanValid('DE89 3704 0044 0532 0130 00')).toBe(true);
    expect(ibanValid('DE89 3704 0044 0532 0130 01')).toBe(false);
  });
});

describe('readiness (missing fields first)', () => {
  it('is ready for a complete German invoice', () => {
    const r = assessEInvoiceReadiness(fixture(), 'xrechnung-cii');
    expect(r.blocking).toEqual([]);
    expect(r.ready).toBe(true);
    expect(r.euBuyer).toBe(true);
  });
  it('lists what a bare existing invoice is missing, with sources', () => {
    const bare: BuildInput = {
      seller: { companyName: 'Acme', regionalCountry: 'DE' },
      buyer: { name: 'Kunde', email: null },
      invoice: { ...fixture().invoice, details: null },
    };
    const r = assessEInvoiceReadiness(bare, 'xrechnung-cii');
    const codes = r.blocking.map((i) => i.code);
    for (const c of ['seller_street', 'seller_city', 'seller_postal', 'buyer_street', 'buyer_city', 'buyer_postal', 'buyer_country', 'buyer_endpoint', 'buyer_reference', 'iban', 'seller_contact_email']) {
      expect(codes).toContain(c);
    }
    expect(r.ready).toBe(false);
    expect(r.blocking.every((i) => i.ref.length > 0 && i.source.length > 0)).toBe(true);
  });
  it('warns, without blocking, about assumed issue date and unit code', () => {
    const r = assessEInvoiceReadiness(fixture(), 'facturx-en16931');
    const w = r.warnings.map((i) => i.code);
    expect(w).toContain('issue_date_assumed');
    expect(w).toContain('unit_code_assumed');
  });
  it('blocks drafts, void invoices and promo discounts', () => {
    expect(assessEInvoiceReadiness(fixture({ status: 'draft' }), 'peppol-bis-3').ready).toBe(false);
    expect(assessEInvoiceReadiness(fixture({ status: 'void' }), 'peppol-bis-3').ready).toBe(false);
    expect(assessEInvoiceReadiness(fixture({ promo_discount_cents: 100 }), 'peppol-bis-3').ready).toBe(false);
  });
  it('blocks when per-line rounding disagrees with the invoice subtotal', () => {
    const r = assessEInvoiceReadiness(fixture({ totals: { subtotalCents: 11501, taxCents: 2185, totalCents: 13686 } }), 'peppol-bis-3');
    expect(r.blocking.map((i) => i.code)).toContain('rounding_mismatch');
  });
  it('requires a VAT category and reason when there is no VAT', () => {
    const base = fixture({ tax_percent: 0, totals: { subtotalCents: 11502, taxCents: 0, totalCents: 11502 } });
    expect(assessEInvoiceReadiness(base, 'peppol-bis-3').blocking.map((i) => i.code)).toContain('vat_category');
    const ae = fixture({ tax_percent: 0, totals: { subtotalCents: 11502, taxCents: 0, totalCents: 11502 }, details: { vat_category: 'AE' } });
    expect(assessEInvoiceReadiness(ae, 'peppol-bis-3').blocking.map((i) => i.code)).toContain('exemption_reason');
    ae.invoice.details = { vat_category: 'AE', exemption_reason: 'Reverse charge' };
    expect(assessEInvoiceReadiness(ae, 'peppol-bis-3').ready).toBe(true);
  });
  it('never takes the seller VAT id from the buyer', () => {
    const f = fixture();
    f.seller.regionalTaxId = null;
    expect(assessEInvoiceReadiness(f, 'peppol-bis-3').blocking.map((i) => i.code)).toContain('seller_vat');
  });
});

describe('document + validation', () => {
  it('computes consistent EN 16931 totals', () => {
    const { document } = buildEInvoice(fixture(), 'xrechnung-cii');
    expect(document?.totals).toEqual({ lineNetMinor: 11502, taxBasisMinor: 11502, taxMinor: 2185, grandMinor: 13687, prepaidMinor: 0, dueMinor: 13687 });
    expect(validateDocument(document!, 'xrechnung-cii')).toEqual([]);
  });
  it('detects tampered totals', () => {
    const { document } = buildEInvoice(fixture(), 'peppol-bis-3');
    document!.totals.grandMinor += 1;
    expect(validateDocument(document!, 'peppol-bis-3').map((i) => i.code)).toContain('BR-CO-15');
  });
  it('detects a bad IBAN', () => {
    const f = fixture();
    f.seller.profile!.iban = 'DE89370400440532013001';
    expect(generateEInvoice(f, 'xrechnung-cii').xml).toBeNull();
  });
});

describe('serializers', () => {
  it('CII XRechnung has the XRechnung guideline id, ordered sections and exact amounts', () => {
    const { xml } = generateEInvoice(fixture(), 'xrechnung-cii');
    expect(xml).toContain('urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0');
    expect(xml).toContain('<ram:BuyerReference>04011000-12345-34</ram:BuyerReference>');
    expect(xml).toContain('<ram:DuePayableAmount>136.87</ram:DuePayableAmount>');
    expect(xml).toContain('<ram:IBANID>DE89370400440532013000</ram:IBANID>');
    const order = ['ExchangedDocumentContext', 'ExchangedDocument', 'SupplyChainTradeTransaction', 'ApplicableHeaderTradeAgreement', 'ApplicableHeaderTradeDelivery', 'ApplicableHeaderTradeSettlement'];
    const idx = order.map((n) => xml!.search(new RegExp(`<${n.startsWith('Exchanged') || n.startsWith('Supply') ? 'rsm' : 'ram'}:${n}[ />]`)));
    expect(idx.every((i) => i >= 0)).toBe(true);
    expect([...idx].sort((a, b) => a - b)).toEqual(idx);
  });
  it('Factur-X profile uses the EN 16931 guideline and the factur-x.xml name', () => {
    const r = generateEInvoice(fixture(), 'facturx-en16931');
    expect(r.fileName).toBe('factur-x.xml');
    expect(r.xml).toContain('<ram:ID>urn:cen.eu:en16931:2017</ram:ID>');
  });
  it('Peppol BIS UBL carries customization id, endpoints and totals', () => {
    const { xml } = generateEInvoice(fixture(), 'peppol-bis-3');
    expect(xml).toContain('urn:fdc:peppol.eu:2017:poacc:billing:3.0');
    expect(xml).toContain('<cbc:EndpointID schemeID="EM">rechnung@muster.example</cbc:EndpointID>');
    expect(xml).toContain('<cbc:PayableAmount currencyID="EUR">136.87</cbc:PayableAmount>');
  });
  it('returns no XML at all when blocked (never partial output)', () => {
    const f = fixture();
    f.buyer.details = null;
    const r = generateEInvoice(f, 'peppol-bis-3');
    expect(r.xml).toBeNull();
    expect(r.issues.some((i) => i.blocking)).toBe(true);
  });
  it('escapes hostile text in names and notes', () => {
    const f = fixture({ notes: 'x</cbc:Note><evil/>' });
    f.buyer.name = 'A & B <script>';
    const { xml } = generateEInvoice(f, 'peppol-bis-3');
    expect(xml).toContain('A &amp; B &lt;script&gt;');
    expect(xml).not.toContain('<evil/>');
  });
});

describe('provider adapter', () => {
  it('the stub never claims delivery', async () => {
    const r = await stubProvider.send({
      documentId: 'd1', profile: 'peppol-bis-3', xml: '<x/>', sha256: 'a'.repeat(64),
      senderEndpoint: { scheme: 'EM', id: 's@x.y' }, receiverEndpoint: { scheme: 'EM', id: 'r@x.y' }, idempotencyKey: 'k',
    });
    expect(r.status).toBe('not_configured');
  });
  it('idempotency key is stable', () => {
    expect(deliveryIdempotencyKey('d1', { scheme: 'EM', id: 'a@b.c' })).toBe('d1:EM:a@b.c');
  });
});
