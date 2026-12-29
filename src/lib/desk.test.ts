import { describe, expect, it } from 'vitest';
import { activeSnoozes, buildDesk, dueState, teamLoad, yesterdayStats } from '@/lib/desk';
import type { Promise_ } from '@/lib/promises';
import type { TaskItem } from '@/lib/tasks';

const NOW = new Date(2027, 0, 12, 10, 0).getTime();
const at = (h: number) => new Date(NOW + h * 3_600_000).toISOString();
const promise = (o: Partial<Promise_>): Promise_ => ({ id: 'p1', status: 'pending', category: 'callback', due_at: null, promise_text: 'Call', customer_name: 'A', customer_phone: null, resolved_at: null, ...o }) as Promise_;
const task = (o: Partial<TaskItem>): TaskItem => ({ id: 't1', status: 'todo', priority: 'normal', due_at: null, title: 'T', assigned_to: null, completed_at: null, customer: null, job: null, lead: null, ...o }) as TaskItem;

describe('desk logic', () => {
  it('classifies due times', () => {
    expect([null, at(-1), at(1), at(5)].map((d) => dueState(d, NOW))).toEqual(['none', 'overdue', 'soon', 'later']);
  });
  it('ranks an overdue promise above a normal task and skips closed rows', () => {
    const d = buildDesk([], [promise({ due_at: at(-1) }), promise({ id: 'p2', status: 'fulfilled' })], [task({}), task({ id: 't2', status: 'done' })], NOW);
    expect(d.map((i) => i.id)).toEqual(['p:p1', 't:t1']);
    expect(d[0].score).toBe(90);
  });
  it('keeps tasks due after today off the list', () => {
    expect(buildDesk([], [], [task({ due_at: at(48) })], NOW)).toEqual([]);
  });
  it('drops expired snoozes', () => {
    expect(activeSnoozes({ a: NOW - 1, b: NOW + 1 }, NOW)).toEqual({ b: NOW + 1 });
  });
  it('counts only yesterday', () => {
    const r = yesterdayStats([at(-24), at(-1)], [promise({ status: 'fulfilled', resolved_at: at(-24) })], [task({ status: 'done', completed_at: at(-24) })], NOW);
    expect(r).toEqual({ kept: 1, closed: 3 });
  });
  it('computes team load from real assignments', () => {
    const r = teamLoad([task({ assigned_to: 'u1', due_at: at(-1) }), task({ id: 't2' })], [{ userId: 'u1', name: 'M' }], NOW);
    expect(r.rows[0]).toMatchObject({ open: 1, overdue: 1 });
    expect(r.unassigned).toBe(1);
  });
});
