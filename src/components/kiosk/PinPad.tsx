// src/components/kiosk/PinPad.tsx
//
// On-screen numeric keypad for the shared tablet. Buttons only (no <input>), so there is no software keyboard, no
// autofill, no password-manager prompt and nothing the browser can remember. Physical keyboards still work.
// The PIN lives in the parent's state and is cleared by the parent on submit, lock and unmount.

import { useCallback, useEffect } from 'react';
import { Delete } from 'lucide-react';
import { PIN_MAX_LENGTH, appendPinDigit, canSubmitPin, removeLastPinDigit } from '@/lib/kiosk';

export interface PinPadLabels {
  digit: (d: string) => string;
  delete: string;
  clear: string;
  submit: string;
  dots: (count: number) => string;
}

interface Props {
  value: string;
  onChange: (next: string) => void;
  onSubmit: () => void;
  disabled?: boolean;
  labels: PinPadLabels;
}

const KEY = 'focus-ring flex min-h-16 items-center justify-center rounded-control border border-border bg-bg-secondary text-2xl font-semibold text-text-primary active:bg-bg-tertiary disabled:opacity-50';

export function PinPad({ value, onChange, onSubmit, disabled = false, labels }: Props) {
  const press = useCallback((k: string) => onChange(appendPinDigit(value, k)), [onChange, value]);

  // Hardware keyboard support (digits, Backspace, Enter) while the pad is mounted.
  useEffect(() => {
    if (disabled) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (/^[0-9]$/.test(e.key)) press(e.key);
      else if (e.key === 'Backspace') onChange(removeLastPinDigit(value));
      else if (e.key === 'Enter' && canSubmitPin(value)) onSubmit();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [disabled, press, onChange, onSubmit, value]);

  return (
    <div className="mx-auto w-full max-w-xs select-none" onContextMenu={(e) => e.preventDefault()}>
      <div role="status" aria-live="polite" aria-label={labels.dots(value.length)} className="mb-5 flex h-8 items-center justify-center gap-3" data-testid="pin-dots">
        {Array.from({ length: PIN_MAX_LENGTH }, (_, i) => (
          <span key={i} aria-hidden="true" className={`h-3.5 w-3.5 rounded-full border border-border ${i < value.length ? 'bg-accent' : 'bg-transparent'}`} />
        ))}
      </div>
      <div className="grid grid-cols-3 gap-3">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
          <button key={d} type="button" className={KEY} disabled={disabled} aria-label={labels.digit(d)} onClick={() => press(d)}>
            {d}
          </button>
        ))}
        <button type="button" className={`${KEY} text-base`} disabled={disabled || value.length === 0} onClick={() => onChange('')}>
          {labels.clear}
        </button>
        <button type="button" className={KEY} disabled={disabled} aria-label={labels.digit('0')} onClick={() => press('0')}>
          0
        </button>
        <button type="button" className={KEY} disabled={disabled || value.length === 0} aria-label={labels.delete} onClick={() => onChange(removeLastPinDigit(value))}>
          <Delete aria-hidden="true" className="h-6 w-6" />
        </button>
      </div>
      <button
        type="button"
        className="focus-ring mt-4 min-h-14 w-full rounded-control bg-accent text-lg font-semibold text-on-accent disabled:opacity-50"
        disabled={disabled || !canSubmitPin(value)}
        onClick={onSubmit}
      >
        {labels.submit}
      </button>
    </div>
  );
}
