import type {
  ActionPolicy, AuditEntry, AuditQuery, Budget, Level, PendingAction,
} from './types';
import { LEVELS } from './types';

const DAY_MS = 86_400_000;

/** A level can never exceed the registry ceiling of the tool. */
export const clampLevel = (p: Pick<ActionPolicy, 'maxLevel'>, l: Level): Level =>
  LEVELS.indexOf(l) > LEVELS.indexOf(p.maxLevel) ? p.maxLevel : l;

export type BudgetState = 'ok' | 'near' | 'over';
export const pct = (used: number, cap: number): number =>
  cap <= 0 ? (used > 0 ? 100 : 0) : Math.min(100, Math.round((100 * used) / cap));
const ratio = (used: number, cap: number | null): number =>
  cap === null ? 0 : cap <= 0 ? (used > 0 ? Infinity : 0) : used / cap;
export function budgetState(b: Budget): BudgetState {
  const r = Math.max(ratio(b.actionsUsed, b.actionsCap), ratio(b.centsUsed, b.centsCap));
  return r >= 1 ? 'over' : r >= 0.8 ? 'near' : 'ok';
}

export const isExpired = (a: Pick<PendingAction, 'expiresAt'>, now: Date): boolean =>
  a.expiresAt !== null && Date.parse(a.expiresAt) <= now.getTime();

/** Bulk approval is only for reversible, non-expired items. */
export const bulkEligible = (a: PendingAction, now: Date): boolean =>
  a.reversible && !isExpired(a, now);

export interface WhatIf { total: number; auto: number; queue: number; suggest: number }
export function whatIf(
  entries: readonly AuditEntry[], policy: ActionPolicy, level: Level, now: Date, days = 7,
): WhatIf {
  const eff = clampLevel(policy, level);
  const from = now.getTime() - days * DAY_MS;
  const total = entries.filter(
    (e) => e.type === policy.type && Date.parse(e.createdAt) >= from,
  ).length;
  return {
    total,
    auto: eff === 'auto' ? total : 0,
    queue: eff === 'ask' ? total : 0,
    suggest: eff === 'suggest' ? total : 0,
  };
}

export function filterAudit(entries: readonly AuditEntry[], q: AuditQuery): AuditEntry[] {
  const needle = (q.q ?? '').trim().toLowerCase();
  return entries
    .filter((e) => (!q.status || e.status === q.status)
      && (!q.type || e.type === q.type)
      && (!needle || e.id.toLowerCase().includes(needle)))
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

export function approvalRatePct(entries: readonly AuditEntry[]): number | null {
  if (entries.length === 0) return null; // null, not 0
  return Math.round((100 * entries.filter((e) => e.status === 'executed').length) / entries.length);
}

/** CSV with formula-injection guard (leading = + - @ get a quote prefix). */
const cell = (v: string | number | null): string => {
  let s = v === null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export function toCsv(entries: readonly AuditEntry[]): string {
  const head = 'id,type,status,decided_by,prompt_version,created_at,reason_code';
  const rows = entries.map((e) => [
    e.id, e.type, e.status, e.decidedBy, e.ruleVersion, e.createdAt, e.rejectReason,
  ].map(cell).join(','));
  return [head, ...rows].join('\n');
}
