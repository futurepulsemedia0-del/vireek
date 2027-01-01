import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));

import { createRule, createStarterConfig } from '@/lib/callRouting';
import { destinationOptions, diffConfigs, hourlyOpen, targetFromKey, targetKey } from './model';

const base = () => createStarterConfig('America/Chicago');
const ctx = { assistantName: 'A', businessHours: null, holidays: [], members: [{ id: 'm1', name: 'Member', phone: null, languages: [] }] };

describe('flagship routing model', () => {
  it('reports no changes for an identical draft', () => {
    const published = base();
    expect(diffConfigs(published, structuredClone(published))).toEqual([]);
  });

  it('reports every rule as added when nothing is published', () => {
    const draft = base();
    expect(diffConfigs(null, draft).map((c) => c.kind)).toEqual(draft.rules.map(() => 'added'));
  });

  it('does not mark surviving rules as moved after an insert at the top', () => {
    const published = base();
    const draft = structuredClone(published);
    draft.rules.unshift(createRule('language'));
    expect(diffConfigs(published, draft).map((c) => c.kind)).toEqual(['added']);
  });

  it('reports target, toggle and removal', () => {
    const published = base();
    const draft = structuredClone(published);
    draft.rules[0].target = { kind: 'voicemail', ringSeconds: 20 };
    draft.rules[0].enabled = false;
    const removed = draft.rules.pop();
    const changes = diffConfigs(published, draft);
    expect(changes.map((c) => c.kind)).toEqual(expect.arrayContaining(['target', 'disabled', 'removed']));
    expect(changes.find((c) => c.kind === 'removed')?.name).toBe(removed?.name);
  });

  it('round-trips destination keys and keeps ring time', () => {
    const previous = { kind: 'ai' as const, ringSeconds: 35 };
    const next = targetFromKey('member:m1', previous);
    expect(next).toEqual({ kind: 'member', memberId: 'm1', ringSeconds: 35 });
    expect(targetKey(next)).toBe('member:m1');
  });

  it('keeps an external number selectable', () => {
    const current = { kind: 'phone' as const, phone: '+15125550100', ringSeconds: 20 };
    expect(destinationOptions(current, base(), ctx)[0]).toBe('phone:+15125550100');
  });

  it('marks 24 hours from business hours', () => {
    const hours = { mon: { open: '08:00', close: '18:00' } };
    const day = hourlyOpen(hours, '2027-01-04'); // a Monday
    expect(day).toHaveLength(24);
    expect(day.filter(Boolean)).toHaveLength(10);
    expect(day[8]).toBe(true);
    expect(day[18]).toBe(false);
  });
});
