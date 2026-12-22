import type { ReactNode } from 'react';

export interface HairlineRow {
  title: string;
  body: string;
}

/** Divided list of titled rows. With no rows it shows `emptyText`, never sample data. */
export function HairlineRows({ rows, emptyText = 'Nothing here yet.' }: { rows: readonly HairlineRow[]; emptyText?: string }) {
  if (rows.length === 0) return <p className="vk-row-body py-6">{emptyText}</p>;
  return (
    <ul className="vk-rows">
      {rows.map((row) => (
        <li key={row.title} className="py-6">
          <h3 className="vk-row-title text-text-primary">{row.title}</h3>
          <p className="vk-row-body mt-2">{row.body}</p>
        </li>
      ))}
    </ul>
  );
}

/** Large serif statement on one side, supporting content on the other. Stacks on small screens. */
export function LeadSplit({ lead, children }: { lead: string; children: ReactNode }) {
  return (
    <div className="grid gap-8 lg:grid-cols-2 lg:gap-16">
      <h2 className="vk-lead">{lead}</h2>
      <div>{children}</div>
    </div>
  );
}
