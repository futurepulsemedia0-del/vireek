import { describe, expect, it, vi } from 'vitest';
import type { UnifiedConversation } from '@/lib/unifiedInbox';

const db = vi.hoisted(() => ({ rows: [] as unknown[], error: null as unknown }));
vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: () => ({
      select: () => ({ in: () => ({ order: () => ({ limit: async () => ({ data: db.rows, error: db.error }) }) }) }),
    }),
  },
}));

import { fetchWaitingMessages } from '@/lib/liveOpsApi';

const NOW = Date.parse('2026-12-26T12:00:00Z');
const convo = (id: string, unread = false): UnifiedConversation => ({ id, channel: 'sms', customerLabel: id, customerContact: '+15125550100', subject: null, unread, lastMessageAt: new Date(NOW - 60_000).toISOString() });

describe('fetchWaitingMessages', () => {
  it('waits only when the newest message is inbound, even if the thread was already read', async () => {
    db.error = null;
    db.rows = [
      { conversation_id: 'a', created_at: '2026-12-26T11:59:00Z', direction: 'inbound' },
      { conversation_id: 'b', created_at: '2026-12-26T11:58:00Z', direction: 'outbound' },
      { conversation_id: 'b', created_at: '2026-12-26T11:00:00Z', direction: 'inbound' },
    ];
    const out = await fetchWaitingMessages([convo('a'), convo('b', true)], NOW);
    expect(out.map((m) => m.conversation.id)).toEqual(['a']);
  });

  it('falls back to the unread flag when messages cannot be read', async () => {
    db.rows = [];
    db.error = { message: 'denied' };
    const out = await fetchWaitingMessages([convo('a', true), convo('b')], NOW);
    expect(out.map((m) => m.conversation.id)).toEqual(['a']);
  });
});
