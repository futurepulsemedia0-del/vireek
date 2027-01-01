/** Pure view-model for the Phone & routing screen. No React, no network. */
import {
  DEFAULT_RING_SECONDS,
  configsEqual,
  isOpenAt,
  type BusinessHours,
  type CallRoutingConfig,
  type RoutingContext,
  type RoutingTarget,
} from '@/lib/callRouting';

export function targetKey(t: RoutingTarget): string {
  if (t.kind === 'member') return `member:${t.memberId ?? ''}`;
  if (t.kind === 'department') return `department:${t.departmentId ?? ''}`;
  if (t.kind === 'phone') return `phone:${t.phone ?? ''}`;
  return t.kind;
}

/** Destination choices for the "Then" menu. A new external number is entered in the rule editor. */
export function destinationOptions(current: RoutingTarget, config: CallRoutingConfig, ctx: RoutingContext): string[] {
  const keys = [
    'ai',
    ...ctx.members.map((m) => `member:${m.id}`),
    ...config.departments.map((d) => `department:${d.id}`),
    'voicemail',
  ];
  const now = targetKey(current);
  return keys.includes(now) ? keys : [now, ...keys];
}

export function targetFromKey(key: string, previous: RoutingTarget): RoutingTarget {
  if (key === targetKey(previous)) return previous;
  const ringSeconds = previous.ringSeconds || DEFAULT_RING_SECONDS;
  const [kind, ...rest] = key.split(':');
  const id = rest.join(':');
  if (kind === 'member') return { kind, memberId: id, ringSeconds };
  if (kind === 'department') return { kind, departmentId: id, ringSeconds };
  if (kind === 'phone') return { kind, phone: id, ringSeconds };
  return { kind: kind === 'voicemail' ? 'voicemail' : 'ai', ringSeconds };
}

export type ChangeKind = 'added' | 'removed' | 'moved' | 'target' | 'enabled' | 'disabled' | 'edited' | 'fallback' | 'settings';
export interface Change {
  kind: ChangeKind;
  name?: string;
  from?: number;
  to?: number;
  target?: RoutingTarget;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** What publishing `draft` would change compared with the published version. */
export function diffConfigs(published: CallRoutingConfig | null, draft: CallRoutingConfig): Change[] {
  const before = published?.rules ?? [];
  const out: Change[] = [];
  const beforeIds = before.filter((r) => draft.rules.some((d) => d.id === r.id)).map((r) => r.id);
  const afterIds = draft.rules.filter((r) => before.some((b) => b.id === r.id)).map((r) => r.id);

  draft.rules.forEach((rule, i) => {
    const old = before.find((r) => r.id === rule.id);
    if (!old) {
      out.push({ kind: 'added', name: rule.name });
      return;
    }
    // Compare relative order of surviving rules, so one insert does not mark every row as moved.
    if (beforeIds.indexOf(rule.id) !== afterIds.indexOf(rule.id)) {
      out.push({ kind: 'moved', name: rule.name, from: before.indexOf(old) + 1, to: i + 1 });
    }
    if (!same(old.target, rule.target)) out.push({ kind: 'target', name: rule.name, target: rule.target });
    if (old.enabled !== rule.enabled) out.push({ kind: rule.enabled ? 'enabled' : 'disabled', name: rule.name });
    // Everything except target and on/off, which are reported above.
    if (!same({ ...old, target: null, enabled: null }, { ...rule, target: null, enabled: null })) out.push({ kind: 'edited', name: rule.name });
  });
  before.filter((r) => !draft.rules.some((d) => d.id === r.id)).forEach((r) => out.push({ kind: 'removed', name: r.name }));

  if (published) {
    if (!same(published.fallback, draft.fallback)) out.push({ kind: 'fallback', target: draft.fallback });
    if (
      published.timezone !== draft.timezone ||
      !same(published.departments, draft.departments) ||
      !same(published.voicemail, draft.voicemail)
    ) {
      out.push({ kind: 'settings' });
    }
    // Never claim "no changes" while the page considers the draft unpublished.
    if (out.length === 0 && !configsEqual(draft, published)) out.push({ kind: 'settings' });
  }
  return out;
}

/** Open/closed for each hour of `date`, sampled on the half hour. */
export function hourlyOpen(hours: BusinessHours | null, date: string): boolean[] {
  return Array.from({ length: 24 }, (_, h) => isOpenAt(hours, { date, time: `${String(h).padStart(2, '0')}:30` }).open);
}
