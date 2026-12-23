import { useState } from 'react';
import { FAQ_GROUPS } from '@/lib/pricingFaq';

export function PricingFaq() {
  const [active, setActive] = useState<string>(FAQ_GROUPS[0].id);
  const group = FAQ_GROUPS.find((g) => g.id === active) ?? FAQ_GROUPS[0];
  return (
    <>
      <div role="group" aria-label="Question topics" className="mt-8 flex flex-wrap justify-center gap-2">
        {FAQ_GROUPS.map((g) => (
          <button
            key={g.id} type="button" aria-pressed={g.id === active} onClick={() => setActive(g.id)}
            className={`focus-ring min-h-11 rounded-lg border px-4 text-sm font-semibold ${g.id === active ? 'border-accent bg-bg-secondary text-text-primary' : 'border-border text-text-secondary'}`}
          >
            {g.title}
          </button>
        ))}
      </div>
      <div className="mt-8">
        {group.items.map(([q, a]) => (
          <details key={q} className="border-b border-border">
            <summary className="focus-ring cursor-pointer py-5 font-display text-xl text-text-primary">{q}</summary>
            <p className="pb-6 leading-7 text-text-secondary">{a}</p>
          </details>
        ))}
      </div>
    </>
  );
}
