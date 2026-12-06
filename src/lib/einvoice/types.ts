// EN 16931 canonical model used by every e-invoice syntax serializer.
// Money is ALWAYS integer minor units (cents). Dates are ISO `YYYY-MM-DD`. No floats are used for amounts.
// BT-/BG- numbers refer to the EN 16931-1 semantic model.

export type EInvoiceProfile =
  | 'xrechnung-cii' // XRechnung (CII syntax)
  | 'xrechnung-ubl' // XRechnung (UBL syntax)
  | 'facturx-en16931' // Factur-X / ZUGFeRD, profile EN 16931 (XML part only)
  | 'peppol-bis-3'; // Peppol BIS Billing 3.0 (UBL)

export type VatCategory = 'S' | 'Z' | 'E' | 'AE' | 'K' | 'G' | 'O';

export interface EInvoiceAddress {
  street: string; // BT-35 / BT-50
  additionalStreet?: string; // BT-36 / BT-51
  city: string; // BT-37 / BT-52
  postalCode: string; // BT-38 / BT-53
  countrySubdivision?: string; // BT-39 / BT-54
  country: string; // BT-40 / BT-55 (ISO 3166-1 alpha-2)
}

export interface EInvoiceEndpoint {
  /** Electronic address scheme (EAS code list), e.g. EM (e-mail), 0204 (Leitweg-ID), 9930 (DE VAT). */
  scheme: string;
  id: string;
}

export interface EInvoiceSeller {
  name: string; // BT-27
  legalName?: string; // BT-27 registration name (defaults to name)
  address: EInvoiceAddress;
  vatId?: string; // BT-31
  taxRegistrationId?: string; // BT-32 (national tax number)
  legalRegistrationId?: string; // BT-30
  legalRegistrationScheme?: string; // BT-30 scheme id (ICD)
  endpoint?: EInvoiceEndpoint; // BT-34
  contact: { name?: string; phone?: string; email?: string }; // BG-6
}

export interface EInvoiceBuyer {
  name: string; // BT-44
  legalName?: string; // BT-44 registration name (defaults to name)
  taxRegistrationId?: undefined; // buyers carry no BT-32; kept so party code can read it uniformly
  address: EInvoiceAddress;
  vatId?: string; // BT-48
  legalRegistrationId?: string; // BT-47
  legalRegistrationScheme?: string;
  endpoint?: EInvoiceEndpoint; // BT-49
  contact?: { name?: string; phone?: string; email?: string }; // BG-9
}

export interface EInvoiceLine {
  id: string; // BT-126
  name: string; // BT-153
  quantity: number; // BT-129 (decimal, up to 4 dp)
  unitCode: string; // BT-130 (UN/ECE Rec. 20/21)
  unitPriceMinor: number; // BT-146 (net, per unit)
  netMinor: number; // BT-131
  vatCategory: VatCategory; // BT-151
  vatRatePercent: number; // BT-152
}

export interface EInvoiceVatBreakdown {
  category: VatCategory; // BT-118
  ratePercent: number; // BT-119
  basisMinor: number; // BT-116
  taxMinor: number; // BT-117
  exemptionReason?: string; // BT-120
  exemptionReasonCode?: string; // BT-121 (VATEX)
}

export interface EInvoicePayment {
  meansCode: string; // BT-81 (58 = SEPA credit transfer, 30 = credit transfer)
  iban?: string; // BT-84
  bic?: string; // BT-86
  accountName?: string; // BT-85
  reference?: string; // BT-83
}

export interface EInvoiceDocument {
  number: string; // BT-1
  typeCode: '380' | '381'; // BT-3 (380 invoice, 381 credit note) - only 380 is produced today
  issueDate: string; // BT-2
  dueDate?: string; // BT-9
  deliveryDate?: string; // BT-72
  currency: string; // BT-5
  buyerReference?: string; // BT-10
  orderReference?: string; // BT-13
  note?: string; // BT-22
  paymentTerms?: string; // BT-20
  seller: EInvoiceSeller;
  buyer: EInvoiceBuyer;
  lines: EInvoiceLine[];
  vatBreakdown: EInvoiceVatBreakdown[];
  payment?: EInvoicePayment;
  totals: {
    lineNetMinor: number; // BT-106
    taxBasisMinor: number; // BT-109
    taxMinor: number; // BT-110
    grandMinor: number; // BT-112
    prepaidMinor: number; // BT-113
    dueMinor: number; // BT-115
  };
}

export interface Issue {
  /** Stable code, safe to switch on. */
  code: string;
  /** EN 16931 term (BT-/BG-) or country rule (BR-DE-) the issue relates to. */
  ref: string;
  /** Where the user fixes it, in Vireek terms. */
  source: 'seller_profile' | 'customer_einvoice' | 'invoice_einvoice' | 'invoice' | 'regional_settings';
  message: string;
  blocking: boolean;
}

export type EInvoiceParty = EInvoiceSeller | EInvoiceBuyer;
