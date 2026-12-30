import { supabase } from '@/lib/supabase';
import * as actions from '@/lib/agentActionsApi';
import { fetchDefinitions, fetchRuns, TRIGGER_EVENT_LABELS } from '@/lib/workflowEngine';
import type { LimitRow } from '@/lib/agentActions';
import { actionLabel, toAutonomy, toLevel } from './api.map';
import { AUDIT_STATUSES } from './types';
import type {
  ActionPolicy, AuditEntry, AuditStatus, Decider, GovernanceApi, PendingAction, Workflow,
} from './types';

const DAY_SEC = 86_400;
const DAY_MS = DAY_SEC * 1000;
const HISTORY_LIMIT = 500;

const toolLimit = (limits: LimitRow[], slug: string, kind: 'rate_calls' | 'spend_cents') =>
  limits.find((l) => l.tool_slug === slug && l.agent_id === null && l.kind === kind && l.window_sec === DAY_SEC);

export function createGovernanceApi(ownerId: string): GovernanceApi {
  return {
    async getPolicies() {
      const [tools, policy] = await Promise.all([actions.listTools(), actions.fetchPolicy(ownerId)]);
      return tools.map((t): ActionPolicy => {
        const row = policy.tools.find((r) => r.tool_slug === t.slug);
        const money = toolLimit(policy.limits, t.slug, 'spend_cents');
        const limit = money ?? toolLimit(policy.limits, t.slug, 'rate_calls');
        return {
          type: t.slug,
          label: actionLabel(t.slug),
          level: toLevel(row?.autonomy ?? t.defaultAutonomy),
          maxLevel: toLevel(t.maxAutonomy),
          enabled: row?.enabled ?? true,
          cap: limit?.max_value == null ? null : Number(limit.max_value),
          capUnit: money ? 'cents' : 'day',
          limitId: limit?.id ?? null,
        };
      });
    },

    async setPolicy(next, prev) {
      if (next.level !== prev.level) await actions.setToolPolicy(next.type, next.enabled, toAutonomy(next.level));
      if (next.cap === prev.cap) return;
      if (next.cap === null) {
        if (prev.limitId) await actions.deleteLimit(prev.limitId);
        return;
      }
      await actions.upsertLimit({
        id: prev.limitId, kind: next.capUnit === 'cents' ? 'spend_cents' : 'rate_calls',
        agentId: '', toolSlug: next.type, onExceed: 'approval', windowSec: DAY_SEC, max: next.cap,
        days: null, startMin: null, endMin: null, tz: null,
      });
    },

    async getQueue() {
      const [open, undoable] = await Promise.all([
        supabase.from('agent_action_requests')
          .select('id,tool_slug,reason,input_hash,preview,expires_at,created_at')
          .eq('user_id', ownerId).in('status', ['pending_approval', 'suggested'])
          .order('created_at', { ascending: false }).limit(HISTORY_LIMIT),
        supabase.from('agent_action_requests')
          .select('tool_slug').eq('user_id', ownerId).not('undo_until', 'is', null).limit(HISTORY_LIMIT),
      ]);
      if (open.error) throw open.error;
      if (undoable.error) throw undoable.error;
      const reversible = new Set((undoable.data ?? []).map((r) => r.tool_slug as string));
      return (open.data ?? []).map((r): PendingAction => ({
        id: r.id, type: r.tool_slug, reason: r.reason, inputHash: r.input_hash,
        createdAt: r.created_at, expiresAt: r.expires_at,
        reversible: reversible.has(r.tool_slug),
        summary: (r.preview as { summary?: string } | null)?.summary ?? null,
      }));
    },

    async decide(items, d) {
      const done: string[] = [];
      let failed = 0;
      // Sequential on purpose: each approval is re-validated and reserves usage on the server.
      for (const item of items) {
        try {
          if (d === 'reject') await actions.rejectAction(item.id);
          else {
            const r = await actions.approveAction(item.id, item.inputHash);
            if (r.status !== 'executed') { failed += 1; continue; }
          }
          done.push(item.id);
        } catch { failed += 1; }
      }
      if (d === 'reject' || done.length === 0) return { undoable: [], failed };
      const { data, error } = await supabase.from('agent_action_requests')
        .select('id').eq('user_id', ownerId).in('id', done).gt('undo_until', new Date().toISOString());
      return { undoable: error ? [] : (data ?? []).map((r) => r.id as string), failed };
    },

    async undo(ids) {
      let failed = 0;
      for (const id of ids) {
        try { await actions.undoAction(id); } catch { failed += 1; }
      }
      if (failed > 0) throw new Error('undo_failed');
    },

    async getBudget() {
      const { data, error } = await supabase.rpc('get_my_agent_action_weekly_usage');
      if (error) throw error;
      const d = data as { actions_used: number; actions_cap: number | null; cents_used: number; cents_cap: number | null };
      return {
        actionsUsed: Number(d.actions_used), actionsCap: d.actions_cap === null ? null : Number(d.actions_cap),
        centsUsed: Number(d.cents_used), centsCap: d.cents_cap === null ? null : Number(d.cents_cap),
      };
    },

    async getAudit() {
      const { data, error } = await supabase.from('agent_action_requests')
        .select('id,tool_slug,status,autonomy,decided_by,prompt_version,decision_code,created_at')
        .eq('user_id', ownerId).in('status', [...AUDIT_STATUSES])
        .order('created_at', { ascending: false }).limit(HISTORY_LIMIT);
      if (error) throw error;
      return (data ?? []).map((r): AuditEntry => {
        const decidedBy: Decider = r.decided_by
          ? (r.decided_by === ownerId ? 'owner' : 'team')
          : r.autonomy === 'auto_notify' ? 'auto' : 'system';
        return {
          id: r.id, type: r.tool_slug, status: r.status as AuditStatus, decidedBy,
          ruleVersion: r.prompt_version, createdAt: r.created_at, rejectReason: r.decision_code,
        };
      });
    },

    async getWorkflows() {
      const [defs, runs] = await Promise.all([fetchDefinitions(), fetchRuns({ limit: HISTORY_LIMIT })]);
      const since = Date.now() - DAY_MS;
      return defs.filter((d) => d.status === 'active' || d.status === 'paused').map((d): Workflow => {
        const recent = runs.filter((r) => r.workflow_id === d.id && Date.parse(r.started_at) >= since);
        const finished = recent.filter((r) => r.status === 'completed' || r.status === 'failed');
        const latest = finished[0]; // fetchRuns is ordered newest first
        return {
          id: d.id, name: d.name, trigger: TRIGGER_EVENT_LABELS[d.trigger_event],
          runs24h: recent.length,
          successPct: finished.length === 0 ? null
            : Math.round((100 * finished.filter((r) => r.status === 'completed').length) / finished.length),
          status: d.status === 'paused' ? 'paused' : latest?.status === 'failed' ? 'broken' : 'healthy',
          lastError: latest?.status === 'failed' ? latest.stop_reason : null,
        };
      });
    },

    async simulateWorkflow(id) {
      const def = (await fetchDefinitions()).find((d) => d.id === id);
      if (!def) throw new Error('workflow_not_found');
      const today = new Date(); today.setHours(0, 0, 0, 0);
      const yesterday = new Date(today); yesterday.setDate(yesterday.getDate() - 1);
      const { count, error } = await supabase.from('business_activity_events')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', ownerId).eq('event_type', def.trigger_event)
        .gte('occurred_at', yesterday.toISOString()).lt('occurred_at', today.toISOString());
      if (error) throw error;
      return { runsYesterday: count ?? 0 };
    },

    async getKill() {
      return (await actions.fetchModuleState()).paused;
    },
    async setKill(on) {
      await actions.setPaused(on);
    },
  };
}
