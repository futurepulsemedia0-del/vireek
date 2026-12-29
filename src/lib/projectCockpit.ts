import { useAccessibilityOptional } from '@/contexts/AccessibilityContext';

export type NextAction = 'overdue' | 'draft' | 'punch' | 'bill' | null;

export function nextAction(i: { status: string; overdueCents: number; drafts: number; progress: number; billedPercent: number }): NextAction {
  if (i.status === 'cancelled') return null;
  if (i.overdueCents > 0) return 'overdue';
  if (i.drafts > 0) return 'draft';
  if (i.progress >= 100 && i.status !== 'completed') return 'punch';
  return i.progress - i.billedPercent > 15 ? 'bill' : null;
}

export function closeoutLock(key: string, done: ReadonlySet<string>, openPunch: number | null): 'punch' | 'signature' | 'invoice' | null {
  if (done.has(key)) return key === 'signature' && done.has('invoice') ? 'invoice' : null;
  if (key === 'signature' && openPunch !== 0) return 'punch';
  return key === 'invoice' && !done.has('signature') ? 'signature' : null;
}

/** English/Persian strings for the cockpit and the two new tabs. */
export function useTx() {
  const fa = useAccessibilityOptional()?.language === 'fa';
  return { fa, tx: (en: string, faText: string) => (fa ? faText : en) };
}
