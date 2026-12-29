import type { ComponentStatus } from '@/lib/publicStatus';

const STEPS: { id: string | null; title: string }[] = [
  { id: null, title: 'A customer calls' },
  { id: 'voice-ai', title: 'Sarah answers' },
  { id: 'call-routing', title: 'Urgent calls transfer' },
  { id: 'crm-sync', title: 'The job is saved' },
  { id: 'notifications', title: 'You get a message' },
];

const TONE: Record<ComponentStatus, { label: string; dot: string; text: string }> = {
  operational: { label: 'Operational', dot: 'bg-success', text: 'text-success' },
  degraded: { label: 'Degraded', dot: 'bg-warning', text: 'text-warning' },
  outage: { label: 'Outage', dot: 'bg-danger', text: 'text-danger' },
  maintenance: { label: 'Maintenance', dot: 'bg-accent', text: 'text-accent' },
};

/** The route of one phone call, coloured by the same component statuses the rest of the page shows. */
export function CallPathSection({ systems }: { systems: { id: string; status: ComponentStatus }[] }) {
  const byId = new Map(systems.map((s) => [s.id, s.status] as const));
  const affected = STEPS.filter((s) => s.id && byId.get(s.id) !== undefined && byId.get(s.id) !== 'operational');

  return (
    <section className="px-6 pb-16" aria-labelledby="call-path-heading">
      <div className="mx-auto max-w-5xl">
        <h2 id="call-path-heading" className="font-display text-3xl text-text-primary sm:text-4xl">The path of a call</h2>
        <p className="mt-3 text-lg text-text-secondary">
          {affected.length === 0
            ? 'No problem is reported on any step.'
            : `Affected right now: ${affected.map((s) => s.title.toLowerCase()).join(', ')}.`}
        </p>
        <ol className="mt-10 grid gap-6 md:grid-cols-5 md:gap-4">
          {STEPS.map((step) => {
            const status = step.id ? byId.get(step.id) : undefined;
            const tone = status ? TONE[status] : null;
            return (
              <li key={step.title} className="border-t-2 border-border pt-4">
                <span aria-hidden="true" className={`block h-3 w-3 rounded-full ${tone ? tone.dot : 'bg-border'}`} />
                <span className="mt-3 block text-xl font-semibold text-text-primary">{step.title}</span>
                {tone && <span className={`mt-1 block text-base ${tone.text}`}>{tone.label}</span>}
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
