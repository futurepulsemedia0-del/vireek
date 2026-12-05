// supabase/functions/_shared/compliance/pecrMarketing.ts
//
// Pure decision helper for UK PECR electronic marketing (email and SMS) to a UK recipient.
// DRAFT - NOT LEGAL ADVICE. TODO(counsel): confirm every rule below against PECR regs 22-23 and ICO guidance,
// including changes made by the Data (Use and Access) Act 2025 [VERIFY commencement].
// No imports, so it runs in Deno edge functions and in node tests.
//
// FAIL CLOSED: anything unknown means "do not send".

export type PecrChannel = 'email' | 'sms';
export type SubscriberType = 'individual' | 'corporate' | 'unknown';

export interface PecrInput {
  channel: PecrChannel;
  /** Sole traders and many partnerships are individual subscribers. Unknown is treated as individual. */
  subscriber: SubscriberType;
  /** Latest explicit consent event for this channel, if any. */
  latestConsent?: { granted: boolean; occurredAt: string } | null;
  /** Soft opt-in facts. All must be true for the soft opt-in. */
  softOptIn?: {
    detailsObtainedInSaleOrNegotiation: boolean;
    promotingOwnSimilarProducts: boolean;
    optOutOfferedAtCollection: boolean;
    /** The customer never refused earlier. */
    noPriorRefusal: boolean;
  } | null;
  /** Message content checks (reg 23). */
  message: { identifiesSender: boolean; hasValidOptOutAddress: boolean };
}

export type PecrReason =
  | 'withdrawn' | 'explicit_consent' | 'soft_opt_in' | 'corporate_subscriber_email'
  | 'no_consent' | 'soft_opt_in_incomplete' | 'message_missing_sender' | 'message_missing_opt_out';

export interface PecrDecision { allowed: boolean; reason: PecrReason; missing: string[] }

export function decidePecrMarketing(i: PecrInput): PecrDecision {
  const block = (reason: PecrReason, missing: string[] = []): PecrDecision => ({ allowed: false, reason, missing });
  const ok = (reason: PecrReason): PecrDecision => ({ allowed: true, reason, missing: [] });

  // Message content rules apply to every marketing message, whatever the basis.
  if (!i.message.identifiesSender) return block('message_missing_sender', ['sender identity']);
  if (!i.message.hasValidOptOutAddress) return block('message_missing_opt_out', ['opt-out address or link']);

  const latest = i.latestConsent ?? null;
  if (latest && !latest.granted) return block('withdrawn');
  if (latest && latest.granted) return ok('explicit_consent');

  // Corporate subscribers: consent is not required for EMAIL. Texts are kept at the strict standard. TODO(counsel).
  if (i.subscriber === 'corporate' && i.channel === 'email') return ok('corporate_subscriber_email');

  const s = i.softOptIn;
  if (!s) return block('no_consent');
  const missing: string[] = [];
  if (!s.detailsObtainedInSaleOrNegotiation) missing.push('details obtained in a sale or negotiation');
  if (!s.promotingOwnSimilarProducts) missing.push('own similar products or services');
  if (!s.optOutOfferedAtCollection) missing.push('opt-out offered when details were collected');
  if (!s.noPriorRefusal) missing.push('no earlier refusal');
  if (missing.length > 0) return block('soft_opt_in_incomplete', missing);
  return ok('soft_opt_in');
}
