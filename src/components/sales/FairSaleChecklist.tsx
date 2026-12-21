import { Checkbox } from '@/components/ui/Checkbox';

export const FAIR_SALE_CHECKS = [
  'I showed every option with its price',
  'I said it is fine to take time to decide',
  'I explained the right to cancel',
  'I used no countdown or “today only” pressure',
] as const;

export function FairSaleChecklist({ checked, onChange }: { checked: string[]; onChange: (next: string[]) => void }) {
  return (
    <fieldset className="mt-6 space-y-2 rounded-surface border border-border bg-bg-secondary p-4">
      <legend className="px-1 text-sm font-semibold text-text-primary">Fair-sale promise</legend>
      <p className="text-xs text-text-secondary">Confirm all {FAIR_SALE_CHECKS.length} to choose an option.</p>
      {FAIR_SALE_CHECKS.map((item) => (
        <div key={item}>
          <Checkbox label={item} checked={checked.includes(item)} onChange={(e) => onChange(e.target.checked ? [...checked, item] : checked.filter((c) => c !== item))} />
        </div>
      ))}
    </fieldset>
  );
}
