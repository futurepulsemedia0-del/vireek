import { formatCents } from '@/lib/priceBook';
import type { DraftLine } from '@/components/sales/CallDraftPicker';

export function CustomerPreview({ customer, lines }: { customer: string; lines: DraftLine[] }) {
  if (!lines.length) return null;
  const amount = (l: DraftLine) => Math.round(l.quantity * l.unit_price_cents);

  return (
    <details>
      <summary className="focus-ring cursor-pointer">Customer view preview</summary>
      <div className="mx-auto mt-3 max-w-xs rounded-3xl border border-border bg-bg-secondary p-4">
        <p className="text-xs text-text-secondary">Quote for</p>
        <p className="mb-3 text-lg font-semibold break-words">{customer.trim() || 'Your customer'}</p>
        <ul>
          {lines.map((l) => (
            <li key={l.id} className="flex justify-between gap-3 border-t border-border py-2">
              <span className="min-w-0 break-words">
                {l.description}
                {l.quantity !== 1 && <span className="text-text-secondary"> × {l.quantity}</span>}
              </span>
              <span className="tabular-nums">{formatCents(amount(l))}</span>
            </li>
          ))}
        </ul>
        <p className="flex justify-between border-t border-border pt-2 font-semibold">
          <span>Subtotal</span>
          <span className="tabular-nums">{formatCents(lines.reduce((s, l) => s + amount(l), 0))}</span>
        </p>
        <p className="mt-2 text-xs text-text-secondary">Preview only. Tax is not included.</p>
      </div>
    </details>
  );
}
