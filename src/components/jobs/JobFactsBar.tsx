import type { Job } from '@/lib/supabase';
import { useJobsText } from '@/components/jobs/useJobsText';

interface Props { job: Job; canSeeBilling: boolean }

function formatMoney(amount: number, currency: string | null): string {
  return new Intl.NumberFormat(undefined, { style: 'currency', currency: currency || 'USD' }).format(amount);
}

export function JobFactsBar({ job, canSeeBilling }: Props) {
  const { tr, locale, dir } = useJobsText();
  const facts: { label: string; value: string; href?: string }[] = [
    {
      label: 'Scheduled',
      value: job.scheduled_datetime
        ? new Date(job.scheduled_datetime).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' })
        : tr('Not scheduled'),
    },
    { label: 'Duration', value: job.duration_minutes ? `${job.duration_minutes} min` : '—' },
    {
      label: 'Phone',
      value: job.customer_phone || '—',
      href: job.customer_phone ? `tel:${job.customer_phone.replace(/[^+\d]/g, '')}` : undefined,
    },
    {
      label: 'Address',
      value: job.address || '—',
      href: job.address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(job.address)}` : undefined,
    },
  ];

  // Billing facts follow the same permission as the billing cards on this page.
  if (canSeeBilling) {
    facts.push(
      { label: 'Amount', value: job.invoice_amount == null ? '—' : formatMoney(job.invoice_amount, job.invoice_currency) },
      { label: 'Invoice', value: tr(job.invoice_status.replace(/_/g, ' ')) },
    );
  }

  return (
    <dl dir={dir} aria-label="Key facts" className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border bg-border sm:grid-cols-3">
      {facts.map(({ label, value, href }) => (
        <div key={label} className="min-w-0 bg-bg-secondary px-4 py-3">
          <dt className="text-xs text-text-muted">{tr(label)}</dt>
          <dd className="mt-0.5 break-words text-sm font-medium tabular-nums text-text-primary first-letter:uppercase">
            {href ? (
              <a href={href} target={href.startsWith('https') ? '_blank' : undefined} rel="noopener noreferrer" className="focus-ring rounded underline underline-offset-2">
                {value}
              </a>
            ) : value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
