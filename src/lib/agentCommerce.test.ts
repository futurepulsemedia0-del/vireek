import { describe, expect, it } from 'vitest';
import { auditRows, buildCallers, computeKpis, liveChecks, ruleMode, spendRows } from '@/lib/agentCommerce';

const client = { id: 'c1', name: 'CRM', key_prefix: 'vrk_agent_ab', scopes: [], daily_call_limit: 100, expires_at: null, last_used_at: null, created_at: '2026-01-01T00:00:00Z', revoked_at: null, calls_24h: 0 };
const call = (o: object = {}) => ({ id: 'k1', client_name: 'CRM', protocol: 'mcp' as const, tool: 'get_job', is_write: false, status: 'ok', governance_log_id: null, error_code: null, latency_ms: 100, args: {}, created_at: '2026-02-01T00:00:00Z', ...o });
const phone = (id: string, conf: number, kind: 'ai_agent' | 'human' = 'ai_agent') => ({ id, call_datetime: '2026-02-02T00:00:00Z', caller_kind: kind, caller_kind_confidence: conf, agent_platform_claimed: 'X', status: null, booking_outcome: null });

describe('buildCallers', () => {
  it('flags a probing key and groups phone agents as unverified with a band', () => {
    const rows = buildCallers([client], [call()], [phone('1', 0.7), phone('2', 0.9), phone('3', 1, 'human')], [{ client_id: 'c1', reason: 'scope_denied', denials: 2, last_at: '' }]);
    expect(rows[0]).toMatchObject({ status: 'suspicious', count: 1 });
    expect(rows[1]).toMatchObject({ status: 'unverified', count: 2, ai: [0.7, 0.9] });
  });
  it('does not treat rate limiting as suspicious', () => {
    expect(buildCallers([client], [], [], [{ client_id: 'c1', reason: 'rate_limited', denials: 9, last_at: '' }])[0].status).toBe('known');
  });
});

describe('computeKpis', () => {
  it('returns null, never a made-up number, without data', () => {
    expect(computeKpis([], [], [])).toEqual({ successRate: null, blocked: 0, medianLatencyMs: null, confirmedBookings: 0 });
  });
  it('ignores pending calls in the success rate', () => {
    expect(computeKpis([call(), call({ status: 'failed' }), call({ status: 'pending_approval' })], [], []).successRate).toBe(0.5);
  });
});

describe('rules and spend', () => {
  const catalog = [{ slug: 'a', agent_source: 's', label: 'A', category: 'other' as const, is_reversible: false, has_cost: true, default_requires_approval: true }];
  const perm = (enabled: boolean, requires_approval: boolean | null) => [{ user_id: 'u', action_slug: 'a', enabled, requires_approval, auto_approve_max_cents: null, updated_at: '' }];
  it('maps permissions to three modes, defaulting to approval', () => {
    expect(ruleMode('a', [], catalog)).toBe('approve');
    expect(ruleMode('a', perm(true, false), catalog)).toBe('allow');
    expect(ruleMode('a', perm(false, false), catalog)).toBe('block');
    expect(ruleMode('unknown', [], [])).toBe('approve');
  });
  it('counts only money that was actually allowed to move', () => {
    const log = (status: string) => ({ action_slug: 'a', status, amount_cents: 500 }) as never;
    const rows = spendRows([log('executed'), log('rejected')], [], catalog);
    expect(rows.map((r) => r.spentCents)).toEqual([500, 500]);
  });
});

describe('audit and checks', () => {
  it('sorts newest first', () => {
    expect(auditRows([call(), call({ id: 'k2', created_at: '2026-03-01T00:00:00Z' })], [])[0].id).toBe('n:k2');
  });
  it('fails a write without a governance record and a call after revocation', () => {
    const checks = liveChecks([{ ...client, revoked_at: '2026-01-15T00:00:00Z' }], [call({ is_write: true, status: 'executed' })], []);
    expect(checks.map((c) => c.pass)).toEqual([false, false, true]);
  });
});
