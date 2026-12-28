/**
 * Live Ops — pure domain logic (no I/O).
 *
 * Merges live calls, the call queue, waiting messages, unheard voicemails and
 * the emergency triage queue into ONE list ordered by urgency. One person
 * (matched by phone) appears once: the most urgent signal leads, the rest are
 * listed under `also`.
 */
import { phoneDigits, type QueueItem, type QueueReason } from '@/lib/callQueue';
import { partitionLiveCalls, type LiveCallRow } from '@/lib/liveCalls';
import type { TriageItem } from '@/lib/emergencyOps';
import type { UnifiedConversation } from '@/lib/unifiedInbox';
import type { VoicemailItem } from '@/lib/voicemailInbox';

export type OpsKind = 'emergency' | 'live' | 'callback' | 'message' | 'voicemail';
export type OpsFilter = 'all' | 'live' | 'callback' | 'message' | 'voicemail';

export interface WaitingMessage {
  conversation: UnifiedConversation;
  /** When the unanswered inbound message arrived. */
  waitingSince: string;
}

export type OpsSource =
  | { type: 'live_call'; call: LiveCallRow }
  | { type: 'triage'; triage: TriageItem }
  | { type: 'queue'; item: QueueItem }
  | { type: 'message'; message: WaitingMessage }
  | { type: 'voicemail'; voicemail: VoicemailItem };

export interface OpsItem {
  id: string;
  kind: OpsKind;
  urgency: number;
  name: string | null;
  phone: string | null;
  since: string;
  /** Minutes left to the response target; negative = late. null for calls in progress and emergencies. */
  dueInMinutes: number | null;
  warm: boolean;
  source: OpsSource;
  also: OpsKind[];
}

/** Response targets in minutes. These are product defaults: change them here. */
export const RESPONSE_TARGET_MINUTES = { warmCallback: 5, callback: 30, message: 15, email: 60, voicemail: 30 } as const;

/** Queue reasons that mean "call this person". Money follow-ups stay on the Call Queue page. */
export const CALLBACK_REASONS: readonly QueueReason[] = ['callback', 'abandoned_booking', 'unhappy_customer'];

const MINUTE = 60_000;
const WARM_WINDOW_MS = 2 * 60 * MINUTE;

function minutesLeft(sinceIso: string, targetMinutes: number, now: number): number {
  const since = Date.parse(sinceIso);
  if (!Number.isFinite(since)) return targetMinutes;
  return (since + targetMinutes * MINUTE - now) / MINUTE;
}

const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));

/** Overdue work outranks work still inside its target; warm leads get a small lift. */
export function deadlineUrgency(dueInMinutes: number, warm: boolean): number {
  const base = dueInMinutes < 0 ? 700 + Math.min(-dueInMinutes, 60) : 500 - Math.min(dueInMinutes, 100);
  return base + (warm ? 50 : 0);
}

export function identityOf(phone: string | null | undefined): string | null {
  const digits = phoneDigits(phone);
  return digits.length >= 7 ? digits.slice(-10) : null;
}

export interface FeedInput {
  liveCalls: LiveCallRow[];
  queue: QueueItem[];
  messages: WaitingMessage[];
  voicemails: VoicemailItem[];
  triage: TriageItem[];
}

export function buildOpsFeed(input: FeedInput, now: number): OpsItem[] {
  const items: OpsItem[] = [];

  for (const call of partitionLiveCalls(input.liveCalls, now).active) {
    const emergency = call.is_emergency;
    if (!emergency && !call.wants_human && !call.human_transfer_requested) continue;
    items.push({
      id: `live:${call.id}`,
      kind: emergency ? 'emergency' : 'live',
      urgency: emergency ? 1000 : 900,
      name: call.caller_name,
      phone: call.caller_phone,
      since: call.started_at,
      dueInMinutes: null,
      warm: false,
      source: { type: 'live_call', call },
      also: [],
    });
  }

  for (const triage of input.triage) {
    if (triage.status !== 'pending' || triage.priority_tier !== 'critical') continue;
    items.push({
      id: `triage:${triage.id}`,
      kind: 'emergency',
      urgency: 950,
      name: triage.customer_name,
      phone: triage.phone,
      since: triage.created_at,
      dueInMinutes: null,
      warm: false,
      source: { type: 'triage', triage },
      also: [],
    });
  }

  for (const item of input.queue) {
    if (!CALLBACK_REASONS.includes(item.reason)) continue;
    const warm = item.reason !== 'unhappy_customer' && now - Date.parse(item.occurredAt) < WARM_WINDOW_MS;
    const due = minutesLeft(item.occurredAt, warm ? RESPONSE_TARGET_MINUTES.warmCallback : RESPONSE_TARGET_MINUTES.callback, now);
    items.push({
      id: `queue:${item.key}`,
      kind: 'callback',
      urgency: deadlineUrgency(due, warm),
      name: item.customerName,
      phone: item.phone,
      since: item.occurredAt,
      dueInMinutes: due,
      warm,
      source: { type: 'queue', item },
      also: [],
    });
  }

  for (const voicemail of input.voicemails) {
    if (voicemail.listenedAt) continue;
    const due = minutesLeft(voicemail.receivedAt, RESPONSE_TARGET_MINUTES.voicemail, now);
    items.push({
      id: `voicemail:${voicemail.source}:${voicemail.id}`,
      kind: 'voicemail',
      urgency: deadlineUrgency(due, false),
      name: voicemail.callerName,
      phone: voicemail.callerPhone,
      since: voicemail.receivedAt,
      dueInMinutes: due,
      warm: false,
      source: { type: 'voicemail', voicemail },
      also: [],
    });
  }

  for (const message of input.messages) {
    const { conversation, waitingSince } = message;
    const target = conversation.channel === 'email' ? RESPONSE_TARGET_MINUTES.email : RESPONSE_TARGET_MINUTES.message;
    const due = minutesLeft(waitingSince, target, now);
    const phone = identityOf(conversation.customerContact) && !conversation.customerContact.includes('@') ? conversation.customerContact : null;
    items.push({
      id: `message:${conversation.channel}:${conversation.id}`,
      kind: 'message',
      urgency: 300 - clamp(due, -60, 200) / 2,
      name: conversation.customerLabel,
      phone,
      since: waitingSince,
      dueInMinutes: due,
      warm: false,
      source: { type: 'message', message },
      also: [],
    });
  }

  items.sort((a, b) => b.urgency - a.urgency || Date.parse(a.since) - Date.parse(b.since) || a.id.localeCompare(b.id));

  const leadByPerson = new Map<string, OpsItem>();
  const out: OpsItem[] = [];
  for (const item of items) {
    const person = identityOf(item.phone);
    const lead = person ? leadByPerson.get(person) : undefined;
    if (lead) {
      if (item.kind !== lead.kind && !lead.also.includes(item.kind)) lead.also.push(item.kind);
      lead.name ??= item.name;
      continue;
    }
    if (person) leadByPerson.set(person, item);
    out.push(item);
  }
  return out;
}

export function filterFeed(items: OpsItem[], filter: OpsFilter): OpsItem[] {
  if (filter === 'all') return items;
  return items.filter((i) => {
    const kinds = [i.kind, ...i.also];
    return filter === 'live' ? kinds.includes('live') || kinds.includes('emergency') : kinds.includes(filter);
  });
}

/** Always-masked form for shared screens. */
export function maskPhone(phone: string | null | undefined): string {
  const digits = phoneDigits(phone);
  return digits.length >= 4 ? `•••-••${digits.slice(-2)}` : '•••';
}

/** A display name that is itself a phone number must not leak on shared screens. */
export function wallName(name: string | null | undefined): string | null {
  return name && phoneDigits(name).length < 7 ? name : null;
}

export function moveSelection(items: OpsItem[], currentId: string | null, step: 1 | -1): string | null {
  if (items.length === 0) return null;
  const index = items.findIndex((i) => i.id === currentId);
  return items[clamp(index + step, 0, items.length - 1)].id;
}

/** Splits a minute count into the largest sensible unit for "late" / "in" labels. */
export function durationParts(minutes: number): { unit: 'min' | 'hour' | 'day'; n: number } {
  const m = Math.max(1, Math.round(Math.abs(minutes)));
  if (m < 60) return { unit: 'min', n: m };
  if (m < 48 * 60) return { unit: 'hour', n: Math.round(m / 60) };
  return { unit: 'day', n: Math.round(m / 1440) };
}
