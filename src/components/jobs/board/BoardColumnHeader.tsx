import { Check, Circle, CircleDot, Clock3, Play, type LucideIcon } from 'lucide-react';

const STYLE: Partial<Record<string, { icon: LucideIcon; chip: string }>> = {
  scheduled: { icon: Clock3, chip: 'bg-info-subtle text-info' },
  en_route: { icon: Play, chip: 'bg-info-subtle text-info' },
  in_progress: { icon: CircleDot, chip: 'border-accent/30 bg-accent/10 text-accent' },
  completed: { icon: Check, chip: 'border-success/30 bg-success-subtle text-success' },
};

export function BoardColumnHeader({ status, label, count }: { status: string; label: string; count: number }) {
  const { icon: Icon, chip } = STYLE[status] ?? { icon: Circle, chip: 'bg-bg-secondary text-text-secondary' };
  return (
    <div className="flex items-center justify-between px-2 pb-2 pt-1">
      <h2 className={`inline-flex h-6 items-center gap-1.5 rounded-md border border-transparent px-2 text-xs font-medium ${chip}`}>
        <Icon size={12} aria-hidden="true" />
        {label}
      </h2>
      <span className="text-[13px] tabular-nums text-text-muted">{count}</span>
    </div>
  );
}
