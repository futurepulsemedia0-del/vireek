// Business-phone integrations: adapter port + shared types. Pure types, no I/O, no runtime APIs.
// Scope (task 63): generic forwarding guide + SIP/forward-number config are real; every vendor adapter is a stub
// that is explicitly NOT live-verified and fails closed (see adapters/stub.ts).

export const PHONE_VENDORS = ["generic", "ringcentral", "dialpad", "zoom_phone"] as const;
export type PhoneVendor = (typeof PHONE_VENDORS)[number];

/** guide_only = generic guidance, proof comes from the Phone Resilience test-call wizard. */
export type VerificationLevel = "guide_only" | "not_live_verified" | "live_verified";

export type HandoffMode = "forward_number" | "sip_uri";
export type IntegrationStatus = "draft" | "configured" | "disabled";

export interface HandoffConfigInput {
  mode: HandoffMode;
  /** The Vireek number the customer's phone system forwards to (E.164). */
  forwardToNumber?: string | null;
  /** The Vireek SIP address the customer's phone system hands calls to (sip:/sips:). */
  sipUri?: string | null;
  ringSeconds?: number | null;
}

export type ConfigIssue =
  | "forward_number_required"
  | "forward_number_invalid"
  | "sip_uri_required"
  | "sip_uri_invalid"
  | "ring_seconds_range";

export interface GuideStep {
  /** i18n key under `guide.steps.*` in the phoneIntegrations namespace. */
  key: string;
  params?: Record<string, string | number>;
}

export interface NormalizedCallEvent {
  vendor: PhoneVendor;
  providerCallId: string;
  direction: "inbound" | "outbound";
  from: string | null;
  to: string | null;
  startedAt: string | null;
  endedAt: string | null;
  disposition: "answered" | "missed" | "voicemail" | "unknown";
}

export interface WebhookVerifyInput {
  headers: Record<string, string>;
  rawBody: string;
  secret: string;
}

export interface PhoneVendorAdapter {
  readonly vendor: PhoneVendor;
  readonly displayName: string;
  readonly verification: VerificationLevel;
  readonly capabilities: {
    forwardingGuide: boolean;
    sipHandoff: boolean;
    callEventIngestion: boolean;
    apiProvisioning: boolean;
  };
  validateConfig(cfg: HandoffConfigInput): ConfigIssue[];
  buildGuide(cfg: HandoffConfigInput): GuideStep[];
  /** Must return false unless the vendor's real signature scheme is implemented AND live-verified. */
  verifyWebhookSignature(input: WebhookVerifyInput): Promise<boolean>;
  /** Must return null unless the vendor's real payload shape is implemented AND live-verified. */
  parseCallEvent(payload: unknown): NormalizedCallEvent | null;
}
