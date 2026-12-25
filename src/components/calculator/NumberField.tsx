import { useEffect, useId, useState } from 'react';
import { clampToField, type Field } from '@/lib/revenueCalc';

interface NumberFieldProps {
  field: Field;
  value: number;
  /** Tighter ceiling than the field's own, e.g. missed calls cannot exceed total calls. */
  max?: number;
  onChange: (value: number) => void;
}

/** A slider for exploring plus a text box for typing the exact figure. */
export function NumberField({ field, value, max = field.max, onChange }: NumberFieldProps) {
  const id = useId();
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);

  // Clamp only when typing is finished, so "1" on the way to "150" is not rewritten.
  const commit = () => {
    const parsed = draft.trim() === '' ? value : Number(draft);
    const next = Math.min(max, clampToField(Number.isFinite(parsed) ? parsed : value, field));
    setDraft(String(next));
    if (next !== value) onChange(next);
  };

  return (
    <div>
      <div className="flex items-center justify-between gap-4">
        <label htmlFor={id} className="text-base text-text-primary">
          {field.label}
        </label>
        <span className="flex shrink-0 items-center gap-1 rounded-control border border-border bg-bg-primary px-3 focus-within:border-accent focus-within:ring-2 focus-within:ring-accent">
          {field.unit === 'usd' && <span aria-hidden="true" className="text-text-muted">$</span>}
          <input
            id={id}
            type="text"
            inputMode="numeric"
            value={draft}
            onChange={(e) => setDraft(e.target.value.replace(/[^\d]/g, ''))}
            onBlur={commit}
            onKeyDown={(e) => e.key === 'Enter' && commit()}
            className="min-h-touch w-16 bg-transparent text-end text-base font-semibold text-text-primary focus:outline-none"
          />
          {field.unit === 'percent' && <span aria-hidden="true" className="text-text-muted">%</span>}
        </span>
      </div>
      <input
        type="range"
        min={field.min}
        max={max}
        step={1}
        value={value}
        onChange={(e) => {
          const raw = Number(e.target.value);
          const snapped = Math.round(raw / field.step) * field.step;
          onChange(Math.min(max, clampToField(snapped, field)));
        }}
        aria-label={`${field.label}, slider`}
        className="focus-ring h-8 w-full cursor-pointer rounded-full text-text-primary accent-current"
      />
    </div>
  );
}
