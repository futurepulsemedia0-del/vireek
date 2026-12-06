// Shapes of the rows the mapper reads. They mirror columns that exist today (invoices, customers,
// business_regional_settings, profiles.company_name) plus the new e-invoicing tables from
// supabase/migrations/20290312000000_einvoicing_foundation.sql. Everything the new tables add is optional here:
// a missing value becomes an Issue, never a guess.
import type { VatCategory } from './types.ts';

export interface SellerSource {
  /** profiles.company_name (existing). Used only as a fallback for the legal name. */
  companyName?: string | null;
  /** business_regional_settings.tax_id (existing). Used only as a fallback for the VAT id. */
  regionalTaxId?: string | null;
  /** business_regional_settings.country (existing). */
  regionalCountry?: string | null;
  /** einvoice_seller_profiles row (new). */
  profile?: {
    legal_name?: string | null;
    street?: string | null;
    additional_street?: string | null;
    postal_code?: string | null;
    city?: string | null;
    country_subdivision?: string | null;
    country?: string | null;
    vat_id?: string | null;
    tax_registration_id?: string | null;
    legal_registration_id?: string | null;
    legal_registration_scheme?: string | null;
    endpoint_scheme?: string | null;
    endpoint_id?: string | null;
    contact_name?: string | null;
    contact_phone?: string | null;
    contact_email?: string | null;
    iban?: string | null;
    bic?: string | null;
    account_name?: string | null;
    payment_means_code?: string | null;
  } | null;
}

export interface BuyerSource {
  /** invoices.customer_name / customer_email (existing). */
  name: string;
  email?: string | null;
  /** einvoice_buyer_details row (new). */
  details?: {
    legal_name?: string | null;
    street?: string | null;
    additional_street?: string | null;
    postal_code?: string | null;
    city?: string | null;
    country_subdivision?: string | null;
    country?: string | null;
    vat_id?: string | null;
    legal_registration_id?: string | null;
    legal_registration_scheme?: string | null;
    endpoint_scheme?: string | null;
    endpoint_id?: string | null;
    buyer_reference?: string | null;
    contact_name?: string | null;
    contact_phone?: string | null;
  } | null;
}

export interface InvoiceSource {
  invoice_number: string | null;
  status: string;
  currency?: string | null;
  /** Business default currency when invoices.currency is NULL (business_regional_settings.currency). */
  defaultCurrency?: string | null;
  line_items: { description: string; quantity: number; unit_price_cents: number }[];
  tax_percent: number;
  tax_exempt?: boolean;
  tax_breakdown?: { rate_percent: number }[];
  promo_discount_cents?: number;
  due_date?: string | null;
  notes?: string | null;
  sent_at?: string | null;
  created_at: string;
  /** From invoiceTotalsSqlParity(): the totals the ledger, PDF and payments already agree on. */
  totals: { subtotalCents: number; taxCents: number; totalCents: number };
  /** einvoice_invoice_details row (new). */
  details?: {
    issue_date?: string | null;
    delivery_date?: string | null;
    buyer_reference?: string | null;
    order_reference?: string | null;
    vat_category?: VatCategory | null;
    exemption_reason?: string | null;
    exemption_reason_code?: string | null;
    payment_terms?: string | null;
  } | null;
}

export interface BuildInput {
  seller: SellerSource;
  buyer: BuyerSource;
  invoice: InvoiceSource;
}
