import { CircleCheck, CircleDashed, CircleX, FileWarning, Lock, Scale, Send, ThumbsUp, type LucideIcon } from 'lucide-react';
import type { Stage } from '@/lib/payerPipeline';
import { usePayerT } from '@/i18n/payerPipelineNamespace';

// Colour plus a distinct icon, so status never depends on colour alone.
const STYLE: Record<Stage, [LucideIcon, string]> = {
  submitted: [Send, 'bg-bg-tertiary text-text-secondary'],
  needs_docs: [FileWarning, 'bg-warning/10 text-warning'],
  approved: [ThumbsUp, 'bg-bg-tertiary text-text-primary'],
  partial: [CircleDashed, 'bg-warning/10 text-warning'],
  appeal: [Scale, 'bg-info/10 text-info'],
  denied: [CircleX, 'bg-danger/10 text-danger'],
  paid: [CircleCheck, 'bg-success/10 text-success'],
  closed: [Lock, 'bg-bg-tertiary text-text-secondary'],
};

export function StageBadge({ stage }: { stage: Stage }) {
  const { t } = usePayerT();
  const [Icon, tone] = STYLE[stage];
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-chip px-2 py-0.5 text-xs font-medium ${tone}`}>
      <Icon size={12} aria-hidden="true" />
      {t(`stage.${stage}`)}
    </span>
  );
}
