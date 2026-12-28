import { useState } from 'react';
import { useCustomerViewsT } from '@/i18n/customerViewsNamespace';
import type { GraphCall, GraphEquipment, GraphJob, GraphLink } from './CustomerKnowledgeGraph';

interface Props { customer: { id: string; name: string }; equipment: GraphEquipment[]; jobs: GraphJob[]; calls: GraphCall[]; links: GraphLink[] }
type Kind = 'equipment' | 'jobs' | 'calls';
const MAX = 24;
const STROKE: Record<Kind, string> = { equipment: 'stroke-accent', jobs: 'stroke-info', calls: 'stroke-success' };
const short = (s: string) => (s.length > 16 ? `${s.slice(0, 15)}…` : s);

export function CustomerRelationshipMap({ customer, equipment, jobs, calls, links }: Props) {
  const { t } = useCustomerViewsT();
  const [picked, setPicked] = useState<string | null>(null);
  const all = [
    ...equipment.map((x) => ({ id: x.id, label: x.label, kind: 'equipment' as Kind })),
    ...jobs.map((x) => ({ id: x.id, label: x.label, kind: 'jobs' as Kind })),
    ...calls.map((x) => ({ id: x.id, label: x.label, kind: 'calls' as Kind })),
  ];
  if (all.length === 0) return null;
  const nodes = all.slice(0, MAX).map((n, i, list) => {
    const a = (2 * Math.PI * i) / list.length - Math.PI / 2;
    return { ...n, x: 300 + 220 * Math.cos(a), y: 300 + 220 * Math.sin(a) };
  });
  const at = new Map(nodes.map((n) => [n.id, n]));
  const current = picked ? at.get(picked) : undefined;
  const related = current
    ? links.flatMap((l) => (l.equipment_id === current.id ? [l.job_id] : l.job_id === current.id ? [l.equipment_id] : []))
    : [];

  return (
    <div className="mb-4 grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
      <svg viewBox="0 0 600 600" role="group" aria-label={t('map', { name: customer.name })} className="aspect-square max-h-[620px] w-full rounded-lg border border-border bg-bg-secondary">
        {nodes.map((n) => <line key={n.id} x1={300} y1={300} x2={n.x} y2={n.y} className="stroke-border" />)}
        {links.map((l) => {
          const a = at.get(l.equipment_id);
          const b = at.get(l.job_id);
          return a && b ? <line key={`${l.equipment_id}-${l.job_id}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} className="stroke-accent" strokeDasharray="4 4" /> : null;
        })}
        <circle cx={300} cy={300} r={34} className="fill-bg-tertiary stroke-accent" strokeWidth={2} />
        <text x={300} y={350} textAnchor="middle" className="fill-text-primary text-sm font-semibold">{short(customer.name)}</text>
        {nodes.map((n) => (
          <g key={n.id} role="button" tabIndex={0} aria-pressed={picked === n.id} aria-label={`${t(n.kind)}: ${n.label}`}
            className="focus-ring cursor-pointer" onClick={() => setPicked(n.id)}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setPicked(n.id); } }}>
            <circle cx={n.x} cy={n.y} r={18} className={`fill-bg-secondary ${STROKE[n.kind]}`} strokeWidth={picked === n.id ? 5 : 2} />
            <text x={n.x} y={n.y + 33} textAnchor="middle" className="fill-text-secondary text-xs">{short(n.label)}</text>
          </g>
        ))}
      </svg>
      <div aria-live="polite" className="rounded-lg border border-border bg-bg-secondary p-4 text-sm">
        {current ? (
          <>
            <p className="text-xs text-text-secondary">{t(current.kind)}</p>
            <p className="font-medium text-text-primary">{current.label}</p>
            {related.length > 0 && (
              <ul className="mt-3 space-y-1 text-text-secondary">
                {related.map((id) => <li key={id}>{at.get(id)?.label}</li>)}
              </ul>
            )}
          </>
        ) : <p className="text-text-secondary">{t('pickNode')}</p>}
        {all.length > MAX && <p className="mt-3 text-xs text-text-secondary">{t('capped', { count: MAX })}</p>}
      </div>
    </div>
  );
}
