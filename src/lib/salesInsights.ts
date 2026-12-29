/** Pure helpers for the in-home sales screens. No data access, no React. */

export const LOSS_REASONS = [
  { id: 'price', en: 'Price higher than another quote', fa: 'قیمت بالاتر از پیشنهاد دیگر' },
  { id: 'wait', en: 'Wants to wait', fa: 'می‌خواهد صبر کند' },
  { id: 'no_decision_maker', en: 'No decision-maker present', fa: 'تصمیم‌گیرنده حاضر نبود' },
  { id: 'financing', en: 'Financing declined', fa: 'تأمین مالی رد شد' },
  { id: 'repair_only', en: 'Chose repair only', fa: 'فقط تعمیر را انتخاب کرد' },
  { id: 'trust', en: 'Trust in company', fa: 'اعتماد به شرکت' },
  { id: 'scheduling', en: 'Scheduling', fa: 'زمان‌بندی' },
  { id: 'relative', en: 'Went with a relative', fa: 'سراغ آشنا رفت' },
  { id: 'scope', en: 'Scope too large', fa: 'دامنه‌ی کار بزرگ بود' },
  { id: 'no_response', en: 'No response', fa: 'پاسخ نداد' },
] as const;

export type LossReasonId = (typeof LOSS_REASONS)[number]['id'] | 'other' | 'none';

const SEPARATOR = ' — ';

/** Value stored in sales_presentations.lost_reason (500 chars max, enforced by the database). */
export function composeLostReason(id: string | null, note: string): string {
  const label = LOSS_REASONS.find((r) => r.id === id)?.en;
  return [label, note.trim()].filter(Boolean).join(SEPARATOR).slice(0, 500);
}

export function classifyLostReason(stored: string | null): LossReasonId {
  const text = (stored ?? '').trim();
  if (!text) return 'none';
  const head = text.split(SEPARATOR)[0].toLowerCase();
  return LOSS_REASONS.find((r) => r.en.toLowerCase() === head)?.id ?? 'other';
}

export function countLossReasons(rows: readonly { lost_reason: string | null }[]): { id: LossReasonId; count: number }[] {
  const counts = new Map<LossReasonId, number>();
  for (const row of rows) {
    const id = classifyLostReason(row.lost_reason);
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return [...counts].map(([id, count]) => ({ id, count })).sort((a, b) => b.count - a.count || a.id.localeCompare(b.id));
}

export function daysSince(iso: string, now: Date): number {
  const then = Date.parse(iso);
  return Number.isNaN(then) ? 0 : Math.max(0, Math.floor((now.getTime() - then) / 86_400_000));
}

/** Whole years since an install date, or null when it is unknown. */
export function equipmentAge(installDate: string | null, now: Date): number | null {
  if (!installDate) return null;
  const then = new Date(installDate);
  if (Number.isNaN(then.getTime())) return null;
  let years = now.getUTCFullYear() - then.getUTCFullYear();
  const month = now.getUTCMonth() - then.getUTCMonth();
  if (month < 0 || (month === 0 && now.getUTCDate() < then.getUTCDate())) years -= 1;
  return Math.max(0, years);
}
