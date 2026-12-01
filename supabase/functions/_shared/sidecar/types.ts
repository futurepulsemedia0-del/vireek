// supabase/functions/_shared/sidecar/types.ts
// Vendor-neutral DTOs shared by the browser (src/lib/sidecar) and the Deno edge functions. Pure types, no imports.
// Money is integer cents, dates are 'YYYY-MM-DD' (date-only), timestamps are ISO-8601 strings.

export interface ExternalInvoiceDto {
  sourceId: string;
  invoiceNumber: string | null;
  customerSourceId: string | null;
  customerName: string | null;
  jobSourceId: string | null;
  poNumber: string | null;
  status: ExternalInvoiceStatus;
  issuedOn: string | null;
  dueOn: string | null;
  paidOn: string | null;
  subtotalCents: number | null;
  taxCents: number | null;
  totalCents: number;
  balanceCents: number | null;
  modifiedAt: string | null;
}
export interface ExternalPaymentDto {
  sourceId: string;
  invoiceSourceId: string | null;
  amountCents: number;
  method: 'cash' | 'check' | 'card' | 'bank_transfer' | 'other';
  paidOn: string | null;
  reference: string | null;
  modifiedAt: string | null;
}
export interface ExternalCustomerDto {
  sourceId: string;
  name: string;
  email: string | null;
  phone: string | null;
  modifiedAt: string | null;
}
export type EntityDto = { invoices: ExternalInvoiceDto; payments: ExternalPaymentDto; customers: ExternalCustomerDto };

export type ExternalInvoiceStatus = 'draft' | 'sent' | 'paid' | 'partial' | 'void' | 'unknown';
export type ExternalPaymentMethod = 'cash' | 'check' | 'card' | 'bank_transfer' | 'other';
export interface ExternalJobDto {
  sourceId: string;
  customerSourceId: string | null;
  title: string | null;
  status: ExternalInvoiceStatus;
  scheduledOn: string | null;
  completedOn: string | null;
  poNumber: string | null;
  totalCents: number | null;
  modifiedAt: string | null;
}
export type SidecarEntityName = 'invoices' | 'payments' | 'customers' | 'jobs';
