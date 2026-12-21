import { useMemo } from 'react';
import { Card } from '@/components/ui/Card';
import { configsEqual, simulateCall, type CallRoutingConfig, type RoutingContext, type SimulationInput } from '@/lib/callRouting';
import { diffRouting, hourlyRoutes } from '@/lib/callRoutingInsights';

interface Props {
  config: CallRoutingConfig;
  published: CallRoutingConfig | null;
  ctx: RoutingContext;
  input: SimulationInput;
  onPickTime: (time: string) => void;
}

export function RoutingInsights({ config, published, ctx, input, onPickTime }: Props) {
  const hours = useMemo(() => hourlyRoutes(config, ctx, input), [config, ctx, input]);
  const destinations = useMemo(() => Array.from(new Set(hours.map((h) => h.label))), [hours]);
  const changes = published && !configsEqual(published, config) ? diffRouting(published, config, ctx) : [];
  const liveLabel = published ? simulateCall(published, ctx, input).finalLabel : null;
  const draftLabel = simulateCall(config, ctx, input).finalLabel;

  return (
    <div className="mt-6 space-y-4">
      {liveLabel !== null && liveLabel !== draftLabel && (
        <p role="status" className="rounded-surface border border-warning/40 bg-warning-subtle p-4 text-sm text-text-primary">
          Your edits change this test call. The published flow sends it to <strong>{liveLabel}</strong>.
        </p>
      )}

      <Card className="p-5 hover:translate-y-0">
        <h2 className="text-sm font-semibold text-text-primary">A day of calls · {input.at.date}</h2>
        <p className="mt-1 text-xs text-text-secondary">Where your test caller lands each hour. Select an hour to test it. Green means open.</p>
        <div className="mt-3 grid grid-cols-6 gap-1 sm:grid-cols-12" dir="ltr">
          {hours.map((h) => (
            <button
              key={h.hour}
              type="button"
              onClick={() => onPickTime(h.time)}
              aria-pressed={input.at.time.slice(0, 2) === h.time.slice(0, 2)}
              aria-label={`${h.time}, ${h.open ? 'open' : 'closed'}, ${h.label}`}
              title={h.label}
              className={`focus-ring rounded-control border border-border py-2 text-center text-xs tabular-nums text-text-primary aria-pressed:border-text-primary ${h.open ? 'bg-success-subtle' : 'bg-bg-tertiary'}`}
            >
              <span className="block">{h.hour}</span>
              <span className="block font-semibold">{String.fromCharCode(65 + destinations.indexOf(h.label))}</span>
            </button>
          ))}
        </div>
        <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-text-secondary">
          {destinations.map((d, i) => (
            <li key={d}>
              <strong className="text-text-primary">{String.fromCharCode(65 + i)}</strong> {d}
            </li>
          ))}
        </ul>
      </Card>

      {changes.length > 0 && (
        <Card className="p-5 hover:translate-y-0">
          <h2 className="text-sm font-semibold text-text-primary">Changes compared with the published flow</h2>
          <ul className="mt-2 list-disc space-y-1 ps-5 text-xs text-text-secondary">
            {changes.map((c, i) => (
              <li key={i}>{c}</li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
