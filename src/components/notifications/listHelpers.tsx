import type { KeyboardEvent } from 'react';
import { useJobsText } from '@/components/jobs/useJobsText';

export function DayHeading({ current, previous }: { current: string; previous?: string }) {
  const { tr, locale, dir } = useJobsText();
  const day = new Date(current).toDateString();
  if (previous && new Date(previous).toDateString() === day) return null;
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const label = day === new Date().toDateString() ? tr('Today')
    : day === yesterday.toDateString() ? tr('Yesterday')
    : new Date(current).toLocaleDateString(locale, { dateStyle: 'full' });
  return <h2 dir={dir} className="border-b border-border bg-bg-tertiary/50 px-5 py-2 text-xs font-semibold text-text-secondary">{label}</h2>;
}

/** Enter opens; J/K or arrows move between rows. Keys pressed on inner buttons are left alone. */
export function onRowKey(e: KeyboardEvent<HTMLElement>, open: () => void) {
  if (e.target !== e.currentTarget || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    open();
    return;
  }
  const step = e.key === 'j' || e.key === 'ArrowDown' ? 1 : e.key === 'k' || e.key === 'ArrowUp' ? -1 : 0;
  if (!step) return;
  e.preventDefault();
  const rows = [...document.querySelectorAll<HTMLElement>('[data-notification]')];
  rows[rows.indexOf(e.currentTarget) + step]?.focus();
}
