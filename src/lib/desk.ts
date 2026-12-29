/**
 * Work Desk — pure logic (no I/O). Merges three REAL sources into one ranked list:
 * the Priority Call Queue (already scored by callQueue.ts; its score is reused, never recomputed),
 * open promises and open tasks.
 */
import type { QueueItem, ScoreFactor } from '@/lib/callQueue';
import type { Promise_ } from '@/lib/promises';
import { endOfDay, type TaskItem, type TaskPriority } from '@/lib/tasks';

export type DeskKind = 'queue' | 'promise' | 'task';
export type DeskDue = 'overdue' | 'soon' | 'later' | 'none';

export interface DeskItem {
  id: string;
  kind: DeskKind;
  title: string;
  who: string;
  phone: string | null;
  dueAt: string | null;
  score: number;
  factors: ScoreFactor[];
  queue?: QueueItem;
  promise?: Promise_;
  task?: TaskItem;
}

const HOUR = 3_600_000;
export const SOON_MS = 2 * HOUR;
export const SNOOZE_MS = HOUR;
export const PROMISE_BASE = 65;
export const TASK_BASE: Record<TaskPriority, number> = { urgent: 70, high: 55, normal: 40, low: 25 };

export function dueState(dueAt: string | null, now: number): DeskDue {
  const t = dueAt ? Date.parse(dueAt) : NaN;
  if (!Number.isFinite(t)) return 'none';
  if (t < now) return 'overdue';
  return t - now <= SOON_MS ? 'soon' : 'later';
}

/** A time outside 08:00–18:00 local, the hours in which a customer expects the office to act. */
export function isAfterHours(iso: string | null): boolean {
  if (!iso) return false;
  const h = new Date(iso).getHours();
  return Number.isFinite(h) && (h < 8 || h >= 18);
}

function scored(base: ScoreFactor, dueAt: string | null, now: number, extra: ScoreFactor[] = []) {
  const factors = [base, ...extra];
  const due = dueState(dueAt, now);
  if (due === 'overdue') factors.push({ label: 'desk.overdue', points: 25 });
  if (due === 'soon') factors.push({ label: 'desk.soon', points: 20 });
  return { factors, score: Math.min(100, factors.reduce((s, f) => s + f.points, 0)) };
}

export function buildDesk(queue: QueueItem[], promises: Promise_[], tasks: TaskItem[], now: number): DeskItem[] {
  const items: DeskItem[] = [
    ...queue.map((q): DeskItem => ({
      id: `q:${q.key}`, kind: 'queue', title: q.detail, who: q.customerName, phone: q.phone,
      dueAt: null, score: q.score, factors: q.factors, queue: q,
    })),
    ...promises.filter((p) => p.status === 'pending').map((p): DeskItem => ({
      id: `p:${p.id}`, kind: 'promise', title: p.promise_text, who: p.customer_name ?? '', phone: p.customer_phone,
      dueAt: p.due_at, promise: p,
      ...scored({ label: 'desk.promise', points: PROMISE_BASE }, p.due_at, now,
        p.category === 'pricing' ? [{ label: 'desk.money', points: 10 }] : []),
    })),
    // Today's list: undated, overdue or due today. Later tasks stay on the Tasks page.
    ...tasks.filter((t) => t.status !== 'done' && !(t.due_at && Date.parse(t.due_at) > endOfDay(new Date(now)).getTime())).map((t): DeskItem => ({
      id: `t:${t.id}`, kind: 'task', title: t.title, who: t.customer?.name ?? t.job?.customer_name ?? t.lead?.name ?? '',
      phone: null, dueAt: t.due_at, task: t,
      ...scored({ label: `desk.priority_${t.priority}`, points: TASK_BASE[t.priority] ?? TASK_BASE.normal }, t.due_at, now),
    })),
  ];
  const time = (i: DeskItem) => (i.dueAt ? Date.parse(i.dueAt) : Number.MAX_SAFE_INTEGER);
  return items.sort((a, b) => b.score - a.score || time(a) - time(b) || a.id.localeCompare(b.id));
}

export type SnoozeMap = Record<string, number>;

export function activeSnoozes(map: SnoozeMap, now: number): SnoozeMap {
  return Object.fromEntries(Object.entries(map).filter(([, until]) => typeof until === 'number' && until > now));
}

/** [start, end) of the previous local calendar day. */
export function yesterdayRange(now: number): [number, number] {
  const d = new Date(now);
  return [new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1).getTime(), new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()];
}

export function yesterdayStats(
  closedQueueAt: string[], promises: Promise_[], tasks: TaskItem[], now: number,
): { closed: number; kept: number } {
  const [from, to] = yesterdayRange(now);
  const inDay = (iso: string | null) => !!iso && Date.parse(iso) >= from && Date.parse(iso) < to;
  const kept = promises.filter((p) => p.status === 'fulfilled' && inDay(p.resolved_at)).length;
  const done = tasks.filter((t) => t.status === 'done' && inDay(t.completed_at)).length;
  return { kept, closed: closedQueueAt.filter(inDay).length + done + kept };
}

export function teamLoad(tasks: TaskItem[], assignees: { userId: string; name: string }[], now: number) {
  const open = tasks.filter((t) => t.status !== 'done');
  const rows = assignees.map((a) => {
    const mine = open.filter((t) => t.assigned_to === a.userId);
    return { ...a, open: mine.length, overdue: mine.filter((t) => dueState(t.due_at, now) === 'overdue').length };
  });
  return { rows, unassigned: open.filter((t) => !t.assigned_to).length, max: Math.max(1, ...rows.map((r) => r.open)) };
}
