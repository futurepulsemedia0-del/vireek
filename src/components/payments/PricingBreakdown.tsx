import { usePayT } from '@/i18n/payPagesNamespace';
import { formatUsd } from '@/lib/tipping';
import type { ReceiptLine } from '@/lib/paymentPricing';

interface Props {
  lines: ReceiptLine[];
  totalCents: number;
  totalLabel?: string;
  className?: string;
}

/** Itemised amounts exactly as they were (or will be) charged: invoice, fee, refunded fee, tip, total. */
export function PricingBreakdown({ lines, totalCents, totalLabel, className = '' }: Props) {
  const { t } = usePayT();
  // The server sends English labels; a fee name the business wrote itself is shown as written.
  const labelFor = (line: ReceiptLine): string => {
    if (line.key === 'invoice') return t('lineInvoice');
    if (line.key === 'tip') return t('lineTip');
    if (line.key === 'fee') return line.label === 'Fee' ? t('lineFee') : line.label;
    if (line.key === 'fee_refund') {
      const name = line.label.replace(/ refunded$/, '');
      return t('lineRefunded', { label: name === 'Fee' ? t('lineFee') : name, interpolation: { escapeValue: false } });
    }
    return line.label;
  };
  return (
    <dl className={`space-y-1 text-sm ${className}`}>
      {lines.map((line) => (
        <div key={line.key} className={`flex justify-between gap-3 ${line.cents < 0 ? 'text-success' : 'text-text-secondary'}`}>
          <dt>{labelFor(line)}</dt>
          <dd className="shrink-0 tabular-nums">{line.cents < 0 ? `−${formatUsd(-line.cents)}` : formatUsd(line.cents)}</dd>
        </div>
      ))}
      <div className="flex justify-between gap-3 border-t border-border pt-2 text-base font-bold text-text-primary">
        <dt>{totalLabel ?? t('total')}</dt>
        <dd className="shrink-0 tabular-nums">{formatUsd(totalCents)}</dd>
      </div>
    </dl>
  );
}
