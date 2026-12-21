import {
  configsEqual,
  describeTarget,
  simulateCall,
  type CallRoutingConfig,
  type RoutingContext,
  type SimulationInput,
} from '@/lib/callRouting';

export interface HourRoute {
  hour: number;
  time: string;
  open: boolean;
  label: string;
}

/** Where this caller would land at each hour of the simulated date. Uses the same engine as the simulator. */
export function hourlyRoutes(config: CallRoutingConfig, ctx: RoutingContext, input: SimulationInput): HourRoute[] {
  return Array.from({ length: 24 }, (_, hour) => {
    const time = `${String(hour).padStart(2, '0')}:00`;
    const r = simulateCall(config, ctx, { ...input, at: { date: input.at.date, time } });
    return { hour, time, open: r.facts.open && !r.facts.holiday, label: r.finalLabel };
  });
}

/** Human-readable differences between the published flow and the one being edited. */
export function diffRouting(published: CallRoutingConfig, draft: CallRoutingConfig, ctx: RoutingContext): string[] {
  const out: string[] = [];
  const before = new Map(published.rules.map((r) => [r.id, r]));
  const after = new Map(draft.rules.map((r) => [r.id, r]));
  // Positions are compared among shared rules only, so adding a rule does not mark every other rule as moved.
  const oldOrder = published.rules.filter((r) => after.has(r.id)).map((r) => r.id);
  const newOrder = draft.rules.filter((r) => before.has(r.id)).map((r) => r.id);

  for (const rule of draft.rules) {
    const old = before.get(rule.id);
    if (!old) {
      out.push(`Added “${rule.name}”`);
      continue;
    }
    if (oldOrder.indexOf(rule.id) !== newOrder.indexOf(rule.id)) out.push(`Moved “${rule.name}” to a new priority`);
    const from = describeTarget(old.target, published, ctx);
    const to = describeTarget(rule.target, draft, ctx);
    if (from !== to) out.push(`“${rule.name}” now goes to ${to} (was ${from})`);
    if (old.enabled !== rule.enabled) out.push(`“${rule.name}” turned ${rule.enabled ? 'on' : 'off'}`);
    const rest = (r: typeof rule) => JSON.stringify({ ...r, enabled: null });
    if (from === to && old.enabled === rule.enabled && rest(old) !== rest(rule)) out.push(`Edited “${rule.name}”`);
  }
  for (const rule of published.rules) if (!after.has(rule.id)) out.push(`Removed “${rule.name}”`);

  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  if (!same(published.fallback, draft.fallback)) out.push('Changed the fallback destination');
  if (!same(published.departments, draft.departments)) out.push('Changed departments');
  if (!same(published.voicemail, draft.voicemail)) out.push('Changed voicemail settings');
  if (published.timezone !== draft.timezone) out.push(`Time zone ${published.timezone} → ${draft.timezone}`);
  if (out.length === 0 && !configsEqual(published, draft)) out.push('Other settings changed');
  return out;
}
