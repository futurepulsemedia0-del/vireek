import { useState } from 'react';
import { Check, Minus } from 'lucide-react';
import { PRICING_PLANS, type PlanId } from '@/lib/pricing';
import { COMPARE_GROUPS } from '@/lib/pricingCompare';

export function CompareTable() {
  const [shown, setShown] = useState<PlanId>('professional');
  const column = (id: PlanId) => (id === shown ? 'table-cell' : 'hidden md:table-cell');
  return (
    <>
      <div role="group" aria-label="Plan to compare" className="mt-8 flex flex-wrap justify-center gap-1 md:hidden">
        {PRICING_PLANS.map((p) => (
          <button
            key={p.id} type="button" aria-pressed={shown === p.id} onClick={() => setShown(p.id)}
            className={`focus-ring min-h-11 rounded-lg border px-3 text-sm ${shown === p.id ? 'border-accent text-text-primary' : 'border-border text-text-secondary'}`}
          >
            {p.name}
          </button>
        ))}
      </div>
      <table className="mt-6 w-full border-collapse text-sm">
        <thead>
          <tr className="border-b border-border">
            <th scope="col" className="py-4"><span className="sr-only">Feature</span></th>
            {PRICING_PLANS.map((p) => (
              <th key={p.id} scope="col" className={`${column(p.id)} px-2 py-4 font-display text-xl font-normal text-text-primary`}>{p.name}</th>
            ))}
          </tr>
        </thead>
        {COMPARE_GROUPS.map((group) => (
          <tbody key={group.title}>
            <tr>
              <th scope="colgroup" colSpan={PRICING_PLANS.length + 1} className="pb-3 pt-10 text-start font-display text-2xl font-normal text-text-primary">
                {group.title}
              </th>
            </tr>
            {group.rows.map((row) => (
              <tr key={row.label} className="border-b border-border">
                <th scope="row" className="py-4 text-start font-normal text-text-secondary">{row.label}</th>
                {PRICING_PLANS.map((p) => {
                  const v = row.values[p.id];
                  return (
                    <td key={p.id} className={`${column(p.id)} px-2 py-4 text-center text-text-primary`}>
                      {v === true ? <Check role="img" aria-label="Included" className="mx-auto h-5 w-5" />
                        : v === false ? <Minus role="img" aria-label="Not included" className="mx-auto h-4 w-4 text-graphic-muted" />
                        : v}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        ))}
      </table>
    </>
  );
}
