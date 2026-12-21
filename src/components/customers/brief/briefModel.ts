export type CustomerTab = 'overview' | 'property' | 'relationships';

export const CUSTOMER_TABS: { id: CustomerTab; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'property', label: 'Property' },
  { id: 'relationships', label: 'Relationships' },
];

export interface PromiseRow {
  id: string;
  promise_text: string;
  due_at: string | null;
  status: string;
}

export interface InvoiceAmount {
  status: string;
  cents: number;
}

export function invoiceSums(rows: InvoiceAmount[]) {
  let paid = 0;
  let open = 0;
  for (const r of rows) {
    if (r.status === 'paid') paid += r.cents;
    else if (r.status === 'sent' || r.status === 'viewed') open += r.cents;
  }
  return { paid, open };
}

export function isOverdue(p: Pick<PromiseRow, 'due_at' | 'status'>, now = Date.now()): boolean {
  return p.status === 'pending' && !!p.due_at && new Date(p.due_at).getTime() < now;
}

/** Earliest due first; promises without a date go last. */
export function sortPromises<T extends Pick<PromiseRow, 'due_at'>>(rows: T[]): T[] {
  const at = (r: T) => (r.due_at ? new Date(r.due_at).getTime() : Number.MAX_SAFE_INTEGER);
  return [...rows].sort((a, b) => at(a) - at(b));
}
