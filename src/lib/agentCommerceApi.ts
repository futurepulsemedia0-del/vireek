/** Reads for the Agent Commerce page. Each source fails on its own so one outage never blanks the page. */
import { supabase } from '@/lib/supabase';
import { listAgentClients, type AgentCallRow as NetworkCall, type AgentClientRow } from '@/lib/agentNetwork';
import type { AgentCallRow as PhoneCall, AgentHold } from '@/lib/agentCallers';
import { fetchCalls30d, fetchHolds, fetchSettings } from '@/lib/agentCallersApi';
import {
  fetchAgentActionLog, fetchAgentCatalog, fetchAgentPermissions, fetchAgentSpendingLimits,
  type AgentActionCatalogEntry, type AgentActionLogEntry, type AgentPermission, type AgentSpendingLimit,
} from '@/lib/agentGovernance';
import type { Denial } from '@/lib/agentCommerce';
import { DEFAULT_AGENT_CALLER_SETTINGS, type AgentCallerSettings } from '../../supabase/functions/_shared/agent-callers/settings';

export const PAGE_SIZE = 200;

export interface CommerceData {
  clients: AgentClientRow[];
  netCalls: NetworkCall[];
  phoneCalls: PhoneCall[];
  holds: AgentHold[];
  denials: Denial[];
  log: AgentActionLogEntry[];
  pending: AgentActionLogEntry[];
  monthLog: AgentActionLogEntry[];
  catalog: AgentActionCatalogEntry[];
  perms: AgentPermission[];
  limits: AgentSpendingLimit[];
  settings: AgentCallerSettings;
  failed: number;
}

export async function fetchNetworkCalls(before: string | null = null): Promise<NetworkCall[]> {
  const { data, error } = await supabase.rpc('list_agent_network_calls', { p_limit: PAGE_SIZE, p_before: before });
  if (error) throw new Error(error.message);
  return (data ?? []) as NetworkCall[];
}

async function fetchDenials(): Promise<Denial[]> {
  const { data, error } = await supabase.rpc('list_agent_commerce_denials', { p_days: 30 });
  if (error) throw new Error(error.message);
  return (data ?? []) as Denial[];
}

async function fetchMonthLog(): Promise<AgentActionLogEntry[]> {
  const now = new Date();
  const { data, error } = await supabase
    .from('agent_action_log')
    .select('id, action_slug, agent_source, amount_cents, status, created_at')
    .gte('created_at', new Date(now.getFullYear(), now.getMonth(), 1).toISOString())
    .not('amount_cents', 'is', null)
    .limit(5000);
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as AgentActionLogEntry[];
}

export async function fetchCommerceData(ownerId: string): Promise<CommerceData> {
  let failed = 0;
  let total = 0;
  const safe = <T,>(p: Promise<T>, fallback: T): Promise<T> => {
    total += 1;
    return p.catch(() => { failed += 1; return fallback; });
  };
  const [clients, netCalls, phoneCalls, holds, denials, log, pending, monthLog, catalog, perms, limits, settings] = await Promise.all([
    safe(listAgentClients(), []),
    safe(fetchNetworkCalls(), []),
    safe(fetchCalls30d(ownerId), []),
    safe(fetchHolds(ownerId), []),
    safe(fetchDenials(), []),
    safe(fetchAgentActionLog({ limit: PAGE_SIZE }), []),
    safe(fetchAgentActionLog({ status: 'pending_approval', limit: 100 }), []),
    safe(fetchMonthLog(), []),
    safe(fetchAgentCatalog(), []),
    safe(fetchAgentPermissions(), []),
    safe(fetchAgentSpendingLimits(), []),
    safe(fetchSettings(ownerId), DEFAULT_AGENT_CALLER_SETTINGS),
  ]);
  if (failed === total) throw new Error('all_sources_failed');
  return { clients, netCalls, phoneCalls, holds, denials, log, pending, monthLog, catalog, perms, limits, settings, failed };
}
