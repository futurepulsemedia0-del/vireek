import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { LucideIcon } from 'lucide-react';

export type Feature = { icon: LucideIcon; title: string; body: string; href?: string };
export type Category = { icon: LucideIcon; label: string; tagline: string; features: Feature[] };

type Visual =
  | { kind: 'chat'; title: string; lines: string[] }
  | { kind: 'board'; title: string; columns: [string, string[]][] }
  | { kind: 'rows'; title: string; rows: [string, string][] };

/** Illustrative product scenes, in the same order as the categories. All names and times are sample data. */
const VISUALS: Visual[] = [
  { kind: 'chat', title: 'Live call', lines: ['My furnace stopped and it’s freezing.', 'I’m sorry. Is anyone vulnerable at home?', 'My two kids.', 'I’m marking this urgent.'] },
  { kind: 'board', title: 'Lead pipeline', columns: [['New', ['J. Park, AC noise', 'M. Ortiz, quote']], ['Qualified', ['Dana R., no heat', 'S. Lee, water heater']], ['Booked', ['T. Nguyen, Thu 2:00']]] },
  { kind: 'board', title: 'This week', columns: [['Tue', ['9:00 Dana R.', '1:00 Estimate']], ['Wed', ['10:00 Repair']], ['Thu', ['2:00 T. Nguyen', '4:00 Open']]] },
  { kind: 'chat', title: 'Text thread', lines: ['Sorry we missed you. Need help today?', 'Yes, no heat.', 'Booked: Tue 9:00, 14 Oak St.', 'Great, thank you.'] },
  { kind: 'rows', title: 'Sync activity', rows: [['ServiceTitan', 'Job created'], ['Housecall Pro', 'Customer updated'], ['Jobber', 'Visit added'], ['Live prompt', 'Hours updated']] },
  { kind: 'rows', title: 'Call review', rows: [['Professionalism', 'A'], ['Empathy', 'A'], ['Accuracy', 'B'], ['Sentiment', 'Positive']] },
  { kind: 'rows', title: 'Dispatch', rows: [['Technician', 'Alex'], ['Skill', 'Furnace'], ['Igniter', 'In truck'], ['Arrival', '8:55']] },
  { kind: 'board', title: 'After the job', columns: [['Done', ['Job completed']], ['+2 hours', ['Review link sent']], ['Day 3', ['Quote nudge']]] },
];

const SURFACES = ['bg-[rgb(var(--viz-seq-1))]', 'bg-bg-tertiary'];
const CARD = 'rounded-surface border border-border bg-bg-secondary';

function Scene({ visual, surface }: { visual: Visual; surface: string }) {
  return (
    <figure className={`${surface} rounded-surface p-4 sm:p-10`}>
      <div aria-hidden="true" className={`${CARD} mx-auto max-w-2xl p-5`}>
        <p className="mb-4 flex items-center gap-2 font-semibold text-text-primary">
          <span className="h-2.5 w-2.5 rounded-full bg-[rgb(var(--accent-graphic))]" />
          {visual.title}
        </p>
        {visual.kind === 'chat' && visual.lines.map((line, i) => (
          <p key={line} className={`my-2 w-fit max-w-[85%] rounded-inset px-4 py-2 text-sm ${i % 2 ? 'ml-auto bg-[rgb(var(--accent-fill))] text-[rgb(var(--on-accent))]' : 'bg-bg-tertiary text-text-primary'}`}>{line}</p>
        ))}
        {visual.kind === 'board' && (
          <div className="grid grid-cols-3 gap-2 sm:gap-3">
            {visual.columns.map(([name, items]) => (
              <div key={name}>
                <p className="mb-2 text-xs font-semibold text-text-secondary">{name}</p>
                {items.map((item) => <p key={item} className="mb-2 rounded-inset border border-border border-t-4 border-t-[rgb(var(--accent-graphic))] p-2 text-xs text-text-primary sm:text-sm">{item}</p>)}
              </div>
            ))}
          </div>
        )}
        {visual.kind === 'rows' && visual.rows.map(([name, value]) => (
          <p key={name} className="flex justify-between gap-4 border-b border-border py-3 text-sm last:border-0">
            <span className="text-text-secondary">{name}</span>
            <span className="font-semibold text-text-primary">{value}</span>
          </p>
        ))}
      </div>
      <figcaption className="mt-4 text-center text-xs text-text-secondary">Illustration with sample data</figcaption>
    </figure>
  );
}

export function FeatureStages({ categories }: { categories: Category[] }) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const q = query.trim().toLowerCase();
  const stages = categories
    .map((category, index) => ({
      ...category,
      index,
      features: category.features.filter((f) => `${f.title} ${f.body}`.toLowerCase().includes(q)),
    }))
    .filter((s) => s.features.length > 0);
  const count = stages.reduce((n, s) => n + s.features.length, 0);

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => entries.forEach((e) => {
        if (e.isIntersecting) setActive(Number((e.target as HTMLElement).dataset.stage));
      }),
      { rootMargin: '-30% 0px -60% 0px' },
    );
    document.querySelectorAll('[data-stage]').forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [q]);

  return (
    <div className="mx-auto max-w-6xl px-6 py-10 lg:grid lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-14">
      <div className="lg:sticky lg:top-28 lg:self-start">
        <label htmlFor="feature-search" className="sr-only">Search features</label>
        <input
          id="feature-search" type="search" value={query} onChange={(e) => setQuery(e.target.value)}
          placeholder="Search features"
          className="focus-ring min-h-11 w-full rounded-control border border-border bg-bg-secondary px-4 text-text-primary"
        />
        <p aria-live="polite" className="sr-only">{q ? `${count} features found` : ''}</p>
        <nav aria-label="Product areas" className="mt-4 flex gap-2 overflow-x-auto lg:block">
          {stages.map((s) => (
            <a
              key={s.label} href={`#stage-${s.index}`} aria-current={active === s.index ? 'location' : undefined}
              className={`focus-ring flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-3 text-sm lg:border-b-0 lg:border-l-2 ${active === s.index ? 'border-[rgb(var(--accent-graphic))] font-semibold text-text-primary' : 'border-border text-text-secondary'}`}
            >
              <s.icon aria-hidden="true" className="h-4 w-4" />
              {s.label}
            </a>
          ))}
        </nav>
      </div>

      <div>
        {count === 0 && <p className="py-10 text-text-secondary">Nothing matches. Try a shorter word.</p>}
        {stages.map((s) => (
          <section key={s.label} id={`stage-${s.index}`} data-stage={s.index} aria-labelledby={`stage-title-${s.index}`} className="scroll-mt-28 border-b border-border py-14 last:border-0 md:py-20">
            <h2 id={`stage-title-${s.index}`} className="font-display text-3xl text-text-primary md:text-4xl">{s.label}</h2>
            <p className="mt-3 mb-8 text-lg text-text-secondary">{s.tagline}</p>
            {!q && <Scene visual={VISUALS[s.index % VISUALS.length]} surface={SURFACES[s.index % SURFACES.length]} />}
            <ul className="mt-5 grid gap-4 md:grid-cols-2">
              {s.features.map((f) => (
                <li key={f.title} className={`${CARD} p-6`}>
                  <span aria-hidden="true" className="inline-flex rounded-inset bg-[rgb(var(--viz-seq-1))] p-2.5">
                    <f.icon className="h-5 w-5 text-text-primary" />
                  </span>
                  <h3 className="mt-4 text-xl text-text-primary">{f.title}</h3>
                  <p className="mt-2 text-text-secondary">{f.body}</p>
                  {f.href && (
                    <Link to={f.href} className="focus-ring mt-3 inline-block py-2 text-sm font-semibold text-text-primary underline">
                      Learn more<span className="sr-only"> about {f.title}</span>
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
