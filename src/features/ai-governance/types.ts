export type Level = 'suggest' | 'ask' | 'auto';
export const LEVELS: readonly Level[] = ['suggest', 'ask', 'auto'];
/** A tool slug from the agent action registry, e.g. `sms.send`. */
export type ActionType = string;
export type CapUnit = 'day' | 'cents';

export interface ActionPolicy {
  type: ActionType;
  label: string;
  level: Level;
  maxLevel: Level; // registry ceiling; the server enforces it
  enabled: boolean;
  cap: number | null; // null = no limit row
  capUnit: CapUnit;
  limitId: string | null;
}
export interface PendingAction {
  id: string;
  type: ActionType;
  reason: string;
  createdAt: string;
  expiresAt: string | null;
  reversible: boolean; // true only when this tool has a recorded undo window
  inputHash: string;
  summary: string | null;
}
export const AUDIT_STATUSES = ['executed', 'failed', 'rejected', 'blocked', 'expired', 'undone'] as const;
export type AuditStatus = (typeof AUDIT_STATUSES)[number];
export type Decider = 'auto' | 'owner' | 'team' | 'system';
export interface AuditEntry {
  id: string;
  type: ActionType;
  status: AuditStatus;
  decidedBy: Decider;
  ruleVersion: string;
  createdAt: string;
  rejectReason: string | null;
}
export interface Budget {
  actionsUsed: number;
  actionsCap: number | null;
  centsUsed: number;
  centsCap: number | null;
}
export type WorkflowStatus = 'healthy' | 'broken' | 'paused';
export interface Workflow {
  id: string;
  name: string;
  trigger: string;
  runs24h: number;
  successPct: number | null; // null = no finished runs (not zero)
  status: WorkflowStatus;
  lastError: string | null;
}
/** UI only; RLS, RPCs and the edge function are the security authority. */
export interface GovPerms {
  approve: boolean;
  editRules: boolean;
  kill: boolean;
  viewAudit: boolean;
  viewWorkflows: boolean;
}
export interface AuditQuery {
  status?: AuditStatus;
  type?: ActionType;
  q?: string;
}
export type Decision = 'approve' | 'reject';
export interface DecideResult { undoable: string[]; failed: number }
export interface GovernanceApi {
  getPolicies(): Promise<ActionPolicy[]>;
  setPolicy(next: ActionPolicy, prev: ActionPolicy): Promise<void>;
  getQueue(): Promise<PendingAction[]>;
  decide(items: PendingAction[], d: Decision): Promise<DecideResult>;
  undo(ids: string[]): Promise<void>;
  getBudget(): Promise<Budget>;
  getAudit(): Promise<AuditEntry[]>;
  getWorkflows(): Promise<Workflow[]>;
  simulateWorkflow(id: string): Promise<{ runsYesterday: number }>;
  getKill(): Promise<boolean>;
  setKill(on: boolean): Promise<void>;
}
