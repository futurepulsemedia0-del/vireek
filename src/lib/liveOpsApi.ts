/**
 * Live Ops — data access. Reuses the existing, RLS-scoped readers. Every source
 * loads on its own, so one failing table never blanks the console.
 */
import { supabase } from '@/lib/supabase';
import { buildQueue, type QueueItem } from '@/lib/callQueue';
import { loadQueueSnapshot } from '@/lib/callQueueData';
import { fetchTriageQueue, type TriageItem } from '@/lib/emergencyOps';
import { fetchConversations, messagesTableFor, type UnifiedConversation } from '@/lib/unifiedInbox';
import { fetchInboxPage } from '@/lib/voicemailInboxApi';
import type { VoicemailItem } from '@/lib/voicemailInbox';
import type { WaitingMessage } from '@/lib/liveOps';
import { calculateQuoteTotals, type QuoteLineItem } from '@/lib/quotes';

export type OpsSourceName = 'queue' | 'messages' | 'voicemails' | 'triage';

export interface OpsSnapshot {
  queue: QueueItem[];
  businessName: string;
  conversations: UnifiedConversation[];
  messages: WaitingMessage[];
  voicemails: VoicemailItem[];
  triage: TriageItem[];
  failed: OpsSourceName[];
}

const WAITING_LOOKBACK_MS = 14 * 24 * 60 * 60_000;
const MAX_PER_TABLE = 150;

interface LastRow {
  conversation_id: string;
  created_at: string;
  direction?: string;
  sender_type?: string;
}

/**
 * A conversation waits for a reply when its newest message is inbound. If the
 * message table cannot be read, the conversation's unread flag is used instead.
 */
export async function fetchWaitingMessages(conversations: UnifiedConversation[], now: number = Date.now()): Promise<WaitingMessage[]> {
  const byTable = new Map<string, UnifiedConversation[]>();
  for (const c of conversations) {
    if (now - Date.parse(c.lastMessageAt) > WAITING_LOOKBACK_MS) continue;
    const table = messagesTableFor(c.channel);
    const list = byTable.get(table) ?? [];
    if (list.length < MAX_PER_TABLE) list.push(c);
    byTable.set(table, list);
  }

  const groups = await Promise.all(
    [...byTable].map(async ([table, list]) => {
      const directionColumn = table === 'support_messages' ? 'sender_type' : 'direction';
      const { data, error } = await supabase
        .from(table)
        .select(`conversation_id, created_at, ${directionColumn}`)
        .in('conversation_id', list.map((c) => c.id))
        .order('created_at', { ascending: false })
        .limit(1000);

      const newest = new Map<string, LastRow>();
      if (!error) {
        for (const row of (data ?? []) as unknown as LastRow[]) {
          if (!newest.has(row.conversation_id)) newest.set(row.conversation_id, row);
        }
      }

      const waiting: WaitingMessage[] = [];
      for (const conversation of list) {
        const last = newest.get(conversation.id);
        if (!last) {
          if (conversation.unread) waiting.push({ conversation, waitingSince: conversation.lastMessageAt });
          continue;
        }
        const inbound = table === 'support_messages' ? last.sender_type === 'visitor' : last.direction === 'inbound';
        if (inbound && !conversation.optedOut && !conversation.closedByCustomer) {
          waiting.push({ conversation, waitingSince: last.created_at });
        }
      }
      return waiting;
    }),
  );
  return groups.flat();
}

export async function loadOpsSnapshot(): Promise<OpsSnapshot> {
  const [queue, conversations, voicemails, triage] = await Promise.allSettled([
    loadQueueSnapshot(),
    fetchConversations(),
    fetchInboxPage(null, true),
    fetchTriageQueue(),
  ]);

  const failed: OpsSourceName[] = [];
  if (queue.status === 'rejected' || queue.value.failedSources.length > 0) failed.push('queue');
  if (conversations.status === 'rejected') failed.push('messages');
  if (voicemails.status === 'rejected') failed.push('voicemails');
  if (triage.status === 'rejected') failed.push('triage');

  const list = conversations.status === 'fulfilled' ? conversations.value : [];
  let messages: WaitingMessage[] = [];
  try {
    messages = await fetchWaitingMessages(list);
  } catch {
    if (!failed.includes('messages')) failed.push('messages');
  }

  return {
    queue: queue.status === 'fulfilled' ? buildQueue(queue.value.candidates, queue.value.outcomes) : [],
    businessName: queue.status === 'fulfilled' ? queue.value.businessName : '',
    conversations: list,
    messages,
    voicemails: voicemails.status === 'fulfilled' ? voicemails.value : [],
    triage: triage.status === 'fulfilled' ? triage.value : [],
    failed,
  };
}

export interface CustomerContext {
  id: string;
  address: string | null;
  stage: string;
  jobs: Array<{ id: string; service_type: string | null; job_status: string; scheduled_datetime: string | null }>;
  pastJobs: number;
  /** null when the viewer may not see billing or invoices could not be read. */
  openInvoiceCents: number | null;
}

const CLOSED_JOB = new Set(['completed', 'cancelled', 'canceled']);

export async function fetchCustomerContext(customerId: string, includeBilling: boolean): Promise<CustomerContext | null> {
  const [customer, jobs, invoices] = await Promise.all([
    supabase.from('customers').select('id, address, lifecycle_stage').eq('id', customerId).maybeSingle(),
    supabase.from('jobs').select('id, service_type, job_status, scheduled_datetime').eq('customer_id', customerId).limit(200),
    includeBilling
      ? supabase.from('invoices').select('line_items, tax_percent').eq('customer_id', customerId).in('status', ['sent', 'viewed']).limit(100)
      : Promise.resolve(null),
  ]);
  if (customer.error) throw customer.error;
  if (jobs.error) throw jobs.error;
  if (!customer.data) return null;

  const all = jobs.data ?? [];
  let openInvoiceCents: number | null = null;
  if (invoices && !invoices.error) {
    openInvoiceCents = (invoices.data ?? []).reduce((sum, inv) => {
      const lines = Array.isArray(inv.line_items) ? (inv.line_items as QuoteLineItem[]) : [];
      return sum + calculateQuoteTotals(lines, Number(inv.tax_percent) || 0).totalCents;
    }, 0);
  }
  return {
    id: customer.data.id,
    address: customer.data.address,
    stage: customer.data.lifecycle_stage,
    jobs: all.filter((j) => !CLOSED_JOB.has(j.job_status)),
    pastJobs: all.filter((j) => j.job_status === 'completed').length,
    openInvoiceCents,
  };
}
