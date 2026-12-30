/** Pure view-model for the Agent Commerce page. No I/O, so every rule here is unit tested. */
import type { AgentClientRow, AgentCallRow as NetworkCall } from '@/lib/agentNetwork';
import type { AgentCallRow as PhoneCall, AgentHold } from '@/lib/agentCallers';
import type { AgentActionCatalogEntry, AgentActionLogEntry, AgentPermission, AgentSpendingLimit } from '@/lib/agentGovernance';

export interface Denial { client_id: string | null; reason: string; denials: number; last_at: string }

export type CallerStatus = 'known' | 'unverified' | 'suspicious';
export interface Caller {
  id: string;
  name: string | null;
  kind: 'key' | 'phone';
  status: CallerStatus;
  /** Likelihood band in 0..1, phone callers only. An authenticated key has nothing to estimate. */
  ai: [number, number] | null;
  count: number;
  last: string | null;
  client?: AgentClientRow;
}

export type RuleMode = 'allow' | 'approve' | 'block';
export const RULE_SLUGS = [
  'agent_net_create_quote',
  'agent_net_dispatch_technician',
  'agent_net_send_message',
  'agent_net_collect_payment',
] as const;

const PROBE_REASONS = new Set(['scope_denied', 'unknown_tool', 'origin_denied']);
const SUCCESS = new Set(['ok', 'executed']);
const FINISHED = new Set(['ok', 'executed', 'rejected', 'canceled', 'failed', 'error']);
const SPENT = new Set(['auto_approved', 'approved', 'executed']);

const latest = (a: string | null, b: string | null) => (!a ? b : !b ? a : a > b ? a : b);

export function buildCallers(
  clients: AgentClientRow[],
  netCalls: NetworkCall[],
  phoneCalls: PhoneCall[],
  denials: Denial[],
): Caller[] {
  const probing = new Set(denials.filter((d) => PROBE_REASONS.has(d.reason) && d.client_id).map((d) => d.client_id));
  const keys: Caller[] = clients.map((c) => {
    const mine = netCalls.filter((k) => k.client_name === c.name);
    return {
      id: c.id,
      name: c.name,
      kind: 'key',
      status: probing.has(c.id) ? 'suspicious' : 'known',
      ai: null,
      count: mine.length,
      last: mine.reduce<string | null>((m, k) => latest(m, k.created_at), c.last_used_at),
      client: c,
    };
  });

  const groups = new Map<string, PhoneCall[]>();
  for (const call of phoneCalls) {
    if (call.caller_kind !== 'ai_agent') continue;
    const key = call.agent_platform_claimed?.trim() ?? '';
    groups.set(key, [...(groups.get(key) ?? []), call]);
  }
  const phones: Caller[] = [...groups].map(([platform, calls]) => {
    const scores = calls.map((c) => c.caller_kind_confidence).filter((v): v is number => v !== null).map(Number);
    return {
      id: `phone:${platform}`,
      name: platform || null,
      kind: 'phone',
      status: 'unverified',
      ai: scores.length ? [Math.min(...scores), Math.max(...scores)] : null,
      count: calls.length,
      last: calls.reduce<string | null>((m, c) => latest(m, c.call_datetime), null),
    };
  });
  return [...keys, ...phones];
}

export function median(values: number[]): number | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

export function computeKpis(netCalls: NetworkCall[], denials: Denial[], holds: AgentHold[]) {
  const finished = netCalls.filter((c) => FINISHED.has(c.status));
  return {
    successRate: finished.length ? finished.filter((c) => SUCCESS.has(c.status)).length / finished.length : null,
    blocked: denials.reduce((n, d) => n + Number(d.denials), 0),
    medianLatencyMs: median(netCalls.map((c) => c.latency_ms).filter((v): v is number => v !== null)),
    confirmedBookings: holds.filter((h) => h.status === 'confirmed').length,
  };
}

export function ruleMode(slug: string, perms: AgentPermission[], catalog: AgentActionCatalogEntry[]): RuleMode {
  const p = perms.find((x) => x.action_slug === slug);
  if (p && !p.enabled) return 'block';
  const approval = p?.requires_approval ?? catalog.find((c) => c.slug === slug)?.default_requires_approval ?? true;
  return approval ? 'approve' : 'allow';
}

export interface SpendRow { slug: string | null; label: string | null; spentCents: number; capCents: number | null }

/** Month-to-date spend per cost-bearing action, plus an account-wide row (slug null) first. */
export function spendRows(
  monthLog: AgentActionLogEntry[],
  limits: AgentSpendingLimit[],
  catalog: AgentActionCatalogEntry[],
): SpendRow[] {
  const spent = monthLog.filter((l) => SPENT.has(l.status));
  const cap = (slug: string | null) => limits.find((l) => l.period === 'monthly' && l.action_slug === slug)?.limit_cents ?? null;
  const sum = (slug: string | null) =>
    spent.filter((l) => slug === null || l.action_slug === slug).reduce((n, l) => n + (l.amount_cents ?? 0), 0);
  return [
    { slug: null, label: null, spentCents: sum(null), capCents: cap(null) },
    ...catalog
      .filter((c) => c.has_cost && (sum(c.slug) > 0 || cap(c.slug) !== null))
      .map((c) => ({ slug: c.slug, label: c.label, spentCents: sum(c.slug), capCents: cap(c.slug) })),
  ];
}

export interface AuditRow { id: string; at: string; actor: string; action: string; status: string; amountCents: number | null }

export function auditRows(netCalls: NetworkCall[], log: AgentActionLogEntry[]): AuditRow[] {
  return [
    ...netCalls.map((c) => ({ id: `n:${c.id}`, at: c.created_at, actor: c.client_name, action: c.tool, status: c.status, amountCents: null })),
    ...log.map((l) => ({ id: `g:${l.id}`, at: l.created_at, actor: l.agent_source, action: l.action_slug, status: l.status, amountCents: l.amount_cents })),
  ].sort((a, b) => b.at.localeCompare(a.at));
}

export interface Check { id: 'writesGoverned' | 'revokedSilent' | 'noStaleHolds'; pass: boolean; evidence: number }

export function liveChecks(clients: AgentClientRow[], netCalls: NetworkCall[], holds: AgentHold[], now = Date.now()): Check[] {
  const ungoverned = netCalls.filter((c) => c.is_write && ['executing', 'executed', 'pending_approval'].includes(c.status) && !c.governance_log_id);
  const revoked = new Map(clients.filter((c) => c.revoked_at).map((c) => [c.name, Date.parse(c.revoked_at as string)]));
  // Names can be reused after revocation, so a name that also has a live key is not counted.
  clients.filter((c) => !c.revoked_at).forEach((c) => revoked.delete(c.name));
  const late = netCalls.filter((c) => (revoked.get(c.client_name) ?? Infinity) < Date.parse(c.created_at));
  const stale = holds.filter((h) => h.status === 'held' && h.expires_at && Date.parse(h.expires_at) < now - 300_000);
  return [
    { id: 'writesGoverned', pass: !ungoverned.length, evidence: ungoverned.length },
    { id: 'revokedSilent', pass: !late.length, evidence: late.length },
    { id: 'noStaleHolds', pass: !stale.length, evidence: stale.length },
  ];
}
