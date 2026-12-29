import { useSalesCopy } from './salesCopy';

export function SalesStepper({ step, onStep }: { step: number; onStep: (next: number) => void }) {
  const { copy } = useSalesCopy();
  return (
    <nav aria-label={copy.stepsLabel} className="mx-auto max-w-6xl overflow-x-auto px-4 pb-2">
      <ol className="flex gap-2">
        {copy.steps.map((label, i) => (
          <li key={label} className="min-w-[96px] flex-1">
            <button type="button" onClick={() => onStep(i)} aria-current={i === step ? 'step' : undefined}
              className={`focus-ring min-h-[44px] w-full border-t-[3px] pt-1.5 text-start text-xs ${
                i === step ? 'border-accent font-semibold text-text-primary' : i < step ? 'border-success text-text-secondary' : 'border-border text-text-secondary'
              }`}>
              {i + 1}. {label}
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}
