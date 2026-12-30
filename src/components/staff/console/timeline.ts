import type { AccountDetail } from '@/lib/staffCustomers';

export interface TimelineEvent {
  id: string;
  at: number;
  kind: 'call' | 'emergency' | 'staff';
  text: string;
}

export const TIMELINE_MS = 72 * 3_600_000;

/** Newest first. Only events the staff_account_detail RPC really returns. */
export function buildTimeline(detail: Pick<AccountDetail, 'recentCalls' | 'staffAccess'>, now = Date.now()): TimelineEvent[] {
  const calls: TimelineEvent[] = detail.recentCalls.map((c) => ({
    id: `call-${c.id}`,
    at: Date.parse(c.at),
    kind: c.isEmergency ? 'emergency' : 'call',
    text: `${c.callerMasked} · ${c.status.replace(/_/g, ' ')}`,
  }));
  const staff: TimelineEvent[] = detail.staffAccess.map((a) => ({
    id: `staff-${a.id}`,
    at: Date.parse(a.createdAt),
    kind: 'staff',
    text: `${a.staffEmail ?? '—'} · ${a.action.replace(/_/g, ' ')}`,
  }));
  return [...calls, ...staff].filter((e) => e.at <= now && now - e.at <= TIMELINE_MS).sort((a, b) => b.at - a.at);
}
