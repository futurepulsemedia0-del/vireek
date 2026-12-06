// Supabase access for e-invoicing. Reads are RLS-scoped (user_id = get_account_owner_id()); the explicit
// accountOwnerId filter is defence in depth and matches the rest of the app. Pure logic lives in index.ts.
import { supabase } from '@/lib/supabase';
import { invoiceTotalsSqlParity } from '@/lib/invoiceMoney';
import type { Invoice } from '@/lib/invoices';
import { generateEInvoice, sha256Hex, stubProvider, deliveryIdempotencyKey } from './index.ts';
import type { BuildInput, BuyerSource, EInvoiceProfile, GenerateResult, InvoiceSource, SellerSource } from './index.ts';

export async function loadBuildInput(accountOwnerId: string, invoiceId: string): Promise<BuildInput> {
  const { data: inv, error } = await supabase.from('invoices').select('*').eq('id', invoiceId).eq('user_id', accountOwnerId).maybeSingle();
  if (error) throw error;
  if (!inv) throw new Error('Invoice not found.');
  const invoice = inv as Invoice & { currency?: string | null };

  const [profile, regional, sellerProfile, buyerDetails, invDetails] = await Promise.all([
    supabase.from('profiles').select('company_name').eq('id', accountOwnerId).maybeSingle(),
    supabase.from('business_regional_settings').select('country, currency, tax_id').eq('user_id', accountOwnerId).maybeSingle(),
    supabase.from('einvoice_seller_profiles').select('*').eq('user_id', accountOwnerId).maybeSingle(),
    invoice.customer_id
      ? supabase.from('einvoice_buyer_details').select('*').eq('customer_id', invoice.customer_id).eq('user_id', accountOwnerId).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    supabase.from('einvoice_invoice_details').select('*').eq('invoice_id', invoiceId).eq('user_id', accountOwnerId).maybeSingle(),
  ]);
  for (const r of [profile, regional, sellerProfile, buyerDetails, invDetails]) if (r.error) throw r.error;

  const totals = invoiceTotalsSqlParity(invoice.line_items ?? [], invoice.tax_percent ?? 0);
  const seller: SellerSource = {
    companyName: (profile.data as { company_name?: string } | null)?.company_name ?? null,
    regionalTaxId: (regional.data as { tax_id?: string } | null)?.tax_id ?? null,
    regionalCountry: (regional.data as { country?: string } | null)?.country ?? null,
    profile: sellerProfile.data as SellerSource['profile'],
  };
  const buyer: BuyerSource = { name: invoice.customer_name, email: invoice.customer_email, details: buyerDetails.data as BuyerSource['details'] };
  const source: InvoiceSource = {
    invoice_number: invoice.invoice_number, status: invoice.status, currency: invoice.currency ?? null,
    defaultCurrency: (regional.data as { currency?: string } | null)?.currency ?? null,
    line_items: invoice.line_items ?? [], tax_percent: invoice.tax_percent ?? 0, tax_exempt: invoice.tax_exempt,
    tax_breakdown: invoice.tax_breakdown, promo_discount_cents: invoice.promo_discount_cents,
    due_date: invoice.due_date, notes: invoice.notes, sent_at: invoice.sent_at, created_at: invoice.created_at,
    totals, details: invDetails.data as InvoiceSource['details'],
  };
  return { seller, buyer, invoice: source };
}

export interface ArchivedEInvoice { documentId: string; result: GenerateResult }

/** Generates, archives (idempotent) and records that no provider is configured. Returns xml=null when blocked. */
export async function generateAndArchive(accountOwnerId: string, invoiceId: string, profile: EInvoiceProfile): Promise<ArchivedEInvoice | { documentId: null; result: GenerateResult }> {
  const input = await loadBuildInput(accountOwnerId, invoiceId);
  const result = generateEInvoice(input, profile);
  if (!result.xml) return { documentId: null, result };
  const { data, error } = await supabase.rpc('einvoice_record_document', { p_invoice_id: invoiceId, p_profile: profile, p_xml: result.xml });
  if (error) throw error;
  return { documentId: String(data), result };
}

/** Hands an archived document to the provider adapter. With the stub this only records `not_configured`. */
export async function requestDelivery(documentId: string, xml: string, profile: EInvoiceProfile, input: BuildInput): Promise<string> {
  const sender = input.seller.profile?.endpoint_id && input.seller.profile.endpoint_scheme
    ? { scheme: input.seller.profile.endpoint_scheme, id: input.seller.profile.endpoint_id } : null;
  const receiver = input.buyer.details?.endpoint_id && input.buyer.details.endpoint_scheme
    ? { scheme: input.buyer.details.endpoint_scheme, id: input.buyer.details.endpoint_id } : null;
  if (!sender || !receiver) throw new Error('Both electronic addresses are required for delivery.');
  const res = await stubProvider.send({
    documentId, profile, xml, sha256: await sha256Hex(xml), senderEndpoint: sender, receiverEndpoint: receiver,
    idempotencyKey: deliveryIdempotencyKey(documentId, receiver),
  });
  const { error } = await supabase.rpc('einvoice_set_delivery_status', {
    p_document_id: documentId, p_status: res.status, p_provider: stubProvider.name, p_provider_ref: res.providerRef ?? null, p_message: res.message ?? null,
  });
  if (error) throw error;
  return res.status;
}
