// Delivery adapter for an e-invoice network / certified platform (Peppol access point, PDP/PA, KoSIT-conformant
// gateway...). NO provider is chosen or contracted: TODO(owner) pick one and implement `EInvoiceProvider`.
// The stub never pretends to deliver anything; it always reports `not_configured`.
import type { EInvoiceProfile } from './types.ts';

export type DeliveryStatus = 'not_configured' | 'queued' | 'sent' | 'accepted' | 'rejected' | 'failed';

export interface DeliveryRequest {
  documentId: string;
  profile: EInvoiceProfile;
  xml: string;
  sha256: string;
  senderEndpoint: { scheme: string; id: string };
  receiverEndpoint: { scheme: string; id: string };
  /** Stable per (document, receiver); the provider must treat repeats as the same submission. */
  idempotencyKey: string;
}

export interface DeliveryResult {
  status: DeliveryStatus;
  providerRef?: string;
  message?: string;
}

export interface EInvoiceProvider {
  readonly name: string;
  send(req: DeliveryRequest): Promise<DeliveryResult>;
}

export const stubProvider: EInvoiceProvider = {
  name: 'stub',
  async send(_req: DeliveryRequest): Promise<DeliveryResult> {
    return { status: 'not_configured', message: 'No e-invoice provider is configured. The document was generated and archived but not delivered.' };
  },
};

export function deliveryIdempotencyKey(documentId: string, receiver: { scheme: string; id: string }): string {
  return `${documentId}:${receiver.scheme}:${receiver.id}`;
}
