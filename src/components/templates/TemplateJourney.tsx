import { useMemo } from 'react';
import { Plus } from 'lucide-react';
import { StatusPill } from '@/components/templates/StatusPill';
import { CHANNELS, CHANNEL_LABELS, LANGUAGE_LABELS, type MessageTemplate, type TemplateChannel, type TemplateEvent } from '@/lib/messageTemplates';
import { buildJourney, type CoverageState } from '@/lib/templateJourney';

const COVERAGE: Record<CoverageState, { label: string; tone: string }> = {
  ready: { label: 'Ready', tone: 'bg-success/15 text-success' },
  in_progress: { label: 'Not approved', tone: 'bg-warning-subtle text-warning' },
  missing: { label: 'Missing', tone: 'bg-danger/15 text-danger' },
};

interface TemplateJourneyProps {
  templates: readonly MessageTemplate[];
  onOpen: (id: string) => void;
  onCreate: (event: TemplateEvent, channel: TemplateChannel) => void;
}

export function TemplateJourney({ templates, onOpen, onCreate }: TemplateJourneyProps) {
  const { stages, unassigned } = useMemo(() => buildJourney(templates), [templates]);

  return (
    <section aria-labelledby="journey-heading">
      <h2 id="journey-heading" className="text-lg font-bold text-text-primary">See where each message fits in the customer journey</h2>
      <p className="mb-4 mt-1 max-w-3xl text-sm text-text-secondary">
        A channel or language is ready when it has an approved template. Pick a template to edit it, or fill a gap.
      </p>
      <ol className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {stages.map((stage, index) => {
          const complete = CHANNELS.every((c) => stage.coverage[c] === 'ready') && stage.missingLanguages.length === 0;
          return (
            <li key={stage.key} className={`min-w-0 rounded-2xl border border-t-4 border-border bg-bg-secondary p-4 ${complete ? 'border-t-success' : 'border-t-warning'}`}>
              <h3 className="font-semibold text-text-primary">
                {index + 1}. {stage.label}
              </h3>
              <ul className="mt-2 space-y-1.5">
                {CHANNELS.map((channel) => {
                  const state = stage.coverage[channel];
                  return (
                    <li key={channel} className="flex min-h-[40px] items-center gap-2 text-sm text-text-secondary">
                      <span className="w-12">{CHANNEL_LABELS[channel]}</span>
                      <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${COVERAGE[state].tone}`}>{COVERAGE[state].label}</span>
                      {state === 'missing' && (
                        <button
                          type="button"
                          onClick={() => onCreate(stage.key, channel)}
                          aria-label={`Create ${CHANNEL_LABELS[channel]} template for ${stage.label}`}
                          className="focus-ring ml-auto inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-border px-3 text-xs font-semibold text-text-primary hover:border-accent/50"
                        >
                          <Plus size={14} aria-hidden="true" /> Create
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
              {stage.missingLanguages.length > 0 && (
                <p className="mt-2 text-xs text-warning">No approved: {stage.missingLanguages.map((l) => LANGUAGE_LABELS[l]).join(', ')}</p>
              )}
              {stage.templates.length > 0 && (
                <ul className="mt-3 space-y-1 border-t border-border pt-3">
                  {stage.templates.map((t) => (
                    <li key={t.id}>
                      <button type="button" onClick={() => onOpen(t.id)} className="focus-ring flex min-h-[40px] w-full items-center justify-between gap-2 rounded-xl px-2 text-left text-sm text-text-primary hover:bg-bg-tertiary">
                        <span className="min-w-0 truncate">{t.name}</span>
                        <StatusPill status={t.status} className="shrink-0" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ol>
      {unassigned.length > 0 && (
        <div className="mt-4 rounded-2xl border border-dashed border-border p-4">
          <h3 className="text-sm font-semibold text-text-primary">Not linked to a journey event ({unassigned.length})</h3>
          <div className="mt-2 flex flex-wrap gap-2">
            {unassigned.map((t) => (
              <button key={t.id} type="button" onClick={() => onOpen(t.id)} className="focus-ring min-h-[40px] rounded-xl border border-border px-3 text-sm text-text-primary hover:border-accent/50">
                {t.name}
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
